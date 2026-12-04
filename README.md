# MyCast

MyCast là nền tảng chia sẻ video, podcast và nội dung đa phương tiện. Trọng tâm kỹ thuật của dự án là **xử lý bất đồng bộ trong hệ thống phân tán**: tiếp nhận video nhanh, chuyển công việc nặng sang dịch vụ riêng và trao đổi kết quả qua các kênh thông điệp.

Hệ thống được thiết kế để đối mặt với các lỗi như mất kết nối mạng, broker tạm thời không khả dụng hoặc tiến trình/pod dừng đột ngột. Các cơ chế phục hồi trong mã nguồn giảm rủi ro mất công việc, nhưng **không đảm bảo exactly-once hay tự phục hồi mọi trường hợp**. Những giới hạn hiện tại được nêu bên dưới.

## Thành phần

| Thành phần | Vai trò |
| --- | --- |
| `frontend/` | Giao diện Next.js cho người xem, nhà sáng tạo và quản trị. |
| `backend/` | API NestJS, quản lý nghiệp vụ video, trạng thái và sự kiện. |
| `video-transcoder/` | Dịch vụ NestJS độc lập, xử lý video bằng FFmpeg/FFprobe. |
| PostgreSQL | Lưu dữ liệu nghiệp vụ và bản ghi outbox/inbox. |
| RabbitMQ | Chuyển sự kiện video đã tải lên tới transcoder. |
| Redis Streams | Chuyển sự kiện kết quả xử lý giữa các dịch vụ. |
| Object storage | Lưu video nguồn và các sản phẩm xử lý. |

## Luồng xử lý video

```mermaid
sequenceDiagram
    participant Client as Client
    participant API as Backend
    participant DB as PostgreSQL
    participant MQ as RabbitMQ
    participant Worker as Video Transcoder
    participant Store as Object Storage
    participant Stream as Redis Streams

    Client->>API: Hoàn tất tải video
    API->>DB: Transaction: cập nhật video + ghi outbox
    API-->>Client: Phản hồi, không chờ transcoding
    API->>MQ: Outbox relay phát video.upload
    MQ->>Worker: Giao sự kiện video.upload
    Worker->>Store: Tải video nguồn
    Worker->>Worker: Probe, transcode HLS và tạo ảnh/preview
    Worker->>Store: Tải sản phẩm xử lý
    Worker->>DB: Ghi sự kiện kết quả vào outbox
    Worker->>Stream: Outbox relay phát completed/failed
    Stream->>API: Giao sự kiện kết quả
    API->>DB: Cập nhật trạng thái và metadata
```

Backend và transcoder không cần giữ kết nối HTTP xuyên suốt thời gian xử lý. RabbitMQ chuyển công việc sang transcoder; Redis Streams chuyển kết quả về backend. Nội dung video và artifact đi qua object storage, không nằm trong message. Trạng thái video được cập nhật bất đồng bộ khi backend nhận kết quả.

Điểm bắt đầu trong mã: [`video-upload.service.ts`](backend/src/modules/features/video/application/services/video-upload.service.ts), [`video-upload.consumer.ts`](video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.ts), [`video-process.service.ts`](video-transcoder/src/modules/core/video-process/application/services/video-process.service.ts) và [consumer kết quả](backend/src/modules/features/video/infra/listeners/).

## Giao tiếp khi môi trường không ổn định

### Transactional outbox

Khi backend hoàn tất upload, thay đổi trạng thái video và sự kiện `VideoUploadedEvent` được lưu trong cùng transaction. Tiến trình relay đọc outbox và gửi sự kiện tới broker sau đó. Nhờ vậy, lỗi gửi mạng không đòi hỏi request ban đầu phải giữ kết nối trong suốt quá trình xử lý.

Relay chạy theo lịch mỗi phút, xử lý theo lô, ghi nhận số lần thử lại và mở lại bản ghi bị kẹt. Transcoder cũng dùng outbox để phát sự kiện kết quả. Chi tiết: [backend outbox processor](backend/src/modules/core/messaging/application/services/outbox-processor.service.ts), [lịch relay](backend/src/modules/core/messaging/infra/jobs/outbox-processor.cron.ts).

**Đánh đổi:** nếu publish thành công nhưng tiến trình dừng trước khi đánh dấu bản ghi đã xử lý, cùng sự kiện có thể được gửi lại. Relay theo lịch cũng tạo thêm độ trễ; không nên coi outbox là bảo đảm giao đúng một lần.

### Inbox và xử lý trùng

Consumer transcoder dùng inbox với khóa theo event và consumer để nhận diện sự kiện đã ghi nhận. Cơ chế này giúp hạn chế chạy lại xử lý khi message được giao trùng. Xem [inbox service](video-transcoder/src/modules/core/messaging/contracts/inbox/inbox.service.ts) và [video upload consumer](video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.ts).

**Giới hạn:** mã hiện tại bỏ qua bản ghi inbox đã tồn tại, kể cả khi lần xử lý trước được đánh dấu thất bại. Không mặc định rằng giao lại sẽ tự chạy lại handler; cần xem xét trạng thái inbox và quy trình khôi phục trước khi replay.

### RabbitMQ: hàng đợi và lỗi xử lý

Transcoder khai báo durable queue cùng dead-letter exchange/queue. Khi consumer xử lý lỗi, nó trả `Nack(false)`, không yêu cầu đưa message trở lại queue ngay. Cấu hình và hành vi cụ thể: [topology](video-transcoder/src/modules/core/video-process/infra/messaging/video-process.topology.ts), [consumer](video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.ts).

**Giới hạn:** chưa thấy worker hoặc chính sách trong topology đưa message từ DLQ trở lại queue chính. Durable queue không tự chứng minh toàn bộ message được lưu bền qua mọi cấu hình broker hoặc sự cố hạ tầng.

### Redis Streams: pending và phục hồi consumer

Runner sử dụng consumer group, `XREADGROUP`, `XAUTOCLAIM` và `XACK`. Message xử lý lỗi vẫn pending để có thể được consumer khác claim lại sau khoảng thời gian chờ; sau số lần thử lại tối đa, runner chuyển message sang DLQ và ACK bản gốc. Xem [Redis stream runner](video-transcoder/src/modules/core/messaging/infra/redis-stream/redis-stream-runner.ts).

**Giới hạn:** runner ACK sự kiện không có handler đăng ký; publisher dùng giới hạn độ dài stream xấp xỉ 10.000 entry. Khả năng giữ dữ liệu qua sự cố Redis còn phụ thuộc cấu hình persistence, replication và vận hành ngoài mã nguồn.

### Artifact và transaction

Transcoder tải artifact lên object storage trước khi ghi sự kiện hoàn tất. Object storage và database không cùng transaction: lỗi giữa các bước có thể để lại artifact đã tải nhưng chưa có kết quả hoàn tất. Mã dọn thư mục tạm, nhưng đoạn xử lý hiện tại không rollback các artifact đã tải lên.

## Các tình huống cần theo dõi

| Tình huống | Hành vi/cần lưu ý |
| --- | --- |
| Broker tạm mất kết nối | Outbox giữ bản ghi chưa xử lý; relay thử lại theo chính sách và lịch. Số lần thử có giới hạn. |
| Pod dừng sau khi publish, trước khi đánh dấu outbox | Sự kiện có thể được phát lại; consumer phải chịu được message trùng. |
| Consumer Redis dừng khi đang xử lý | Message chưa ACK có thể được claim lại sau thời gian idle cấu hình. |
| Transcoder trả lỗi | Consumer `Nack(false)`; cần kiểm tra DLQ và trạng thái inbox trước khi phục hồi. |
| Upload artifact bị gián đoạn | Có thể còn artifact một phần trong object storage; cần kiểm tra và dọn dẹp phù hợp. |
| Lỗi kéo dài hoặc quá số lần thử | Không mặc định tự phục hồi; cần theo dõi outbox, pending entries và DLQ, sau đó xử lý theo quy trình vận hành. |

Không có cam kết trong tài liệu này về high availability, backup, thứ tự xử lý toàn cục, exactly-once hoặc phục hồi tự động mọi lỗi. Cấu hình broker, Redis, database, storage và môi trường triển khai quyết định thêm các bảo đảm thực tế.

## Mã nguồn và tài liệu

- [Backend](backend/README.md)
- [Frontend](frontend/README.md)
- [Video transcoder](video-transcoder/README.md)
- [Sơ đồ luồng màn hình](docs/screens/screen-flow.mmd)
- [Đặc tả giao diện](docs/requirement/ui/ui-specifications.md)

Các README theo dịch vụ hiện chủ yếu là tài liệu khởi tạo framework; đối chiếu cấu hình và script trong từng package trước khi chạy hoặc triển khai.
