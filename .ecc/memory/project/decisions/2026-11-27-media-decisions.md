---
id: 2026-11-27-media-decisions
title: "Phân tích quyết định upload và transcoder"
kind: decision
scope: project
trust: unreviewed
created_at: 2026-11-27T15:32:05Z
tags: [decisions, upload, transcoder, storage, sse, approvals]
---

# Phân tích quyết định upload và transcoder

## Context & Problem

Dựa trên archive upload-video và active video-transcoder-process. Các mục Phân tích/Khuyến nghị là nhận định, không phải consent mới. Pipeline matrix correction phủ định cách ghi approval Q8/Q9 cũ. Code trong workspace chưa đồng nghĩa triển khai/audit xong.

## Content / Decision / Findings

### V1 — Browser upload trực tiếp S3; backend quản metadata và finalize

- **Chọn:** Presigned PUT; StorageObject PENDING; sau upload HeadObject và READY; Video UPLOADED + outbox event trong một PostgreSQL transaction.
- **Lý do:** Giảm băng thông backend; không tin lời client rằng file đã upload xong. Giữ state video và enqueue cùng commit.
- **Đánh đổi suy ra:** S3 và PostgreSQL không chung transaction. Object có thể đã tồn tại/READY nhưng transaction Video/outbox lỗi; cần retry/reconciliation, không thể gọi toàn bộ luồng atomic. HeadObject xác minh tồn tại/metadata, không tự chứng minh magic bytes hoặc media hợp lệ; probe vẫn cần.
- **Biên an toàn:** Axios client dành cho presigned URL không gắn Authorization; bucket CORS là điều kiện riêng, không tự thay hạ tầng trong feature.
- **Nguồn:** `docs/workflow/archive/2026-11-27-upload-video/plan.md:12-21,127-131,147-149`; `backend/src/modules/features/video/application/services/video-upload.service.ts:196-225`.

### V2 — Axios-only SSE + persisted snapshot, không EventSource

- **Chọn và lý do trong plan:** Browser EventSource không cho tùy ý thêm Authorization header; dùng apiClient Axios để giữ Bearer JWT/refresh interceptors. Snapshot lưu failureReason giúp client nối muộn vẫn thấy kết quả.
- **Đánh đổi:** Phải tự parse SSE theo chunk, quản reconnect/abort/terminal state; không có đầy đủ hành vi sẵn của EventSource. "Axios-only" là constraint client, không tự làm giao thức bền hơn.
- **Giới hạn:** SSE trong plan extension là process-local, non-durable; persisted snapshot giúp khôi phục trạng thái khi reconnect, không biến live push thành broadcast nhiều instance. Deploy nhiều replica cần chốt routing/fan-out nếu yêu cầu mọi client nhận ngay.
- **Nguồn:** upload plan `:15,95-96,130-131`; `docs/workflow/active/2026-11-27-video-transcoder-process/plan.md:451`.

### V3 — RabbitMQ cho job/command, Redis Stream cho outcome và integration events

- **Chọn:** Video upload job qua exchange video.events/queue video.transcode.queue; completed/failed qua Redis Stream theo event name. Migration còn phân bổ mail/storage commands qua RabbitMQ và interaction events qua Redis.
- **Lý do rõ:** Khớp consumer backend hiện có, completed đối xứng failed; không tạo transport mới cho feature.
- **Đánh đổi suy ra:** Vận hành cả PostgreSQL, RabbitMQ và Redis; cần hai bộ retry/DLQ/monitoring. Không suy ra mọi command/event bắt buộc luôn dùng transport này trong tương lai.
- **Schema compatibility:** Wire event name thực tế là `video.upload`, không phải `video.uploaded`; trường timestamp `occuredOn` giữ đúng spelling hiện có. Plan upload/migration có ví dụ timestamp khác nhau; đối chiếu event class và DTO trước khi phát message.
- **Nguồn:** migration plan `:4-11`; transcoder plan `:94-117,134-171`; `backend/src/modules/features/video/domain/events/video-uploaded.event.ts:3`.

### V4 — Một cohesive pipeline service, reuse contracts; master playlist upload cuối

- **Chọn:** VideoProcessService orchestration, dùng storage/local-storage/transcode/messaging có sẵn, không dependency mới hay repository riêng. Probe trước transcode; upload tuần tự, master.m3u8 cuối; finally cleanup temp; sanitize failure reason.
- **Lợi ích:** Ít abstraction, mocks theo boundary rõ; master playlist chưa xuất hiện cho đến khi các asset lần chạy đó đã upload. Asset prefixes tránh webhook tự kích lại job.
- **Giới hạn:** Upload master cuối là publication discipline, không phải transaction nhiều object. Nếu retry ghi đè key đã được publish, reader có thể thấy hỗn hợp phiên bản; master cũ vẫn có thể tồn tại. Outbox publish cũng không chung transaction với S3.
- **Nút thắt có chủ đích:** Sequential uploads dễ kiểm soát thứ tự nhưng chậm khi nhiều segment. Chỉ thêm bounded concurrency khi đo thấy upload chiếm ưu thế; vẫn giữ barrier master cuối.
- **Nguồn:** transcoder plan `:15-32,257-261,294-326`; `video-transcoder/src/modules/core/video-process/application/services/video-process.service.ts:172-223`.

### V5 — Prefetch 1, Nack(false), DLQ: lỗi không tự retry job ngay

- **Chọn:** Prefetch mặc định 1 để hạn chế long-running FFmpeg jobs chưa ACK trên channel/consumer configuration; lỗi/invalid message Nack không requeue và đưa DLQ khi topology khớp.
- **Đánh đổi:** Tránh vòng lặp poison job và tiết kiệm CPU, nhưng không có automatic transient retry cho job chỉ nhờ outbox retry. Prefetch không phải global concurrency limit cho mọi process/channel; không giải quyết consumer_timeout của job quá dài.
- **Khuyến nghị:** Phân biệt retry của relay, retry của Redis consumer, retry của transcoding job; không gộp thành một cam kết "retry 3 lần" từ business docs. Cần quyết định riêng cho transient job failure/replay và inbox FAILED/PENDING trước khi tái chạy.
- **An toàn vận hành:** Nếu queue có DLX arguments khác, dừng; không purge/delete/recreate queue để vượt PRECONDITION_FAILED.
- **Nguồn:** transcoder plan `:23,484-488,531,619,641-646`; `docs/requirement/specs/business-rules-catalog.md:44`.

### V6 — HTTP storage nội bộ thay direct S3 từ transcoder: định hướng có, chi tiết chưa đủ consent

- **Đề xuất:** Backend sở hữu node routing/registry; transcoder xin presigned download và stream upload qua HTTP. Auth shared-secret header chỉ cho internal storage routes, no redirects, không gắn lên presigned requests. Internal upload cap đề xuất 1 GB; user-video limit vẫn 100 MB.
- **Lợi ích suy ra:** Không phân phối credential/node-selection logic sang worker; reuse StorageContract và metadata registry.
- **Đánh đổi:** Artifact uploads lại đi qua backend, tăng băng thông/availability dependency; mỗi artifact thêm HTTP/DB work. Việc user upload trực tiếp S3 nhưng artifact qua backend là hai lựa chọn riêng, không phải mâu thuẫn tự thân.
- **Blocker:** Plan yêu cầu guard trước body consumption nhưng parser mặc định có thể pre-consume JSON; T7 scope loại main.ts. Đây là mâu thuẫn thiết kế/phạm vi cần planner giải quyết, không phải executor lách scope.
- **Data safety:** Đề xuất upsert registry khi retry; không xóa object sẵn có nếu DB save lỗi. Không có atomic S3+DB, vẫn cần recovery/reconciliation.
- **Approval:** Q1 chọn hướng HTTP theo matrix; chi tiết Q8 không được coi đã duyệt vì correction. Không tự tạo API hoặc thay parser theo record này.
- **Nguồn:** transcoder plan `:203-218,558-575,637,644`; pipeline `task-matrix.md:4-6,16-17`.

### V7 — JSONB processingMetadata và terminal first-writer-wins

- **Đề xuất:** Nullable JSONB + migration, giữ source videoFile và thumbnail người dùng; conditional update từ UPLOADED/PROCESSING; late completed không ghi đè FAILED/PROCESSED; SSE sau DB update.
- **Lợi ích:** Không phải thêm bảng asset cho metadata chủ yếu đọc theo video; conditional predicate chặn read-modify-write race.
- **Đánh đổi:** JSONB ít ràng buộc schema DB hơn columns/bảng asset; cần DTO/domain validation. First terminal wins bảo vệ race nhưng failure tạm thời đến trước có thể chặn completed hợp lệ về sau. Phù hợp hay không phụ thuộc chính sách retry/version của job.
- **Giới hạn:** DB cập nhật xong nhưng process chết trước emit vẫn mất live SSE; snapshot đọc lại khắc phục trạng thái, không replay notification.
- **Trạng thái:** Code đã có trong dirty workspace; T9 blocked, chưa independent audit; Q9 approval cũ bị correction. Không gọi quyết định này là accepted mới.
- **Nguồn:** transcoder plan `:450-453,577-588,645`; pipeline `task-matrix.md:4,18`; `backend/src/modules/features/video/application/handlers/video-process-completed.handler.ts:26-83`.

### V8 — Fallback 360p cho source thấp hơn 360p mâu thuẫn no-upscale

- **Chọn trong plan:** Lọc height<=source; nếu rỗng vẫn chọn 360p. Test yêu cầu source 240p thành 360p.
- **Đối chiếu:** Business rule BR-TRC-02 cấm upscale. Code ladder giữ fallback 360p nên source 240p thật sự được chọn rendition cao hơn nguồn.
- **Phân tích:** Không được ghi đồng thời "không upscale" và "fallback 360p" như hai điều luôn đúng. Mức độ phù hợp phải được người dùng chốt, không do model chọn mặc định.
- **Phương án khuyến nghị, chưa duyệt:** Nếu no-upscale là bắt buộc, dùng source-sized/even dimensions hoặc thêm rung thấp phù hợp; nếu giữ minimum 360p, cần explicit exception và cập nhật requirement/test liên quan. Chưa sửa code.
- **Nguồn:** transcoder plan `:280-293,500`; `docs/requirement/specs/business-rules-catalog.md:40`; `video-transcoder/src/modules/core/video-process/domain/value-objects/hls-rendition-ladder.vo.ts:70-81`.

## References & Links

- Relates to: 2026-11-27-messaging-decisions, 2026-11-27-workflow-checkpoint, 2026-11-27-decision-analysis-index
- Refines: 2026-11-27-source-map — chuẩn hóa cách gọi event: `video.upload` là wire name.
