# MyCast

> Nền tảng chia sẻ video, podcast và nội dung đa phương tiện — **Dự án cá nhân (Solo Project)** tập trung vào kiến trúc hệ thống phân tán, xử lý bất đồng bộ tin cậy và khả năng chịu lỗi.

**MyCast** là nền tảng chia sẻ video, podcast và nội dung đa phương tiện. Trọng tâm kỹ thuật của dự án là **xử lý bất đồng bộ trong hệ thống phân tán**: tiếp nhận video nhanh, chuyển công việc nặng sang dịch vụ riêng và trao đổi kết quả qua các kênh thông điệp.

Hệ thống được thiết kế để đối mặt với các lỗi như mất kết nối mạng, broker tạm thời không khả dụng hoặc tiến trình/pod dừng đột ngột. Các cơ chế phục hồi trong mã nguồn giảm rủi ro mất công việc, nhưng **không đảm bảo exactly-once hay tự phục hồi mọi trường hợp**. Những giới hạn hiện tại được nêu bên dưới.

---

## Tổng quan nhanh (Dành cho Nhà tuyển dụng)

| Hạng mục | Chi tiết |
| --- | --- |
| **Vai trò & Quy mô** | Solo Full-stack & System Engineer (Thiết kế kiến trúc, Backend, Transcoder Worker, Frontend, Docker & CI) |
| **Kiến trúc cốt lõi** | Modular Monolith (DDD) + Decoupled Producer–Consumer Workers, Transactional Outbox & Lease-Fenced Inbox, Hierarchical `JobWatcher` |
| **Stack chính** | TypeScript, NestJS 11, Next.js 16 (React 19, Tailwind CSS, HLS.js), PostgreSQL 16 (TypeORM), RabbitMQ 3, Redis 7 (Streams / BullMQ), FFmpeg/FFprobe, S3 / MinIO / Cloudflare R2 |
| **Chất lượng & CI/CD** | Vitest, `oxlint`, `next build` / `nest build`, path-filtered GitHub Actions CI & Docker Compose |
| **Danh mục Tài liệu** | [Chỉ mục tài liệu đầy đủ (`docs/README.md`)](docs/README.md) |

---

## Hướng dẫn Nhà tuyển dụng Tự kiểm chứng theo từng mục trong CV (CV Verification Matrix)

Mỗi mục trong CV cho dự án **MyCast (Solo)** đều được ánh xạ trực tiếp tới tài liệu kiến trúc, mã nguồn thực thi, unit/integration test và lệnh `vitest` chạy độc lập tại máy cục bộ.

### 1. Modular Monolith (DDD), Decoupled Producer–Consumer Workers & Broker–SSE
- **Giải thích kỹ thuật:** Backend ([`app/backend/`](app/backend/)) tổ chức theo Domain-Driven Design (`core/`, `features/`, `infra/`), tách biệt ranh giới giữa các module bằng DI contracts thay vì import nội bộ chéo. Khi client hoàn tất upload, API Producer chỉ ghi trạng thái vào PostgreSQL và trả về ngay; công việc FFmpeg nặng được đẩy qua **RabbitMQ** (4 tầng retry TTL `2m → 5m → 10m → 30m` và DLQ `video.transcode.dlq`) sang microservice consumer độc lập ([`app/video-transcoder/`](app/video-transcoder/)). Kết quả xử lý quay lại backend qua **Redis Streams** (`XREADGROUP`, `XAUTOCLAIM`, `XACK`) để phát trạng thái real-time qua **SSE** (`@Sse(':videoId/status/events')` kèm snapshot ban đầu và heartbeat 20s).
- **Tài liệu & Sơ đồ:**
  - [Kiến trúc Messaging](docs/modules/core/messaging/architecture.md) | [RabbitMQ Retry Topology](docs/modules/core/messaging/queue/rabbitmq-retry-topology.mmd) | [Redis Streams & SSE](docs/modules/core/messaging/event-stream/redis-stream-sse.mmd)
  - [Upload Video Flow](docs/modules/features/video/upload-video.mmd) | [Process Video Flow](docs/modules/features/video/process-video.mmd) | [Bounded Contexts](docs/domain/context.mmd)
- **Mã nguồn thực thi (`.ts`):**
  - [`video-upload.service.ts`](app/backend/src/modules/features/video/application/services/video-upload.service.ts), [`video.controller.ts`](app/backend/src/modules/features/video/infra/controllers/video.controller.ts), [`video-status-stream.service.ts`](app/backend/src/modules/features/video/application/services/video-status-stream.service.ts)
  - [`redis-stream-runner.ts`](app/backend/src/modules/core/event/infrastructure/redis-stream/redis-stream-runner.ts), [`video-process-completed.consumer.ts`](app/backend/src/modules/features/video/infra/listeners/video-process-completed.consumer.ts), [`video-process-failed.consumer.ts`](app/backend/src/modules/features/video/infra/listeners/video-process-failed.consumer.ts)
  - [`video-process.topology.ts`](app/video-transcoder/src/modules/core/video-process/infra/messaging/video-process.topology.ts), [`video-process.service.ts`](app/video-transcoder/src/modules/core/video-process/application/services/video-process.service.ts)
- **Kiểm thử (`.spec.ts`):**
  - [`video-upload.service.spec.ts`](app/backend/src/modules/features/video/application/services/video-upload.service.spec.ts), [`video-process-completed.consumer.spec.ts`](app/backend/src/modules/features/video/infra/listeners/video-process-completed.consumer.spec.ts), [`video-process-failed.consumer.spec.ts`](app/backend/src/modules/features/video/infra/listeners/video-process-failed.consumer.spec.ts)
  - [`video-process.topology.spec.ts`](app/video-transcoder/src/modules/core/video-process/infra/messaging/video-process.topology.spec.ts), [`video-process.service.spec.ts`](app/video-transcoder/src/modules/core/video-process/application/services/video-process.service.spec.ts)
- **Lệnh chạy kiểm chứng:**
```bash
cd app/backend && npx vitest run src/modules/features/video/application/services/video-upload.service.spec.ts src/modules/features/video/infra/listeners/video-process-completed.consumer.spec.ts src/modules/features/video/infra/listeners/video-process-failed.consumer.spec.ts
cd app/video-transcoder && npx vitest run src/modules/core/video-process/infra/messaging/video-process.topology.spec.ts src/modules/core/video-process/application/services/video-process.service.spec.ts
```

### 2. Transactional Outbox & Lease-Fenced Inbox (`attemptId`, `lockedUntil`, atomic Inbox-to-Outbox commit)
- **Giải thích kỹ thuật:** Loại bỏ lỗi dual-write giữa database và message broker bằng bảng `outbox_messages` ghi chung transaction với thay đổi nghiệp vụ, sau đó cron relay đọc và publish bất đồng bộ. Ở chiều consumer, `inbox_messages` áp dụng cơ chế Lease-Fenced Inbox: mỗi lần nhận việc sinh `attemptId` (fencing token) và `lockedUntil` TTL (mặc định `120s` trong `VideoUploadConsumer`). Khi hoàn tất hoặc thất bại vĩnh viễn, `completeWithOutbox` / `failTerminalWithOutbox` cập nhật trạng thái inbox và chèn sự kiện kết quả vào outbox trong cùng một PostgreSQL transaction — chỉ thành công nếu `attemptId` và `lockedUntil > now()` vẫn khớp, ngăn zombie worker ghi đè.
- **Tài liệu & Sơ đồ:**
  - [Kiến trúc Messaging](docs/modules/core/messaging/architecture.md) | [Outbox Relay](docs/modules/core/messaging/outbox/outbox-relay.mmd) | [Claim for Execution](docs/modules/core/messaging/inbox/seq-digram/claim-for-execution.mmd) | [Lease-Fenced Inbox](docs/modules/core/messaging/inbox/seq-digram/lease-fenced-inbox.mmd)
- **Mã nguồn thực thi (`.ts`):**
  - [`outbox-processor.service.ts`](app/backend/src/modules/core/messaging/application/services/outbox-processor.service.ts), [`outbox-processor.cron.ts`](app/backend/src/modules/core/messaging/infra/jobs/outbox-processor.cron.ts)
  - [`inbox.service.ts`](app/video-transcoder/src/modules/core/messaging/contracts/inbox/inbox.service.ts), [`video-upload.consumer.ts`](app/video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.ts), [`1763000000000-AddInboxLeaseColumns.ts`](app/video-transcoder/src/modules/core/database/migrations/1763000000000-AddInboxLeaseColumns.ts)
- **Kiểm thử (`.spec.ts`):**
  - [`outbox-processor.service.spec.ts`](app/backend/src/modules/core/messaging/application/services/outbox-processor.service.spec.ts)
  - [`inbox.service.spec.ts`](app/video-transcoder/src/modules/core/messaging/contracts/inbox/inbox.service.spec.ts), [`video-upload.consumer.spec.ts`](app/video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.spec.ts)
- **Lệnh chạy kiểm chứng:**
```bash
cd app/backend && npx vitest run src/modules/core/messaging/application/services/outbox-processor.service.spec.ts
cd app/video-transcoder && npx vitest run src/modules/core/messaging/contracts/inbox/inbox.service.spec.ts src/modules/core/video-process/infra/consumers/video-upload.consumer.spec.ts
```

### 3. Hierarchical `JobWatcher` & Child Isolation (2-stage budgets, progress-gated lease renewal, `isolateFailure`, `AbortSignal`)
- **Giải thích kỹ thuật:** Giám sát vòng đời job FFmpeg bằng ngân sách thời gian 2 pha: pha khảo sát (`surveyBudgetMs`) chuyển tiếp sang pha thực thi (`enterExecutionStage(executionBudgetMs)`). Các điều kiện ngoại vi (`JobWatchCondition`) chạy theo chu kỳ nhưng chỉ gia hạn lease khi `hasProgressSinceLastCheck` là `true` (progress-gated lease renewal). Nhiều `ChildJobWatcher` được ghép kênh (multiplexed) trên một master timer duy nhất: với `isolateFailure: true`, lỗi ở tác vụ con chỉ hủy `AbortSignal` của riêng con đó (bulkhead isolation); mặc định `isolateFailure: false` sẽ lan truyền hủy toàn bộ session cha qua `AbortSignal`.
- **Tài liệu & Sơ đồ:**
  - [Kiến trúc JobWatcher](docs/modules/core/job-watcher/architecture.md) | [Vòng đời JobWatcher](docs/modules/core/job-watcher/job-watcher-lifecycle.mmd)
- **Mã nguồn thực thi (`.ts`):**
  - [`job-watcher.contract.ts`](app/video-transcoder/src/modules/core/job-watcher/contracts/job-watcher.contract.ts), [`job-watcher-factory.service.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/job-watcher-factory.service.ts)
  - [`root-job-watcher.session.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/root-job-watcher.session.ts), [`child-job-watcher.session.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/child-job-watcher.session.ts)
- **Kiểm thử (`.spec.ts`):**
  - [`job-watcher.service.spec.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/job-watcher.service.spec.ts), [`job-watcher.module.spec.ts`](app/video-transcoder/src/modules/core/job-watcher/job-watcher.module.spec.ts)
- **Lệnh chạy kiểm chứng:**
```bash
cd app/video-transcoder && npx vitest run src/modules/core/job-watcher/application/services/job-watcher.service.spec.ts src/modules/core/job-watcher/job-watcher.module.spec.ts
```

### 4. Multi-Node Storage Pool & Bounded HLS Worker Pool (`StoragePoolManager`, `HeadBucket` probe, quota-aware Round-Robin, `publicClient` 2-tier HLS rewrite, 32-worker bounded upload pool with `.m3u8` barrier & recovery)
- **Giải thích kỹ thuật:** `StoragePoolManager` quản lý đa node S3-compatible (Cloudflare R2 / MinIO / AWS S3), kiểm tra kết nối qua `S3BucketProbeAdapter` (`HeadBucketCommand` với timeout 10s), chọn node theo Round-Robin có xét quota (`selectNodeForSize`). Khi phát video, `VideoPlaybackService` dùng `publicClient` (`getPublicClientForNode`) kết hợp `HlsManifestRewriter` để ký URL 2 tầng (master `.m3u8` -> media `.m3u8` -> các segment `.ts`). Ở chiều worker, `HttpCloudStorageService` batch presign và tải artifact HLS lên qua bounded worker pool tối đa 32 worker (`MAX_POOL_CONCURRENCY = 32`), đảm bảo `.m3u8` barrier (chỉ publish playlist sau khi toàn bộ segment hoàn tất) và cơ chế refresh URL/retry khi gần hết hạn.
- **Tài liệu & Sơ đồ:**
  - [Kiến trúc Storage Pool](docs/modules/core/storage/architecture.md) | [Batch Presign & 32-Worker Pool](docs/modules/core/storage/batch-presign-worker-pool.mmd) | [Internal HTTP Auth](docs/modules/core/internal-com/internal-http-auth.mmd) | [Watch Video HLS Flow](docs/modules/features/video/watch-video-hls.mmd)
- **Mã nguồn thực thi (`.ts`):**
  - [`storage-pool-manager.ts`](app/backend/src/modules/core/storage/application/services/storage-pool-manager.ts), [`s3-bucket-probe.adapter.ts`](app/backend/src/modules/core/storage/infrastructure/adapters/s3-bucket-probe.adapter.ts), [`s3-storage.service.ts`](app/backend/src/modules/core/storage/infrastructure/s3-storage.service.ts)
  - [`video-playback.service.ts`](app/backend/src/modules/features/video/application/services/video-playback.service.ts), [`hls-manifest-rewriter.ts`](app/backend/src/modules/features/video/domain/services/hls-manifest-rewriter.ts)
  - [`http-cloud-storage.service.ts`](app/video-transcoder/src/modules/core/storage/cloud-storage/services/http-cloud-storage.service.ts)
- **Kiểm thử (`.spec.ts`):**
  - [`storage-pool-manager.spec.ts`](app/backend/src/modules/core/storage/application/services/storage-pool-manager.spec.ts), [`s3-storage.service.spec.ts`](app/backend/src/modules/core/storage/infrastructure/s3-storage.service.spec.ts)
  - [`video-playback.service.spec.ts`](app/backend/src/modules/features/video/application/services/video-playback.service.spec.ts), [`hls-manifest-rewriter.spec.ts`](app/backend/src/modules/features/video/domain/services/hls-manifest-rewriter.spec.ts)
  - [`http-cloud-storage.service.spec.ts`](app/video-transcoder/src/modules/core/storage/cloud-storage/services/http-cloud-storage.service.spec.ts)
- **Lệnh chạy kiểm chứng:**
```bash
cd app/backend && npx vitest run src/modules/core/storage/application/services/storage-pool-manager.spec.ts src/modules/core/storage/infrastructure/s3-storage.service.spec.ts src/modules/features/video/application/services/video-playback.service.spec.ts src/modules/features/video/domain/services/hls-manifest-rewriter.spec.ts
cd app/video-transcoder && npx vitest run src/modules/core/storage/cloud-storage/services/http-cloud-storage.service.spec.ts
```

### 5. OAuth2/JWT Auth, RBAC & Path-Filtered Monorepo CI (Google OAuth 2.0 + JWT refresh-token rotation, `RoleGuard`, GitHub Actions)
- **Giải thích kỹ thuật:** Xác thực người dùng bằng Google OAuth 2.0 (`google-auth-library`) kết hợp cấp phát JWT access token và refresh-token rotation lưu DB (`RefreshTokenService`), bảo vệ route theo vai trò qua `JwtGuard` và `RoleGuard`. Pipeline CI trên GitHub Actions tách biệt theo `paths` cho từng service (`app/backend/**`, `app/video-transcoder/**`, `app/frontend/**`) chạy `lint`, `Vitest` và `build` độc lập (CD deploy hiện được comment tạm trong workflow).
- **Tài liệu & Sơ đồ:**
  - [OAuth2, JWT & RBAC Flow](docs/modules/features/auth/oauth2-jwt-rbac.mmd) | [Frontend Auth & Landing](docs/architecture/frontend-auth-and-landing.mmd)
- **Mã nguồn & Workflow:**
  - [`auth.service.ts`](app/backend/src/modules/features/auth/application/services/auth.service.ts), [`refresh-token.service.ts`](app/backend/src/modules/features/auth/application/services/refresh-token.service.ts), [`jwt.guard.ts`](app/backend/src/modules/features/auth/infra/guards/jwt.guard.ts), [`role.guard.ts`](app/backend/src/modules/features/auth/infra/guards/role.guard.ts), [`auth.controller.ts`](app/backend/src/modules/features/auth/infra/controllers/auth.controller.ts)
  - [`.github/workflows/backend.yml`](.github/workflows/backend.yml), [`.github/workflows/video-transcoder.yml`](.github/workflows/video-transcoder.yml), [`.github/workflows/frontend.yml`](.github/workflows/frontend.yml)
- **Kiểm thử (`.spec.ts`):**
  - [`auth.service.spec.ts`](app/backend/src/modules/features/auth/application/services/auth.service.spec.ts), [`role.guard.spec.ts`](app/backend/src/modules/features/auth/infra/guards/role.guard.spec.ts), [`auth.controller.spec.ts`](app/backend/src/modules/features/auth/infra/controllers/auth.controller.spec.ts)
- **Lệnh chạy kiểm chứng:**
```bash
cd app/backend && npx vitest run src/modules/features/auth/application/services/auth.service.spec.ts src/modules/features/auth/infra/guards/role.guard.spec.ts src/modules/features/auth/infra/controllers/auth.controller.spec.ts
```

---

## Tech Stack & Thành phần hệ thống

| Thành phần | Công nghệ / Vai trò |
| --- | --- |
| [`app/frontend/`](app/frontend/) | Giao diện **Next.js 16** (React 19, Tailwind CSS, HLS.js, `@react-oauth/google`) cho người xem, nhà sáng tạo và quản trị. |
| [`app/backend/`](app/backend/) | API **NestJS 11** (TypeScript, TypeORM) quản lý nghiệp vụ video, kênh, tương tác, xác thực, storage pool, SSE và phát sự kiện. |
| [`app/video-transcoder/`](app/video-transcoder/) | Dịch vụ **NestJS 11** độc lập xử lý video bằng **FFmpeg/FFprobe** (tạo HLS adaptive bitrate, thumbnail, preview) với `JobWatcher`. |
| **PostgreSQL 16** | Lưu dữ liệu nghiệp vụ và bảng `outbox_messages` / `inbox_messages` phục vụ giao tiếp tin cậy. |
| **RabbitMQ 3** | Chuyển sự kiện `video.upload` tới `video-transcoder` kèm 4 tầng retry TTL (`2m/5m/10m/30m`) và DLQ. |
| **Redis 7 (Streams / Cache)** | Chuyển sự kiện kết quả xử lý (`completed` / `failed`) từ worker về backend qua consumer group; cooldown lượt xem & cache. |
| **Object Storage** | **MinIO / Cloudflare R2 / AWS S3** lưu video nguồn và các artifact HLS (không truyền nhị phân qua message broker). |

---

## Luồng xử lý & Phát video bất đồng bộ End-to-End

```mermaid
sequenceDiagram
    autonumber
    participant Client as Client (Next.js)
    participant API as Backend (NestJS)
    participant DB as PostgreSQL
    participant MQ as RabbitMQ
    participant Worker as Video Transcoder
    participant Store as Object Storage (S3/R2/MinIO)
    participant Stream as Redis Streams

    Client->>API: Yêu cầu presigned PUT URL & hoàn tất tải video
    API->>DB: Transaction: cập nhật video + ghi Outbox (VideoUploadedEvent)
    API-->>Client: Phản hồi ngay, không chờ transcoding
    Client->>API: Kết nối SSE (:videoId/status/events)
    API->>MQ: Outbox relay phát video.upload
    MQ->>Worker: Giao sự kiện video.upload
    Worker->>DB: Claim Lease-Fenced Inbox (attemptId, lockedUntil)
    Worker->>Store: Tải video nguồn
    Worker->>Worker: FFprobe/FFmpeg HLS & tạo thumbnail (JobWatcher)
    Worker->>Store: Bounded 32-worker pool upload artifact + .m3u8 barrier
    Worker->>DB: Atomic Inbox-to-Outbox commit (completed/failed)
    Worker->>Stream: Outbox relay phát kết quả lên Redis Streams
    Stream->>API: Consumer group (XREADGROUP/XAUTOCLAIM) nhận kết quả
    API->>DB: Cập nhật trạng thái & metadata renditions
    API-->>Client: Đẩy sự kiện cập nhật qua SSE
    Client->>API: Yêu cầu phát video (WatchVideo)
    API-->>Client: Trả về 2-tier signed HLS manifest (publicClient)
```

Backend và transcoder không giữ kết nối HTTP xuyên suốt thời gian xử lý. Nội dung video và artifact đi trực tiếp qua Object Storage (tích hợp webhook S3/MinIO tại `/videos/webhooks/s3`), không nằm trong payload của message broker.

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

## Cấu trúc Monorepo & Tài liệu

```text
my-cast/
├── app/
│   ├── backend/             # NestJS 11 API (DDD modules, Outbox, Redis Streams, SSE, Auth, Storage Pool)
│   ├── video-transcoder/    # NestJS 11 Worker (RabbitMQ consumer, FFmpeg/FFprobe, JobWatcher, Lease-Fenced Inbox)
│   └── frontend/            # Next.js 16 App Router (HLS.js player, upload, dashboard)
├── docs/                    # Chỉ mục docs/README.md, sơ đồ .mmd, kiến trúc core/features, ADR & đặc tả UI
├── .github/workflows/       # CI/CD tách biệt theo path cho backend, video-transcoder, frontend
├── docker-compose.infra.yml # PostgreSQL 16, Redis 7, RabbitMQ 3 (+ consumer-timeout), MinIO (+ webhook init)
└── docker-compose.yml       # Các dịch vụ ứng dụng MyCast
```

- **Chỉ mục tài liệu trung tâm:** [`docs/README.md`](docs/README.md)
- **Design System:** [`DESIGN.md`](DESIGN.md) | [`docs/DESIGN_SYSTEM.md`](docs/DESIGN_SYSTEM.md)
- **Tài liệu từng service:** [`app/backend/README.md`](app/backend/README.md) | [`app/video-transcoder/README.md`](app/video-transcoder/README.md) | [`app/frontend/README.md`](app/frontend/README.md)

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

Mỗi service (`app/backend/`, `app/video-transcoder/`, `app/frontend/`) có workflow kiểm tra riêng tại [`.github/workflows/`](.github/workflows/) với các bước lint, test và build theo đường dẫn thay đổi:

```bash
# Backend (loại trừ integration test cần S3/MinIO thật khi chạy unit CI)
cd app/backend && npm run lint && npm test -- --exclude src/modules/core/storage/storage.integration.spec.ts && npm run build

# Video Transcoder
cd app/video-transcoder && npm test && npm run build

# Frontend
cd app/frontend && npm run lint && npm run build
```

---

## Tác giả & Liên hệ

**Nguyễn Anh Tú** — [github.com/maxkepter](https://github.com/maxkepter) | `tuna26hn@gmail.com`
