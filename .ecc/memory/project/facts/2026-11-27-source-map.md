---
id: 2026-11-27-source-map
title: "Bản đồ nguồn để tra cứu MyCast"
kind: fact
scope: project
trust: unreviewed
created_at: 2026-11-27T15:24:05Z
tags: [architecture, contracts, docs, navigation]
---

# Bản đồ nguồn để tra cứu MyCast

## Context & Problem

README root chỉ có tên dự án; không đủ để onboarding. Lưu vị trí nguồn và ranh giới tin cậy thay vì chép lại toàn bộ code hoặc CLAUDE.md. Đây là snapshot điều hướng, cần xác minh lại trước khi dùng.

## Content / Decision / Findings

### Nguồn theo câu hỏi

| Chủ đề | Nguồn ưu tiên | Giới hạn |
| --- | --- | --- |
| Quy tắc thực thi, kiến trúc, vai trò | `CLAUDE.md`, `.claude/rules/`, `.claude/skills/development/SKILL.md`, `.claude/agents/` | Quy tắc hiện hành; memory không ghi đè |
| Tiến độ, phạm vi được giao, bằng chứng | `docs/workflow/active/<date-slug>/{plan,task-matrix,audit}.md`; lịch sử trong `archive/` | Plan không đồng nghĩa code; audit cũ không chứng minh workspace hiện tại |
| Quan hệ giữa symbols/modules | `graphify-out/graph.json`; `graphify query "<question>"` | Graph là bản đồ, xác minh nguồn trực tiếp khi code chưa commit đã đổi |
| Nghiệp vụ | `docs/requirement/usecase/use-case-catalog.md`, `docs/requirement/specs/{use-case-specifications,business-rules-catalog}.md` | Có lệch trạng thái/transport với code; xem lesson liên quan |
| Storage | `docs/modules/storage/architecture.md`, `backend/src/modules/core/storage/index.ts`, `contracts/storage.contract.ts`, `storage.module.ts` | Doc có mô tả transport cũ |
| UI | `DESIGN.md`, `frontend/CLAUDE.md`, `docs/requirement/ui/ui-specifications.md` | Đọc hợp đồng gốc khi sửa UI; không dùng bản sao token trong memory |
| Lệnh chạy/kiểm tra | `backend/package.json`, `video-transcoder/package.json`, `frontend/package.json` | Chỉ dùng script tồn tại; frontend không có script `test`, transcoder không có script `lint` tại snapshot này |

### Ranh giới pipeline đã đọc trong code

- `backend/` giữ Video, Storage và API; `frontend/` có upload service/page; `video-transcoder/` xử lý media độc lập.
- `backend/src/modules/features/video/application/services/video-upload.service.ts:77`: tạo Video `UPLOADING`, xin presigned upload, hoàn tất bằng kiểm tra storage rồi lưu trạng thái và enqueue `VideoUploadedEvent` trong transaction.
- `backend/src/modules/features/video/infra/messaging/video-messaging.topology.ts:27`: `video.uploaded` qua exchange `video.events`, queue `video.transcode.queue`.
- `video-transcoder/src/modules/core/video-process/application/services/video-process.service.ts:108`: download, probe, HLS, thumbnail khi thiếu, storyboard, preview, upload master playlist cuối cùng, ghi completed vào outbox; thất bại ghi failed, rethrow, cleanup temp.
- `video-transcoder/src/modules/core/video-process/infra/messaging/video-process.topology.ts:50`: completed/failed định tuyến Redis Stream theo event name.
- Backend completion consumer và handler đã có file trong workspace nhưng thuộc công việc đang blocked, chưa có independent audit theo matrix. Không mô tả end-to-end là hoàn tất.
- `backend/src/modules/core/messaging/messaging.module.ts:38`: MessagingModule hiện nối trực tiếp RabbitmqModule/RedisModule; public tokens gồm topology/outbox/inbox/queue/event-stream. `forFeature()` đăng ký topology vào host module riêng, không tái tạo root providers.

## References & Links

- `README.md:1`, `backend/package.json:8`, `video-transcoder/package.json:8`, `frontend/package.json:5`.
- `.claude/skills/development/SKILL.md:7-12`.
- Relates to: 2026-11-27-memory-index, 2026-11-27-workflow-checkpoint, 2026-11-27-documentation-drift
