---
id: 2026-11-27-workflow-checkpoint
title: "Checkpoint workflow và pipeline đang blocked"
kind: handoff
scope: project
trust: unreviewed
created_at: 2026-11-27T15:24:05Z
tags: [workflow, blocked, transcoder, messaging, approvals]
---

# Checkpoint workflow và pipeline đang blocked

## Context & Problem

Snapshot từ tài liệu và code ngày 2026-11-27, branch `dev`. Workspace có sẵn nhiều thay đổi backend/video-transcoder chưa commit. Phiên tạo memory không chạy test/build, không xác minh lại kết quả của executor/auditor trước đó. Yêu cầu xây memory không phải chấp thuận tiếp tục triển khai.

## Content / Decision / Findings

### Active workflows

| Workflow | Trạng thái theo nguồn | Bước tiếp theo cần xem xét, không tự thực thi |
| --- | --- | --- |
| `2026-11-27-video-transcoder-process` | Matrix `blocked`; T1–T6 `done` theo audit lịch sử; T7–T9 `blocked` | Chấp thuận trực tiếp và planner sửa scope trước khi runner tiếp tục |
| `2026-11-26-outbox-cronjob` | Matrix `blocked` dù T1/T2 `done`; audit Phase 2 `BLOCKED` | Kiểm tra lại môi trường MinIO và full suite; không tự archive |
| `2026-11-26-messaging-adapters-queue-event` | Thấy plan, không thấy matrix/audit trong danh sách active | Đối chiếu migration mới hơn; chưa có bằng chứng triển khai hướng delegation cũ |

### Pipeline transcoder: ba blocker khác nhau

1. **Approval:** `task-matrix.md:4-6` sửa lại Q8/Q9: coordinator từng chuyển tiếp approval, không phải người dùng duyệt trực tiếp. Dòng `Approved Defaults` và plan vẫn có wording cũ. Không dùng các dòng đó để suy ra consent.
2. **T7 storage API:** `task-matrix.md:16` báo chưa sửa file. Nest body parser chạy trước guard/controller; raw upload `application/json` cần đổi `backend/src/main.ts` ngoài scope. Quan sát hiện tại: `NestFactory.create(AppModule)` còn mặc định; không tìm thấy file `internal-storage*` trong backend/src. Client transcoder có code không có nghĩa backend API đã tồn tại.
3. **T8 client:** `task-matrix.md:17` báo executor có 3 tests và build pass, nhưng `npx tsc --noEmit` exit 2 vì root test types/missing supertest; independent audit còn thiếu. Không ghi T8 `done` dựa trên executor report.
4. **T9 completion:** `task-matrix.md:18` báo 102 tests/build/lint pass từ executor, chưa independent audit. Inbox FAILED/PENDING redelivery là blocker ngoài scope messaging. Quan sát `InboxService.executeOnce`: `tryInsert=false` trả false ngay, không xem trạng thái bản ghi; completion consumer coi false là duplicate. Chưa kiểm chứng live Redis ACK trong phiên này.

### Bằng chứng code, không phải runtime PASS

- Pipeline service đã có `process()` và asset generation/upload; completed/failed qua outbox.
- Backend completion handler kiểm tra author/videoKey, chỉ update từ UPLOADED/PROCESSING, không ghi đè terminal; dùng conditional update và emit SSE sau khi update có ảnh hưởng. Đây là code chưa commit đang thuộc T9.
- Queue arguments backend và transcoder hiện cùng DLX `video.transcode.dlx`/routing key `video.transcode.dlq`. Chưa xác minh queue đã tồn tại trên broker có arguments tương ứng. Không xóa/purge/recreate queue để vượt mismatch.

### Lịch sử liên quan

- Archive `2026-11-27-upload-video/task-matrix.md:3`: `done`; T1–T4 có bằng chứng Phase 1. Không coi là audit mới cho những handler hiện đã thay đổi.
- Archive `2026-11-27-migrate-modules-to-messaging/task-matrix.md:3`: `done`, Phase 2 + E2E PASS theo header; T8 có 7/7 E2E. Phần `Resume Notes` cuối file vẫn nói pending — snapshot cũ, không phải tiến độ mới nhất.
- Outbox audit: 14 messaging suites/82 tests, lint/build pass lịch sử; full suite exit 1 vì MinIO `127.0.0.1:9000` không chạy. Không gộp thành full-system PASS.

## References & Links

- `docs/workflow/active/2026-11-27-video-transcoder-process/task-matrix.md:3-18`.
- `docs/workflow/active/2026-11-27-video-transcoder-process/plan.md:556-580` (wording approval cũ).
- `docs/workflow/active/2026-11-26-outbox-cronjob/{task-matrix,audit}.md`; audit `:3`, `:41-52`.
- `backend/src/main.ts:6`; `backend/src/modules/core/messaging/contracts/inbox/inbox.service.ts:41-70`.
- `backend/src/modules/features/video/infra/listeners/video-process-completed.consumer.ts:62-77`.
- `backend/src/modules/features/video/application/handlers/video-process-completed.handler.ts:19-83`.
- Relates to: 2026-11-27-source-map, 2026-11-27-documentation-drift, 2026-11-27-resume-and-verify
