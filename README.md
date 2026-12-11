# MyCast

**MyCast** là nền tảng chia sẻ video, podcast và nội dung đa phương tiện. Trọng tâm kỹ thuật của dự án là **xử lý bất đồng bộ trong hệ thống phân tán**: tiếp nhận video nhanh, chuyển công việc nặng sang dịch vụ riêng và trao đổi kết quả qua các kênh thông điệp.

Hệ thống được thiết kế để đối mặt với các lỗi như mất kết nối mạng, broker tạm thời không khả dụng hoặc tiến trình/pod dừng đột ngột. Các cơ chế phục hồi trong mã nguồn giảm rủi ro mất công việc, nhưng **không đảm bảo exactly-once hay tự phục hồi mọi trường hợp**. Những giới hạn hiện tại được nêu bên dưới.

---

## Tổng quan hệ thống

| Hạng mục | Chi tiết |
| --- | --- |
| **Kiến trúc cốt lõi** | Modular Monolith (DDD) + Decoupled Producer–Consumer Workers, Transactional Outbox & Lease-Fenced Inbox, Hierarchical `JobWatcher` |
| **Stack chính** | TypeScript, NestJS 11, Next.js 16 (React 19, Tailwind CSS, HLS.js), PostgreSQL 16 (TypeORM), RabbitMQ 3, Redis 7 (Streams / BullMQ), FFmpeg/FFprobe, S3 / MinIO / Cloudflare R2 |
| **Chất lượng & CI/CD** | Vitest, `oxlint`, `next build` / `nest build`, path-filtered GitHub Actions CI & Docker Compose |
| **Tài liệu kỹ thuật** | [Chỉ mục tài liệu đầy đủ (`docs/README.md`)](docs/README.md) \| [Sơ đồ luồng màn hình (`screen-flow.mmd`)](docs/screens/screen-flow.mmd) |

---

## Kiến trúc & Điểm nhấn kỹ thuật

Mỗi thành phần cốt lõi trong hệ thống được tổ chức tách biệt qua hợp đồng (DI contracts / message schemas), đi kèm sơ đồ kiến trúc, mã nguồn và bộ test độc lập:

### 1. Modular Monolith (DDD) & Ranh giới Module qua DI Contracts
```mermaid
flowchart LR
    subgraph Backend["app/backend (Modular Monolith - DDD)"]
        Features["features/ (video, auth, user, channel, interaction, search, recommendation)"]
        Contracts["DI Contracts & Domain Events"]
        Core["core/ (storage, messaging, event, internal-com, cache)"]
        Infra["infra/ (database, rabbitmq, redis, bullmq, mailer)"]
        Features --> Contracts
        Contracts --> Core
        Core --> Infra
    end
    subgraph Transcoder["app/video-transcoder (Standalone Worker)"]
        VP["core/video-process & core/job-watcher"]
        TCore["core/storage, core/messaging, core/internal-com"]
        VP --> TCore
    end
    Backend -- "RabbitMQ / Internal HTTP / Redis Streams" --- Transcoder
```
- **Thiết kế:** Backend ([`app/backend/`](app/backend/)) chia lớp theo Domain-Driven Design (`core/`, `features/`, `infra/`). Các module chỉ giao tiếp qua **DI contracts** công khai và sự kiện miền, không import nội bộ chéo. Dịch vụ xử lý media nặng ([`app/video-transcoder/`](app/video-transcoder/)) chạy tiến trình độc lập.
- **Tài liệu & Sơ đồ:** [Bounded Contexts](docs/domain/context.mmd) | [Domain Model](docs/domain/domain.mmd) | [Kiến trúc Storage](docs/modules/core/storage/architecture.md)
- **Mã nguồn & Test:** [`video-upload.service.ts`](app/backend/src/modules/features/video/application/services/video-upload.service.ts), [`video.controller.ts`](app/backend/src/modules/features/video/infra/controllers/video.controller.ts), [`video-upload.service.spec.ts`](app/backend/src/modules/features/video/application/services/video-upload.service.spec.ts)
- **Chạy test thành phần:**
```bash
cd app/backend && npx vitest run src/modules/features/video/application/services/video-upload.service.spec.ts
```

### 2. Giao tiếp Bất đồng bộ Producer–Consumer & Real-time SSE
```mermaid
flowchart LR
    API["Backend Producer"] -->|"video.upload"| RMQ["RabbitMQ (video.events)"]
    RMQ -->|"Consume"| Worker["Video Transcoder"]
    RMQ -.->|"NACK / Retry"| Retry["4-Tier TTL (2m → 5m → 10m → 30m)"]
    Retry -.->|"Requeue"| RMQ
    Retry -.->|"Vượt ngưỡng"| DLQ["DLQ (video.transcode.dlq)"]
    Worker -->|"completed / failed"| RS["Redis Streams"]
    RS -->|"XREADGROUP / XAUTOCLAIM"| Runner["RedisStreamRunner"]
    Runner -->|"Snapshot + 20s Heartbeat"| SSE["@Sse(':videoId/status/events')"]
    DLQ -->|"VideoTranscodeDlqConsumer"| SSE
```
- **Thiết kế:** API trả phản hồi ngay sau khi nhận upload; tác vụ FFmpeg đi qua **RabbitMQ** (4 tầng TTL retry `2m → 5m → 10m → 30m` và `video.transcode.dlq`). Kết quả từ worker quay về qua **Redis Streams** (`XREADGROUP`, `XAUTOCLAIM`, `XACK`) để đẩy trạng thái real-time tới client qua **SSE** (`@Sse(':videoId/status/events')` kèm snapshot ban đầu và heartbeat 20s).
- **Tài liệu & Sơ đồ:** [Kiến trúc Messaging](docs/modules/core/messaging/architecture.md) | [RabbitMQ Retry Topology](docs/modules/core/messaging/queue/rabbitmq-retry-topology.mmd) | [Redis Streams & SSE](docs/modules/core/messaging/event-stream/redis-stream-sse.mmd) | [Process Video](docs/modules/features/video/process-video.mmd)
- **Mã nguồn & Test:** [`video-status-stream.service.ts`](app/backend/src/modules/features/video/application/services/video-status-stream.service.ts), [`redis-stream-runner.ts`](app/backend/src/modules/core/messaging/infra/redis-stream/redis-stream-runner.ts), [`video-process-completed.consumer.ts`](app/backend/src/modules/features/video/infra/listeners/video-process-completed.consumer.ts), [`video-process-failed.consumer.ts`](app/backend/src/modules/features/video/infra/listeners/video-process-failed.consumer.ts), [`video-process.topology.ts`](app/video-transcoder/src/modules/core/video-process/infra/messaging/video-process.topology.ts)
- **Chạy test thành phần:**
```bash
cd app/backend && npx vitest run src/modules/features/video/infra/listeners/video-process-completed.consumer.spec.ts src/modules/features/video/infra/listeners/video-process-failed.consumer.spec.ts
cd app/video-transcoder && npx vitest run src/modules/core/video-process/infra/messaging/video-process.topology.spec.ts
```

### 3. Transactional Outbox
```mermaid
sequenceDiagram
    autonumber
    participant Svc as Application Service
    participant DB as PostgreSQL (TX)
    participant Relay as OutboxProcessorCron (SKIP LOCKED)
    participant Broker as RabbitMQ / Redis Streams

    Svc->>DB: BEGIN TX: Lưu nghiệp vụ + INSERT outbox_messages (PENDING)
    DB-->>Svc: COMMIT
    Relay->>DB: SELECT ... FOR UPDATE SKIP LOCKED
    Relay-)Broker: Publish sự kiện (at-least-once)
    Relay->>DB: UPDATE outbox_messages SET status = PROCESSED
```
- **Thiết kế:** Loại bỏ lỗi dual-write giữa database và broker bằng cách ghi bảng `outbox_messages` trong cùng transaction với dữ liệu nghiệp vụ, sau đó cron relay đọc theo batch (`SKIP LOCKED`) và publish bất đồng bộ.
- **Tài liệu & Sơ đồ:** [Outbox Relay](docs/modules/core/messaging/outbox/outbox-relay.mmd) | [Kiến trúc Messaging](docs/modules/core/messaging/architecture.md)
- **Mã nguồn & Test:** [`outbox-processor.service.ts`](app/backend/src/modules/core/messaging/application/services/outbox-processor.service.ts), [`outbox-processor.cron.ts`](app/backend/src/modules/core/messaging/infra/jobs/outbox-processor.cron.ts), [`outbox-processor.service.spec.ts`](app/backend/src/modules/core/messaging/application/services/outbox-processor.service.spec.ts)
- **Chạy test thành phần:**
```bash
cd app/backend && npx vitest run src/modules/core/messaging/application/services/outbox-processor.service.spec.ts
```

### 4. Lease-Fenced Inbox & Atomic Inbox-to-Outbox Commit
```mermaid
sequenceDiagram
    autonumber
    participant Consumer as VideoUploadConsumer
    participant Inbox as InboxService
    participant DB as PostgreSQL (inbox & outbox)

    Consumer->>Inbox: claimWithLease(eventId, ttl=120s)
    Inbox->>DB: Cấp attemptId (fencing token) + lockedUntil = now() + 120s
    DB-->>Consumer: Lease token (attemptId)
    Note over Consumer: Chạy FFmpeg (gia hạn lease định kỳ qua JobWatcher)
    Consumer->>Inbox: completeWithOutbox(inboxId, attemptId, outEvent)
    Inbox->>DB: TX: UPDATE inbox WHERE attemptId=:id AND lockedUntil > now() + INSERT outbox
    alt Zombie worker (hết lease hoặc sai attemptId)
        DB-->>Inbox: 0 rows affected -> Từ chối ghi đè
    else Lease hợp lệ
        DB-->>Consumer: Commit thành công cả Inbox & Outbox
    end
```
- **Thiết kế:** Mỗi lần consumer nhận job sẽ cấp `attemptId` (fencing token) và `lockedUntil` TTL (`120s` mặc định). Khi hoàn tất hoặc thất bại vĩnh viễn, `completeWithOutbox` / `failTerminalWithOutbox` cập nhật `inbox_messages` và ghi sự kiện kết quả vào `outbox_messages` trong cùng transaction, chỉ thành công nếu `attemptId` và `lockedUntil > now()` vẫn hợp lệ.
- **Tài liệu & Sơ đồ:** [Lease-Fenced Inbox](docs/modules/core/messaging/inbox/seq-digram/lease-fenced-inbox.mmd) | [Claim for Execution](docs/modules/core/messaging/inbox/seq-digram/claim-for-execution.mmd)
- **Mã nguồn & Test:** [`inbox.service.ts`](app/video-transcoder/src/modules/core/messaging/contracts/inbox/inbox.service.ts), [`video-upload.consumer.ts`](app/video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.ts), [`1763000000000-AddInboxLeaseColumns.ts`](app/video-transcoder/src/modules/core/database/migrations/1763000000000-AddInboxLeaseColumns.ts), [`inbox.service.spec.ts`](app/video-transcoder/src/modules/core/messaging/contracts/inbox/inbox.service.spec.ts), [`video-upload.consumer.spec.ts`](app/video-transcoder/src/modules/core/video-process/infra/consumers/video-upload.consumer.spec.ts)
- **Chạy test thành phần:**
```bash
cd app/video-transcoder && npx vitest run src/modules/core/messaging/contracts/inbox/inbox.service.spec.ts src/modules/core/video-process/infra/consumers/video-upload.consumer.spec.ts
```

### 5. Hierarchical `JobWatcher` & Cô lập lỗi (`isolateFailure`)
```mermaid
flowchart TD
    Root["RootJobWatcherSession (1 Master Timer)"] -->|"Pha 1"| Survey["SURVEY Budget (surveyBudgetMs)"]
    Survey -->|"enterExecutionStage()"| Exec["EXECUTION Budget (executionBudgetMs)"]
    Root -->|"hasProgressSinceLastCheck == true"| Renew["Gia hạn Lease (renewLease)"]
    Root -->|"Multiplexed"| Child1["Child Watcher: HLS (isolateFailure: false)"]
    Root -->|"Multiplexed"| Child2["Child Watcher: Storyboard / Preview (isolateFailure: true)"]
    Child1 -->|"Lỗi / Timeout"| Cascade["Hủy toàn bộ Root AbortSignal"]
    Child2 -->|"Lỗi / Timeout"| Bulkhead["Bulkhead: Chỉ hủy Child AbortSignal, job chính tiếp tục"]
```
- **Thiết kế:** Giám sát tiến trình FFmpeg theo ngân sách 2 pha (`SURVEY` -> `EXECUTION`), chỉ gia hạn lease khi có tiến độ thực tế (`hasProgressSinceLastCheck`). Nhiều `ChildJobWatcher` dùng chung một master timer: tác vụ phụ cấu hình `isolateFailure: true` bị cô lập lỗi (chỉ hủy `AbortSignal` của con), còn tác vụ chính (`isolateFailure: false`) sẽ hủy dây chuyền qua `AbortSignal`.
- **Tài liệu & Sơ đồ:** [Kiến trúc JobWatcher](docs/modules/core/job-watcher/architecture.md) | [Vòng đời JobWatcher](docs/modules/core/job-watcher/job-watcher-lifecycle.mmd)
- **Mã nguồn & Test:** [`job-watcher.contract.ts`](app/video-transcoder/src/modules/core/job-watcher/contracts/job-watcher.contract.ts), [`job-watcher-factory.service.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/job-watcher-factory.service.ts), [`root-job-watcher.session.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/root-job-watcher.session.ts), [`child-job-watcher.session.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/child-job-watcher.session.ts), [`job-watcher.service.spec.ts`](app/video-transcoder/src/modules/core/job-watcher/application/services/job-watcher.service.spec.ts)
- **Chạy test thành phần:**
```bash
cd app/video-transcoder && npx vitest run src/modules/core/job-watcher/application/services/job-watcher.service.spec.ts src/modules/core/job-watcher/job-watcher.module.spec.ts
```

### 6. Multi-Node Storage Pool & 2-Tier HLS Manifest Rewrite
```mermaid
flowchart LR
    Pool["StoragePoolManager"] -->|"HeadBucket Probe (10s)"| Nodes["StorageNodes (R2 / MinIO / S3)"]
    Pool -->|"selectNodeForSize (Quota-aware Round-Robin)"| Upload["Presigned PUT URL"]
    Client["Trình duyệt (HLS.js)"] -->|"WatchVideo"| Playback["VideoPlaybackService"]
    Playback -->|"readObjectText + HlsManifestRewriter"| Rewrite["Ký 2 tầng: master.m3u8 → variant .m3u8 → .ts"]
    Pool -->|"getPublicClientForNode (StorageNode.publicUrl)"| Rewrite
    Rewrite -->|"1 DB Query + Batch Signed URLs"| Client
```
- **Thiết kế:** `StoragePoolManager` quản lý cụm node S3-compatible (Cloudflare R2 / MinIO / AWS S3), thăm dò sức khỏe bằng `S3BucketProbeAdapter` (`HeadBucketCommand`, timeout 10s) và điều phối theo Round-Robin có kiểm tra quota (`selectNodeForSize`). Khi phát video, `VideoPlaybackService` dùng `publicClient` (`StorageNode.publicUrl`) và `HlsManifestRewriter` để viết lại playlist HLS 2 tầng (`master.m3u8` -> media `.m3u8` -> `.ts`) chỉ với 1 lần truy vấn DB.
- **Tài liệu & Sơ đồ:** [Kiến trúc Storage Pool](docs/modules/core/storage/architecture.md) | [Watch Video HLS Flow](docs/modules/features/video/watch-video-hls.mmd)
- **Mã nguồn & Test:** [`storage-pool-manager.ts`](app/backend/src/modules/core/storage/application/services/storage-pool-manager.ts), [`s3-bucket-probe.adapter.ts`](app/backend/src/modules/core/storage/infrastructure/adapters/s3-bucket-probe.adapter.ts), [`s3-storage.service.ts`](app/backend/src/modules/core/storage/infrastructure/s3-storage.service.ts), [`video-playback.service.ts`](app/backend/src/modules/features/video/application/services/video-playback.service.ts), [`hls-manifest-rewriter.ts`](app/backend/src/modules/features/video/domain/services/hls-manifest-rewriter.ts)
- **Chạy test thành phần:**
```bash
cd app/backend && npx vitest run src/modules/core/storage/application/services/storage-pool-manager.spec.ts src/modules/core/storage/infrastructure/s3-storage.service.spec.ts src/modules/features/video/application/services/video-playback.service.spec.ts src/modules/features/video/domain/services/hls-manifest-rewriter.spec.ts
```

### 7. Bounded 32-Worker Upload Pool & `.m3u8` Barrier
```mermaid
sequenceDiagram
    autonumber
    participant Transcoder as HttpCloudStorageService
    participant Internal as Backend (/api/v1/storage/*)
    participant Pool as 32-Worker Upload Pool
    participant S3 as Object Storage (S3/R2/MinIO)

    Transcoder->>Internal: POST batch-presign-upload (x-internal-service-key)
    Internal-->>Transcoder: Danh sách presigned PUT URLs
    Transcoder->>Pool: Đẩy .ts segments & assets (MAX_POOL_CONCURRENCY = 32)
    Pool->>S3: Upload song song (auto refresh URL khi gần hết hạn)
    Note over Pool,S3: .m3u8 Barrier: Chờ toàn bộ segment xong
    Pool->>S3: Upload tuần tự variant .m3u8 → master.m3u8 (cuối cùng)
    Transcoder->>Internal: POST batch-confirm (kiểm tra missingKeys & dọn subprefixes khi retry)
```
- **Thiết kế:** `HttpCloudStorageService` giao tiếp nội bộ qua `core/internal-com` (`InternalHttpClientService` + `InternalTokenGuard`) để xin presigned URL theo lô, tải hàng nghìn segment `.ts` qua bounded pool tối đa 32 worker (`MAX_POOL_CONCURRENCY = 32`), áp đặt `.m3u8` barrier (chỉ ghi `master.m3u8` sau cùng) và xác nhận `batch-confirm` / dọn `delete-subprefixes` khi retry.
- **Tài liệu & Sơ đồ:** [Batch Presign & Worker Pool](docs/modules/core/storage/batch-presign-worker-pool.mmd) | [Internal HTTP Auth](docs/modules/core/internal-com/internal-http-auth.mmd)
- **Mã nguồn & Test:** [`http-cloud-storage.service.ts`](app/video-transcoder/src/modules/core/storage/cloud-storage/services/http-cloud-storage.service.ts), [`http-cloud-storage.service.spec.ts`](app/video-transcoder/src/modules/core/storage/cloud-storage/services/http-cloud-storage.service.spec.ts), [`storage-internal.controller.ts`](app/backend/src/modules/core/storage/infrastructure/controllers/storage-internal.controller.ts)
- **Chạy test thành phần:**
```bash
cd app/video-transcoder && npx vitest run src/modules/core/storage/cloud-storage/services/http-cloud-storage.service.spec.ts
```

### 8. Xác thực OAuth2/JWT, Phân quyền RBAC & Monorepo CI
```mermaid
flowchart LR
    User["Client"] -->|"Google OAuth 2.0 / Credentials"| Auth["AuthController & AuthService"]
    Auth -->|"Cấp Access JWT + Refresh Token (DB Rotation)"| Guard["JwtGuard + RoleGuard (RBAC)"]
    Guard -->|"Cho phép theo Role"| Protected["Protected Routes (/videos, /admin/storage-nodes)"]
    Repo["GitHub Push / PR"] -->|"Path Filter"| CI["GitHub Actions (backend.yml / video-transcoder.yml / frontend.yml)"]
    CI -->|"oxlint / eslint + Vitest + build"| Docker["Docker Build / GHCR"]
```
- **Thiết kế:** Xác thực bằng Google OAuth 2.0 (`google-auth-library`) và JWT refresh-token rotation (`RefreshTokenService`), bảo vệ endpoint bằng `JwtGuard` + `RoleGuard` RBAC. CI trên GitHub Actions tách trigger theo đường dẫn cho từng package (`app/backend/**`, `app/video-transcoder/**`, `app/frontend/**`).
- **Tài liệu & Sơ đồ:** [OAuth2, JWT & RBAC Flow](docs/modules/features/auth/oauth2-jwt-rbac.mmd) | [Frontend Auth & Landing](docs/architecture/frontend-auth-and-landing.mmd)
- **Mã nguồn & Workflow:** [`auth.service.ts`](app/backend/src/modules/features/auth/application/services/auth.service.ts), [`refresh-token.service.ts`](app/backend/src/modules/features/auth/application/services/refresh-token.service.ts), [`jwt.guard.ts`](app/backend/src/modules/features/auth/infra/guards/jwt.guard.ts), [`role.guard.ts`](app/backend/src/modules/features/auth/infra/guards/role.guard.ts), [`.github/workflows/backend.yml`](.github/workflows/backend.yml), [`.github/workflows/video-transcoder.yml`](.github/workflows/video-transcoder.yml), [`.github/workflows/frontend.yml`](.github/workflows/frontend.yml)
- **Chạy test thành phần:**
```bash
cd app/backend && npx vitest run src/modules/features/auth/application/services/auth.service.spec.ts src/modules/features/auth/infra/guards/role.guard.spec.ts src/modules/features/auth/infra/controllers/auth.controller.spec.ts
```

### 9. Khái quát hóa Redis Streams bằng Decorators (`@RedisStreamConsume`, `@RedisStreamHandle`)
```mermaid
flowchart LR
    Consumer["Feature Consumer (@RedisStreamConsume)"] -->|"Method (@RedisStreamHandle('event'))"| Explorer["RedisStreamExplorer (OnModuleInit)"]
    Explorer -->|"DiscoveryService + MetadataScanner + Reflector"| Map["Build handlerMap<eventName, handler>"]
    Map -->|"Spawn & Lifecycle"| Runner["RedisStreamRunner (XREADGROUP / XAUTOCLAIM / XACK / :dlq)"]
```
- **Thiết kế:** Thay vì tự viết vòng lặp polling Redis ở từng module nghiệp vụ, `core/messaging` cung cấp class decorator `@RedisStreamConsume` (cấu hình `stream`, `group`, `batchSize`, `maxRetryAttempts`, `claimIntervalMs`, `minIdleTimeMs`) và method decorator `@RedisStreamHandle(eventName)`. Khi khởi động (`OnModuleInit`), `RedisStreamExplorer` dùng `DiscoveryService`, `MetadataScanner` và `Reflector` của NestJS để tự động quét metadata, ánh xạ `handlerMap` và quản lý vòng đời `RedisStreamRunner`.
- **Tài liệu & Sơ đồ:** [Redis Streams & SSE](docs/modules/core/messaging/event-stream/redis-stream-sse.mmd) | [Kiến trúc Messaging](docs/modules/core/messaging/architecture.md)
- **Mã nguồn & Test:** [`redis-stream-consume.decorator.ts`](app/backend/src/modules/core/messaging/infra/redis-stream/decorators/redis-stream-consume.decorator.ts), [`redis-stream-handle.decorator.ts`](app/backend/src/modules/core/messaging/infra/redis-stream/decorators/redis-stream-handle.decorator.ts), [`redis-stream-explorer.ts`](app/backend/src/modules/core/messaging/infra/redis-stream/redis-stream-explorer.ts), [`redis-stream-runner.ts`](app/backend/src/modules/core/messaging/infra/redis-stream/redis-stream-runner.ts), [`video-process-completed.consumer.ts`](app/backend/src/modules/features/video/infra/listeners/video-process-completed.consumer.ts)
- **Chạy test thành phần:**
```bash
cd app/backend && npx vitest run src/modules/features/video/infra/listeners/video-process-completed.consumer.spec.ts src/modules/features/video/infra/listeners/video-process-failed.consumer.spec.ts
```

### 10. Khai báo Topology tập trung (`TopologyRegistryService` & `RabbitMQTopologyBootstrap`)
```mermaid
flowchart LR
    Modules["Core & Feature Modules"] -->|"register(ModuleTopology)"| Registry["TopologyRegistryService (exchanges, queues, routes)"]
    Registry -->|"OnApplicationBootstrap"| Bootstrap["RabbitMQTopologyBootstrap (assertExchange / assertQueue / bindQueue)"]
    Registry -->|"resolve(eventName)"| Outbox["OutboxProcessorService (Định tuyến RabbitMQ / Redis Streams)"]
```
- **Thiết kế:** Các module tự khai báo `ModuleTopology` (gồm `exchanges`, `queues` kèm `queueBindings`, và `routes` ánh xạ `eventType` tới `transport` / `destination`) vào `TopologyRegistryService` thay vì hardcode cấu hình broker rải rác trong `core/messaging`. Khi ứng dụng bootstrap, `RabbitMQTopologyBootstrap` tự động assert toàn bộ exchange/queue/binding lên `AmqpConnection`, còn `OutboxProcessorService` dùng `resolve(eventName)` để định tuyến sự kiện đúng đích.
- **Tài liệu & Sơ đồ:** [Kiến trúc Messaging](docs/modules/core/messaging/architecture.md) | [RabbitMQ Retry Topology](docs/modules/core/messaging/queue/rabbitmq-retry-topology.mmd)
- **Mã nguồn & Test:** [`topology-registry.ts`](app/backend/src/modules/core/messaging/contracts/topology-registry/topology-registry.ts), [`topology-registry.service.ts`](app/backend/src/modules/core/messaging/contracts/topology-registry/topology-registry.service.ts), [`rabbitmq-topology-bootstrap.ts`](app/backend/src/modules/core/messaging/infra/messaging/rabbitmq-topology-bootstrap.ts), [`topology-registry.service.spec.ts`](app/backend/src/modules/core/messaging/contracts/topology-registry/topology-registry.service.spec.ts)
- **Chạy test thành phần:**
```bash
cd app/backend && npx vitest run src/modules/core/messaging/contracts/topology-registry/topology-registry.service.spec.ts src/modules/core/messaging/messaging.module.spec.ts
```

---

## Giao diện hệ thống

Ảnh chụp thực tế từ phiên chạy cục bộ (`http://localhost:3000`) minh họa đầy đủ 3 phân hệ: **Người xem (Viewer)**, **Nhà sáng tạo & Upload SSE (Creator)** và **Quản trị hạ tầng (Admin)**.

### 1. Khám phá, Phát HLS & Đăng ký kênh

| Trang chủ & Feed (`/`) | Trình phát Video HLS (`/watch/:id`) |
| :---: | :---: |
| ![Trang chủ MyCast](docs/screens/images/home-feed.png) | ![Trình phát HLS](docs/screens/images/watch-hls-player.png) |
| *Hiển thị danh sách đã xem gần đây, feed thịnh hành 7 ngày và thanh điều hướng nhanh.* | *Trình phát HLS adaptive (`Auto (1080p)`), điều chỉnh tốc độ, tương tác Like/Chia sẻ/Lưu/Báo cáo, bình luận và gợi ý video tiếp theo.* |

| Đăng ký kênh tại trang xem (`/watch/:id`) | Danh sách Kênh Đã Đăng Ký (`/subscriptions`) |
| :---: | :---: |
| ![Đăng ký kênh](docs/screens/images/channel-subscribe.png) | ![Kênh đã đăng ký](docs/screens/images/subscriptions-list.png) |
| *Nhấn **Đăng ký** để theo dõi kênh (`Đã đăng ký`, cập nhật ngay số lượng người đăng ký).* | *Quản lý toàn bộ kênh đã theo dõi tại `/subscriptions` và truy cập nhanh từ mục `KÊNH ĐĂNG KÝ` ở sidebar.* |

<details>
<summary>Xem thêm ảnh Tìm kiếm & Thư viện cá nhân (`/results`, `/library`)</summary>

| Tìm kiếm đa thực thể (`/results`) | Thư viện & Hồ sơ cá nhân (`/library`) |
| :---: | :---: |
| ![Tìm kiếm video](docs/screens/images/search-results.png) | ![Thư viện cá nhân](docs/screens/images/personal-library.png) |
| *Bộ lọc theo Video / Danh sách phát / Kênh và sắp xếp kết quả theo độ liên quan.* | *Thông tin tài khoản Google OAuth 2.0, role badge (`Admin`), lịch sử xem gần đây và quản lý danh sách phát.* |

</details>

### 2. Creator Studio, Upload Video Thực Tế & Tiến Trình SSE (`/upload`)

| Điền thông tin & Chọn tệp video (`/upload`) | Theo dõi Upload S3 & Chuyển mã Real-time (SSE) |
| :---: | :---: |
| ![Upload Form](docs/screens/images/upload-form.png) | ![Upload SSE Progress](docs/screens/images/upload-sse-progress.png) |
| *Chọn tệp nguồn (`MP4`, `MKV`, `MOV`, `AVI`, `WEBM`, `M4V`), xem trước video, nhập tiêu đề, mô tả và chế độ hiển thị trước khi xuất bản.* | *Pipeline 4 bước trực quan: **1. Khởi tạo phiên tải** → **2. Tải tệp lên S3** (`100%` qua Presigned PUT URL) → **3. Đưa vào hàng đợi** (`Outbox`/`RabbitMQ`) → **4. Chuyển mã (SSE)** (`UPLOADED` → `PROCESSING` → `PROCESSED`).* |

<details>
<summary>Xem thêm ảnh Màn hình chờ Studio, Trang kênh & Tùy chỉnh kênh (`/upload`, `/channel/:handle`)</summary>

| Studio tải lên mặc định (`/upload`) | Trang Kênh (`/channel/:handle`) |
| :---: | :---: |
| ![Studio Upload](docs/screens/images/upload-studio.png) | ![Trang kênh](docs/screens/images/channel-page.png) |
| *Vùng kéo-thả tệp nguồn tối đa 100 MB trước khi chọn video.* | *Hiển thị thông tin kênh, số người đăng ký, các tab trang chủ/video/danh sách phát và giới thiệu kênh.* |

![Tùy chỉnh kênh](docs/screens/images/channel-customization.png)
*Chỉnh sửa tên kênh, mô tả, avatar URL và các liên kết mạng xã hội (YouTube, X/Twitter, Facebook, Website).*

</details>

### 3. Quản trị Hệ thống & Cách Thêm Storage Node (`/admin`)

| Trung tâm Điều hành (`/admin`) | Quản lý Storage Nodes (`/admin/storage-nodes`) |
| :---: | :---: |
| ![Admin Dashboard](docs/screens/images/admin-dashboard.png) | ![Storage Nodes Management](docs/screens/images/admin-storage-nodes.png) |
| *Tổng quan trạng thái cụm (`Cluster: Operational`) và điều hướng tới các phân hệ quản trị (`Storage Nodes`, `Video Transcoder`, `Access & Roles`).* | *Theo dõi KPI dung lượng, tỷ lệ node khỏe mạnh, bucket/webhook và bật/tắt định tuyến động cho từng node **S3 / MinIO / Cloudflare R2**.* |

**Cách thêm Storage Node mới (`/admin/storage-nodes` → `+ Thêm Storage Node`):**

| Modal Thêm Storage Node Mới | Các trường cấu hình bắt buộc & kiểm tra |
| :---: | :--- |
| ![Thêm Storage Node](docs/screens/images/add-storage-node-modal.png) | 1. **Định danh & Hạn mức:** Nhập `Mã Node ID`, `Tên Mô Tả` và `Hạn mức Quota` (GB) để `StoragePoolManager` cân đối tải (`selectNodeForSize`).<br>2. **Kết nối S3-Compatible:** Điền `S3 Endpoint URL` (MinIO / AWS S3 / Cloudflare R2), `Tên Bucket`, `Region Mã Vùng`, `Access Key ID` và `Secret Access Key`.<br>3. **Tùy chọn & Kích hoạt:** Bật `Force Path Style` (với MinIO/self-hosted S3) và `Kích hoạt ngay khi tạo` — hệ thống sẽ chạy `S3BucketProbe` (`HeadBucketCommand`) trước khi đưa node vào pool. |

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
- **Tham chiếu:** [`redis-stream-runner.ts`](app/backend/src/modules/core/messaging/infra/redis-stream/redis-stream-runner.ts).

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
