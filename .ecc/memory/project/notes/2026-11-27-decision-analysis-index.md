---
id: 2026-11-27-decision-analysis-index
title: "Chỉ mục phân tích quyết định từ chín workflow plans"
kind: note
scope: project
trust: unreviewed
created_at: 2026-11-27T15:32:05Z
tags: [index, decisions, plans, followup]
---

# Chỉ mục phân tích quyết định từ chín workflow plans

## Context & Problem

Mở rộng vault theo yêu cầu phân tích decisions từ các plan; không thay bản ghi cũ, không sửa plan hoặc code. Đã đọc các phần mục tiêu/contracts/decisions liên quan của cả 9 plans trong workflow. Không xác minh test/runtime mới.

## Content / Decision / Findings

### Đọc phân tích

- [Messaging: M1–M6](../decisions/2026-11-27-messaging-decisions.md): identity, contracts, outbox-first, cron/claim, adapter evolution, inbox retry.
- [Media: V1–V8](../decisions/2026-11-27-media-decisions.md): direct upload, SSE, transport/schema, orchestration, prefetch/DLQ, internal storage, metadata/terminal policy, no-upscale conflict.
- [Chỉ mục vault ban đầu](2026-11-27-memory-index.md): nguồn, checkpoint, runbook.

### Kết luận ngắn

Hướng kiến trúc hội tụ: public contracts, outbox-first, DB identity theo delivery, adapter transport nội bộ, pipeline service cohesive. Quyết định thay thế rõ nhất: delegation về QueueModule/EventModule chưa triển khai đã được migration plan thay bằng direct RabbitMQ/Redis adapters.

| Ưu tiên phân tích, không phải bug severity đã audit | Cần quyết định/xác minh | Vì sao |
| --- | --- | --- |
| 1 | Inbox FAILED/PENDING retry và side-effect idempotency | Dedup insert hiện không chứng minh business effect đã hoàn tất |
| 2 | Raw body parser/auth boundary và scope T7 | HTTP API chưa thể hoàn chỉnh đúng yêu cầu chỉ trong scope hiện có |
| 3 | Q8/Q9 consent trực tiếp | Plan ghi approved nhưng matrix correction phủ định nguồn approval |
| 4 | No-upscale vs fallback 360p | Requirement và plan/code không cùng chính sách |
| 5 | Latency target cho relay một phút và topology completeness | Không route có thể không ghi event; SSE không bù relay delay |
| 6 | Terminal first-writer-wins khi có retry | Lỗi đến trước có thể chặn kết quả thành công đến sau |

### Những bảo đảm không được suy diễn

- Transactional outbox không phải exactly-once end-to-end.
- Unique inbox không đồng nghĩa retry đã an toàn.
- Upload master cuối không phải atomic publish một bộ object.
- SSE sau DB update không phải durable cross-instance notification.
- Prefetch 1 không phải timeout protection hoặc global concurrency 1.
- File nằm archive hoặc đoạn plan ghi approved không tự cấp quyền triển khai.

### Phạm vi và correction cho memory trước

- Wire event name hiện tại là **`video.upload`**, dù class tên `VideoUploadedEvent`. Mọi chỗ memory cũ dùng `video.uploaded` để nói wire name cần đọc theo correction này; không sửa lịch sử.
- Plan migration có câu xác nhận trực tiếp hướng adapter cũ chưa triển khai và bị thay thế (`plan.md:30`), mạnh hơn nhận định chỉ dựa vào wiring.
- Các trade-off, latency estimates và recommendations trong decision records là phân tích mới; không phải ADR accepted hoặc benchmark đã đo.
- Một agent được khởi chạy nhầm worktree và dừng trước khi lấy kết quả; kết luận ở đây dựa trên đọc trực tiếp nguồn, không dùng kết quả agent.

## References & Links

- Plans archive: `2026-11-26-messaging-outbox-inbox-entities`, `2026-11-26-messaging-outbox-pk-and-destination-typo`, `2026-11-26-messaging-ports-adapters-wiring`, `2026-11-26-messaging-ports-adapters-contracts-wiring`, `2026-11-27-migrate-modules-to-messaging`, `2026-11-27-upload-video`.
- Plans active: `2026-11-26-messaging-adapters-queue-event`, `2026-11-26-outbox-cronjob`, `2026-11-27-video-transcoder-process`.
- Relates to: 2026-11-27-memory-index, 2026-11-27-messaging-decisions, 2026-11-27-media-decisions
- Refines: 2026-11-27-source-map, 2026-11-27-documentation-drift
