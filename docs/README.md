# Danh mục Tài liệu Kỹ thuật — MyCast

Tài liệu kiến trúc, sơ đồ tuần tự (`.mmd`), đặc tả domain/UI và quyết định thiết kế (ADR) cho hệ thống **MyCast**.

---

## 1. Kiến trúc Core & Hạ tầng phân tán (`docs/modules/core/`)

### Lưu trữ phân tán (Multi-Node Object Storage & Worker Pool)
| Tài liệu | Mô tả |
| --- | --- |
| [Kiến trúc Storage Pool & Batch Presign](modules/core/storage/architecture.md) | Thiết kế `StoragePoolManager` (Cloudflare R2 / MinIO / S3), `HeadBucket` probe, quota-aware Round-Robin, `publicClient` và bounded upload pool. |
| [Sơ đồ Batch Presign & 32-Worker Pool](modules/core/storage/batch-presign-worker-pool.mmd) | Luồng batch presign URLs, tải artifact HLS bằng worker pool giới hạn 32 luồng và `.m3u8` barrier. |

### Nhắn tin tin cậy (Outbox, Lease-Fenced Inbox, RabbitMQ & Redis Streams)
| Tài liệu | Mô tả |
| --- | --- |
| [Kiến trúc Messaging & Delivery Guarantees](modules/core/messaging/architecture.md) | Tổng quan Transactional Outbox, Lease-Fenced Inbox, RabbitMQ 4-tier TTL retry và Redis Streams -> SSE. |
| [Sơ đồ Claim for Execution](modules/core/messaging/inbox/seq-digram/claim-for-execution.mmd) | Cơ chế chống trùng lặp (deduplication) và nhận quyền thực thi trong `inbox_messages`. |
| [Sơ đồ Lease-Fenced Inbox](modules/core/messaging/inbox/seq-digram/lease-fenced-inbox.mmd) | Fencing token `attemptId`, `lockedUntil` TTL và atomic `Inbox-to-Outbox` commit. |
| [Sơ đồ Outbox Relay](modules/core/messaging/outbox/outbox-relay.mmd) | Tiến trình cron relay đọc `outbox_messages` và phát sự kiện tới broker. |
| [Sơ đồ RabbitMQ Retry Topology](modules/core/messaging/queue/rabbitmq-retry-topology.mmd) | Exchange/queue durable, 4 tầng retry TTL (`2m → 5m → 10m → 30m`) và Dead-Letter Queue (`video.transcode.dlq`). |
| [Sơ đồ Redis Streams & SSE](modules/core/messaging/event-stream/redis-stream-sse.mmd) | Consumer group (`XREADGROUP`, `XAUTOCLAIM`, `XACK`) đẩy trạng thái xử lý video theo thời gian thực qua SSE. |

### Giám sát tiến trình & Giao tiếp nội bộ
| Tài liệu | Mô tả |
| --- | --- |
| [Kiến trúc JobWatcher & Child Isolation](modules/core/job-watcher/architecture.md) | Ngân sách thực thi 2 pha (Survey & Execution), gia hạn lease theo tiến độ, `isolateFailure` và `AbortSignal`. |
| [Sơ đồ Vòng đời JobWatcher](modules/core/job-watcher/job-watcher-lifecycle.mmd) | Vòng đời root session, multiplexed child watchers trên một master timer và cơ chế hủy dây chuyền. |
| [Sơ đồ Internal HTTP Auth](modules/core/internal-com/internal-http-auth.mmd) | Xác thực service-to-service giữa `video-transcoder` và `backend` qua `InternalTokenGuard` / `InternalHttpClientService`. |

---

## 2. Kiến trúc Nghiệp vụ & Luồng tính năng (`docs/modules/features/`)

| Tài liệu | Mô tả |
| --- | --- |
| [Upload Video Flow](modules/features/video/upload-video.mmd) | Khởi tạo upload, presigned PUT URL, webhook S3/MinIO và ghi nhận sự kiện `VideoUploadedEvent` vào Outbox. |
| [Process Video Flow](modules/features/video/process-video.mmd) | Pipeline xử lý media trong `video-transcoder`: tải nguồn, FFprobe/FFmpeg HLS, `JobWatcher` và upload artifact. |
| [Video Process Completed Flow](modules/features/video/video-process-completed.mmd) | Xử lý sự kiện hoàn tất từ Redis Streams, cập nhật metadata/renditions và phát SSE về client. |
| [Video Process Failed Flow](modules/features/video/video-process-failed.mmd) | Phân loại lỗi tạm thời/vĩnh viễn, retry TTL, chuyển DLQ và thông báo trạng thái thất bại qua SSE. |
| [Watch Video HLS Flow](modules/features/video/watch-video-hls.mmd) | Kiểm tra quyền xem, view cooldown (Redis), ký URL 2 tầng qua `publicClient` & `HlsManifestRewriter` để phát trên `HLS.js`. |
| [OAuth2, JWT & RBAC Flow](modules/features/auth/oauth2-jwt-rbac.mmd) | Đăng nhập Google OAuth 2.0, cấp/xoay vòng JWT refresh token và kiểm soát quyền bằng `RoleGuard`. |
| [Channel & Interaction Flow](modules/features/interaction/channel-and-interaction.mmd) | Quản lý kênh, bình luận, lượt thích, chặn người dùng và báo cáo nội dung. |

---

## 3. Domain Model, Frontend & Đặc tả Yêu cầu

| Tài liệu | Mô tả |
| --- | --- |
| [Bounded Context Map](domain/context.mmd) | Bản đồ các bounded context và ranh giới giao tiếp giữa `core/`, `features/` và `video-transcoder`. |
| [Domain Model](domain/domain.mmd) | Mô hình thực thể, value objects và quan hệ nghiệp vụ cốt lõi. |
| [Frontend Auth & Landing Architecture](architecture/frontend-auth-and-landing.mmd) | Luồng xác thực Google OAuth, quản lý phiên và cấu trúc trang chủ Next.js. |
| [Design System Contract (`DESIGN.md`)](../DESIGN.md) | Quy chuẩn màu sắc (`#9bf73c`, `#2d2d2d`, `#1c1c1c`), typography và token UI. |
| [Design System Chi tiết](DESIGN_SYSTEM.md) | Hướng dẫn chi tiết áp dụng design system cho các màn hình. |
| [Sơ đồ Luồng màn hình (Tổng quan)](screens/screen-flow.mmd) | Điều hướng tổng thể giữa các màn hình người xem, nhà sáng tạo và quản trị. |
| [Sơ đồ Luồng màn hình (UI Spec)](requirement/ui/screen-flow.mmd) | Sơ đồ luồng màn hình gắn với đặc tả giao diện. |
| [Đặc tả Giao diện (UI Specifications)](requirement/ui/ui-specifications.md) | Chi tiết thành phần giao diện và trạng thái tương tác. |
| [Danh mục Quy tắc Nghiệp vụ](requirement/specs/business-rules-catalog.md) | Tổng hợp business rules của hệ thống. |
| [Đặc tả Use Case](requirement/specs/use-case-specifications.md) | Đặc tả chi tiết các use case chính. |
| [Danh mục Use Case](requirement/usecase/use-case-catalog.md) | Danh sách phân nhóm use case toàn hệ thống. |

---

## 4. Quyết định Kiến trúc & Nhật ký Workflow (`docs/workflow/`)

| Tài liệu | Mô tả |
| --- | --- |
| [ADR: Storage Batch Presign Architecture](workflow/active/2026-12-03-storage-batch-presign-architecture/architecture-decisions.md) | Quyết định kiến trúc cho batch presign/confirm, bounded worker pool và phục hồi upload HLS. |
| [Plan: JobWatcher Module](workflow/archive/2026-12-08-job-watcher-module/plan.md) | Kế hoạch thiết kế và kiểm thử module `JobWatcher` cho `video-transcoder`. |
| [Plan: Internal HTTP Auth](workflow/archive/2026-12-09-internal-com-axios/plan.md) | Kế hoạch chuẩn hóa giao tiếp nội bộ qua `InternalHttpClientService` và `InternalTokenGuard`. |
| [Plan: Watch Video HLS Phase 2](workflow/archive/2026-12-09-watch-video-hls-phase2/plan.md) | Kế hoạch triển khai 2-tier HLS manifest rewrite và playback policy. |

---

## 5. Tài liệu từng Service

- [README gốc của dự án](../README.md)
- [Backend (`app/backend/README.md`)](../app/backend/README.md)
- [Video Transcoder (`app/video-transcoder/README.md`)](../app/video-transcoder/README.md)
- [Frontend (`app/frontend/README.md`)](../app/frontend/README.md)
