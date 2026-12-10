# MyCast

> Nền tảng chia sẻ video, podcast và nội dung đa phương tiện — **Dự án cá nhân (Solo Project)** tập trung vào kiến trúc hệ thống phân tán, xử lý bất đồng bộ tin cậy và khả năng chịu lỗi.

**MyCast** là nền tảng chia sẻ video, podcast và nội dung đa phương tiện. Trọng tâm kỹ thuật của dự án là **xử lý bất đồng bộ trong hệ thống phân tán**: tiếp nhận video nhanh, chuyển công việc nặng sang dịch vụ riêng và trao đổi kết quả qua các kênh thông điệp.

Hệ thống được thiết kế để đối mặt với các lỗi như mất kết nối mạng, broker tạm thời không khả dụng hoặc tiến trình/pod dừng đột ngột. Các cơ chế phục hồi trong mã nguồn giảm rủi ro mất công việc, nhưng **không đảm bảo exactly-once hay tự phục hồi mọi trường hợp**. Những giới hạn hiện tại được nêu bên dưới.

---

## Tổng quan nhanh (Dành cho Nhà tuyển dụng)

| Hạng mục | Chi tiết |
| --- | --- |
| **Vai trò & Quy mô** | Solo Full-stack & System Engineer (Thiết kế kiến trúc, Backend, Transcoder Worker, Frontend, Docker & CI) |
| **Kiến trúc cốt lõi** | Modular Monolith (DDD) + Decoupled Producer–Consumer Microservice, Event-Driven, Transactional Outbox & Lease-Fenced Inbox |
| **Stack chính** | TypeScript, NestJS 11, Next.js 16 (React 19, Tailwind CSS, HLS.js), PostgreSQL 16 (TypeORM), RabbitMQ 3, Redis 7 (Streams / BullMQ), FFmpeg/FFprobe, S3 / MinIO / Cloudflare R2 |
| **Chất lượng & CI/CD** | Vitest, `oxlint`, `next build` / `nest build`, path-filtered GitHub Actions CI & Docker images (GHCR) |

---

## Điểm nhấn kỹ thuật

- **Modular Monolith (DDD) & Decoupled Workers:** Tổ chức backend theo Domain-Driven Design (`core/`, `features/`, `infra/`), tách biệt các module qua DI contracts; tách API Producer ([`app/backend/`](app/backend/)) khỏi dịch vụ xử lý media độc lập ([`app/video-transcoder/`](app/video-transcoder/)) chạy FFmpeg/FFprobe.
- **Transactional Outbox & Lease-Fenced Inbox:** Loại bỏ dual-write bằng PostgreSQL Outbox relay; chống zombie worker ghi đè kết quả bằng Lease-Fenced Inbox (`attemptId` fencing token, `lockedUntil` TTL, atomic `Inbox-to-Outbox` commit).
- **4-Tier Retry & Real-Time SSE:** RabbitMQ durable topology với 4 tầng TTL retry (`2m → 5m → 10m → 30m`) và Dead-Letter Queue (DLQ); Redis Streams (`XREADGROUP`, `XAUTOCLAIM`, `XACK`) đẩy trạng thái xử lý real-time về client qua Server-Sent Events (`@Sse(':videoId/status/events')` kèm snapshot ban đầu).
- **Hierarchical `JobWatcher` & Child Isolation:** Giám sát tiến trình FFmpeg theo 2 pha ngân sách thời gian (survey & execution budget), gia hạn lease theo tiến độ thực tế, cô lập lỗi tác vụ con (`isolateFailure`) hoặc hủy dây chuyền qua `AbortSignal`.
- **Multi-Node Storage Pool, Auth & CI:** `StoragePoolManager` quản lý cụm node S3-compatible (Cloudflare R2 / MinIO / AWS S3) theo Round-Robin kiểm tra sức khỏe và quota; xác thực Google OAuth 2.0 + JWT refresh token và phân quyền `RoleGuard` RBAC; CI tự động theo từng service trên GitHub Actions.

---

## Tech Stack & Thành phần hệ thống

| Thành phần | Công nghệ / Vai trò |
| --- | --- |
| [`app/frontend/`](app/frontend/) | Giao diện **Next.js 16** (React 19, Tailwind CSS, HLS.js, Google OAuth) cho người xem, nhà sáng tạo và quản trị. |
| [`app/backend/`](app/backend/) | API **NestJS 11** (TypeScript, TypeORM) quản lý nghiệp vụ video, xác thực, lưu trữ, SSE và phát sự kiện. |
| [`app/video-transcoder/`](app/video-transcoder/) | Dịch vụ **NestJS 11** độc lập xử lý video bằng **FFmpeg/FFprobe** (tạo HLS adaptive bitrate, thumbnail, preview). |
| **PostgreSQL 16** | Lưu dữ liệu nghiệp vụ và bảng `outbox_messages` / `inbox_messages` phục vụ giao tiếp tin cậy. |
| **RabbitMQ 3** | Chuyển sự kiện `video.upload` tới `video-transcoder` kèm 4 tầng retry TTL và DLQ. |
| **Redis 7 (Streams)** | Chuyển sự kiện kết quả xử lý (`completed` / `failed`) từ worker về backend qua consumer group. |
| **Object Storage** | **MinIO / Cloudflare R2 / AWS S3** lưu video nguồn và các artifact HLS (không truyền nhị phân qua message broker). |

---

## Luồng xử lý video bất đồng bộ

```mermaid
sequenceDiagram
    participant Client as Client (Next.js)
    participant API as Backend (NestJS)
    participant DB as PostgreSQL
    participant MQ as RabbitMQ
    participant Worker as Video Transcoder
    participant Store as Object Storage (S3/R2/MinIO)
    participant Stream as Redis Streams

    Client->>API: Hoàn tất tải video
    API->>DB: Transaction: cập nhật video + ghi outbox
    API-->>Client: Phản hồi ngay, không chờ transcoding
    Client->>API: Kết nối SSE (:videoId/status/events)
    API->>MQ: Outbox relay phát video.upload
    MQ->>Worker: Giao sự kiện video.upload
    Worker->>Store: Tải video nguồn
    Worker->>Worker: Probe, transcode HLS & tạo ảnh/preview (JobWatcher)
    Worker->>Store: Tải artifact HLS & metadata
    Worker->>DB: Atomic Inbox-to-Outbox commit (completed/failed)
    Worker->>Stream: Outbox relay phát kết quả
    Stream->>API: Consumer group nhận sự kiện kết quả
    API->>DB: Cập nhật trạng thái & metadata video
    API-->>Client: Đẩy sự kiện cập nhật qua SSE
```

Backend và transcoder không giữ kết nối HTTP xuyên suốt thời gian xử lý. Nội dung video và artifact đi trực tiếp qua Object Storage (tích hợp webhook S3/MinIO tại `/videos/webhooks/s3`), không nằm trong payload của message broker.

**Điểm bắt đầu đọc mã nguồn (Code Entrypoints):**
- Tiếp nhận upload & trạng thái: [`video-upload.service.ts`](app/backend/src/modules/features/video/application/services/video-upload.service.ts), [`video.controller.ts`](app/backend/src/modules/features/video/infra/controllers/video.controller.ts)
- Consumer & pipeline xử lý: [`video-upload.consumer.ts`](app/video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.ts), [`video-process.service.ts`](app/video-transcoder/src/modules/core/video-process/application/services/video-process.service.ts)
- Giám sát tiến trình & cô lập lỗi: [`job-watcher.contract.ts`](app/video-transcoder/src/modules/core/job-watcher/contracts/job-watcher.contract.ts), [`job-watcher-factory.service.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/job-watcher-factory.service.ts)
- Quản lý Storage Pool: [`storage-pool-manager.ts`](app/backend/src/modules/core/storage/application/services/storage-pool-manager.ts)

---

## Cơ chế chịu lỗi, Đánh đổi & Giới hạn hiện tại

### 1. Transactional Outbox
Khi backend hoàn tất upload, thay đổi trạng thái video và sự kiện `VideoUploadedEvent` được ghi trong cùng một PostgreSQL transaction. Tiến trình relay đọc outbox và publish sự kiện tới broker độc lập với request ban đầu.

- **Đánh đổi:** Nếu publish tới broker thành công nhưng tiến trình dừng trước khi đánh dấu bản ghi đã xử lý, sự kiện có thể được gửi lại (**at-least-once delivery**). Relay chạy theo lịch cũng tạo thêm độ trễ nhỏ; không nên coi outbox là bảo đảm giao đúng một lần (exactly-once).
- **Tham chiếu:** [`outbox-processor.service.ts`](app/backend/src/modules/core/messaging/application/services/outbox-processor.service.ts), [`outbox-processor.cron.ts`](app/backend/src/modules/core/messaging/infra/jobs/outbox-processor.cron.ts).

### 2. Lease-Fenced Inbox & Atomic Commit
Consumer sử dụng bảng `inbox_messages` với cơ chế thuê bao có rào chắn (`attemptId` fencing token và `lockedUntil` TTL). Khi xử lý xong, `completeWithOutbox` / `failTerminalWithOutbox` cập nhật trạng thái inbox và ghi sự kiện outbox trong cùng một transaction, chỉ thành công nếu `attemptId` và `lockedUntil > now()` vẫn hợp lệ.

- **Giới hạn:** Nếu một tác vụ vượt quá số lần thử lại tối đa (`MAX_INBOX_RETRIES`) hoặc gặp lỗi vĩnh viễn (`INVALID_MEDIA`, `PROBE_FAILED`, lỗi storage `4xx` trừ `429`), bản ghi chuyển sang trạng thái kết thúc/exhausted và không tự chạy lại trừ khi có quy trình replay thủ công.
- **Tham chiếu:** [`inbox.service.ts`](app/video-transcoder/src/modules/core/messaging/contracts/inbox/inbox.service.ts), [`1763000000000-AddInboxLeaseColumns.ts`](app/video-transcoder/src/modules/core/database/migrations/1763000000000-AddInboxLeaseColumns.ts).

### 3. RabbitMQ: 4-Tier TTL Retry & DLQ
Topology khai báo durable exchange/queue kèm 4 hàng đợi retry theo bậc thời gian (`2m`, `5m`, `10m`, `30m`) trước khi đưa về queue chính, cùng Dead-Letter Exchange/Queue (`video.transcode.dlx` / `video.transcode.dlq`).

- **Giới hạn:** Chưa có worker tự động đưa message từ DLQ trở lại queue chính. Durable queue không tự chứng minh toàn bộ message được lưu bền qua mọi sự cố hạ tầng nếu cấu hình broker/disk ngoài mã nguồn gặp lỗi.
- **Tham chiếu:** [`video-process.topology.ts`](app/video-transcoder/src/modules/core/video-process/infra/messaging/video-process.topology.ts).

### 4. Redis Streams: Pending & `XAUTOCLAIM`
Runner sử dụng consumer group (`XREADGROUP`, `XAUTOCLAIM`, `XACK`). Message xử lý lỗi hoặc bị worker bỏ dở sẽ ở trạng thái pending để consumer khác claim lại sau khoảng thời gian idle; khi vượt ngưỡng thử lại, runner chuyển message sang DLQ và ACK bản gốc.

- **Giới hạn:** Khả năng giữ dữ liệu qua sự cố Redis phụ thuộc vào cấu hình persistence (AOF/RDB) và replication ở tầng hạ tầng.
- **Tham chiếu:** [`redis-stream-runner.ts`](app/backend/src/modules/core/event/infrastructure/redis-stream/redis-stream-runner.ts).

### 5. Ranh giới Transaction giữa Object Storage & Database
Transcoder tải artifact HLS lên Object Storage trước khi commit sự kiện hoàn tất vào PostgreSQL.

- **Giới hạn:** Object Storage và database không nằm trong cùng một distributed transaction. Lỗi xảy ra giữa bước upload artifact và bước commit DB có thể để lại orphan artifact trên storage cần dọn dẹp theo chính sách vận hành.

### Bảng tổng hợp các tình huống sự cố

| Tình huống | Hành vi hệ thống & Lưu ý vận hành |
| --- | --- |
| Broker tạm mất kết nối | Outbox giữ bản ghi chưa xử lý; relay thử lại theo lịch (có giới hạn số lần thử). |
| Pod dừng sau khi publish, trước khi cập nhật outbox | Sự kiện có thể được phát lại; consumer dùng Lease-Fenced Inbox để chống xử lý trùng/zombie. |
| Worker dừng giữa chừng khi đang transcode | Lease hết hạn (`lockedUntil`) cho phép worker khác tiếp quản; Redis Streams dùng `XAUTOCLAIM` sau thời gian idle. |
| Lỗi media không hợp lệ hoặc quá số lần retry | Chuyển sang DLQ / đánh dấu thất bại; cần kiểm tra DLQ và trạng thái inbox trước khi replay. |
| Upload artifact bị gián đoạn | Thư mục tạm cục bộ được dọn dẹp, nhưng artifact đã tải một phần lên Object Storage không tự rollback. |

> Không có cam kết trong tài liệu này về high availability, backup, thứ tự xử lý toàn cục, exactly-once hoặc phục hồi tự động mọi lỗi. Cấu hình broker, Redis, database, storage và môi trường triển khai quyết định các bảo đảm thực tế.

---

## Cấu trúc Monorepo

```text
my-cast/
├── app/
│   ├── backend/             # NestJS 11 API (DDD modules, Outbox, Redis Streams, SSE, Auth, Storage)
│   ├── video-transcoder/    # NestJS 11 Worker (RabbitMQ consumer, FFmpeg/FFprobe, JobWatcher, Lease-Fenced Inbox)
│   └── frontend/            # Next.js 16 App Router (HLS.js player, upload, dashboard)
├── docs/                    # Đặc tả giao diện, luồng màn hình & tài liệu kỹ thuật
├── .github/workflows/       # CI/CD tách biệt theo path cho backend, video-transcoder, frontend
├── docker-compose.infra.yml # PostgreSQL 16, Redis 7, RabbitMQ 3 (+ consumer-timeout), MinIO (+ webhook init)
└── docker-compose.yml       # Các dịch vụ ứng dụng MyCast
```

---

## Chạy dự án cục bộ (Docker)

1. **Khởi động hạ tầng** (PostgreSQL 16, Redis 7, RabbitMQ 3 + consumer-timeout policy, MinIO + bucket/webhook init):

```bash
docker compose -f docker-compose.infra.yml up -d
```

2. **Cấu hình biến môi trường** trong `app/backend/.env`, `app/video-transcoder/.env` và `app/frontend/.env`, sau đó khởi động các dịch vụ ứng dụng:

```bash
docker compose up -d
```

| Dịch vụ / Giao diện | Port mặc định |
| --- | --- |
| Frontend (Next.js) | `http://localhost:3000` |
| Backend API (NestJS) | `http://localhost:3001` |
| Video Transcoder | `http://localhost:3002` |
| RabbitMQ Management | `http://localhost:15672` |
| MinIO Console | `http://localhost:9001` |

---

## Kiểm thử & CI/CD

Mỗi service (`app/backend/`, `app/video-transcoder/`, `app/frontend/`) có workflow kiểm tra riêng tại [`.github/workflows/`](.github/workflows/) với các bước lint, test và build:

```bash
# Backend
cd app/backend && npm run lint && npm test && npm run build

# Video Transcoder
cd app/video-transcoder && npm test && npm run build

# Frontend
cd app/frontend && npm run lint && npm run build
```

---

## Tài liệu liên quan

- [Design System (`DESIGN.md`)](DESIGN.md)
- [Sơ đồ luồng màn hình](docs/screens/screen-flow.mmd)
- [Đặc tả giao diện](docs/requirement/ui/ui-specifications.md)
- [Backend](app/backend/README.md) | [Frontend](app/frontend/README.md) | [Video Transcoder](app/video-transcoder/README.md)

---

**Tác giả:** Nguyễn Anh Tú — [github.com/maxkepter](https://github.com/maxkepter) | `tuna26hn@gmail.com`
