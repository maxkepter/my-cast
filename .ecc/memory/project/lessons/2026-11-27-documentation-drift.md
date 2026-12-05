---
id: 2026-11-27-documentation-drift
title: "Không đồng nhất docs, workflow và code thành một sự thật"
kind: lesson
scope: project
trust: unreviewed
created_at: 2026-11-27T15:24:05Z
tags: [documentation-drift, evidence, messaging, video-status]
---

# Không đồng nhất docs, workflow và code thành một sự thật

## Context & Problem

Kiểm tra nguồn phục vụ memory phát hiện tài liệu cũ, kế hoạch chưa làm và code mới cùng tồn tại. Sao chép nguyên trạng thành memory sẽ khiến phiên sau dùng sai status, transport hoặc chấp thuận. Không tự sửa các bất nhất ngoài yêu cầu xây memory.

## Content / Decision / Findings

| Điểm lệch | Bằng chứng đối chiếu | Cách dùng an toàn |
| --- | --- | --- |
| Video `READY` trong nghiệp vụ, `PROCESSED` trong code | `business-rules-catalog.md:29,42-43` so với `video-status.enum.ts:1-6`; completion handler ghi PROCESSED | Khi sửa code dùng enum/schema hiện tại; muốn đổi nghiệp vụ/API phải chốt mapping với người dùng |
| Storage doc mô tả EventEmitter2/@OnEvent | `docs/modules/storage/architecture.md:13,45` so với `storage.listener.ts:21-56`: RabbitSubscribe + INBOX_SERVICE | Dùng listener/topology hiện tại để xác định transport; doc kiến trúc không chứng minh runtime |
| Active plan muốn adapters delegate QueueModule/EventModule | `2026-11-26-messaging-adapters-queue-event/plan.md:3-14`; `messaging.module.ts:40-45` hiện import RabbitmqModule/RedisModule trực tiếp; migration archive mới hơn | Không tự khôi phục tầng queue/event cũ chỉ vì plan còn nằm active |
| Migration archive có Resume Notes pending dù header done | `2026-11-27-migrate-modules-to-messaging/task-matrix.md:3,13,15-21` | Coi Resume Notes là snapshot lịch sử; xác minh lại audit/code nếu cần |
| Approval Q8/Q9 mâu thuẫn | Pipeline matrix có correction tại `:4` nhưng Approved Defaults/plan vẫn ghi approved | Không suy ra quyền triển khai; cần người dùng duyệt trực tiếp |
| 100 MB user video khác 1 GB internal upload đề xuất | `video-upload.policy.ts:10`; pipeline matrix `:6` và plan T7 | Hai trust boundary khác nhau; 1 GB đang trong thiết kế bị blocked, không phải giới hạn user upload đang chạy |

### Bài học kiểm chứng

- Tách kết luận theo loại nguồn: quy tắc hiện hành, yêu cầu nghiệp vụ, code quan sát, báo cáo kiểm thử lịch sử, kế hoạch chưa duyệt.
- `done` từng task không bảo đảm Phase 2 PASS; ví dụ outbox workflow vẫn BLOCKED do MinIO.
- `build` thành công không thay thế kiểm tra NestJS DI/runtime và real broker E2E. Số lượng test từ audit cũ không áp dụng tự động cho dirty workspace.
- Memory phải gắn ngày, path và giới hạn xác minh; khi thay đổi tạo bản superseding thay vì xóa dấu vết cũ.

## References & Links

- `docs/requirement/specs/business-rules-catalog.md`.
- `backend/src/modules/features/video/domain/enums/video-status.enum.ts`.
- `backend/src/modules/core/storage/infrastructure/listeners/storage.listener.ts`.
- `backend/src/modules/core/messaging/messaging.module.ts`.
- Relates to: 2026-11-27-workflow-checkpoint, 2026-11-27-source-map, 2026-11-27-resume-and-verify
