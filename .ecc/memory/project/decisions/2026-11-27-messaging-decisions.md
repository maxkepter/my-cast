---
id: 2026-11-27-messaging-decisions
title: "Phân tích quyết định messaging và quá trình thay thế thiết kế"
kind: decision
scope: project
trust: unreviewed
created_at: 2026-11-27T15:32:05Z
tags: [decisions, messaging, outbox, inbox, tradeoffs]
---

# Phân tích quyết định messaging và quá trình thay thế thiết kế

## Context & Problem

Phân tích chuỗi plan ngày 2026-11-26 và migration 2026-11-27; đối chiếu code liên quan. Đây là decision record tổng hợp, không phải quyết định mới được người dùng thông qua. Các mục **Phân tích** là nhận định từ cơ chế thiết kế, không phải lý do nguyên văn hoặc phương án đã được tác giả plan cân nhắc. Không chạy lại test/runtime.

## Content / Decision / Findings

### M1 — Tách identity của event khỏi identity của delivery

- **Vấn đề:** Plan entities đầu tiên dùng `eventId` làm PK; một event không thể có nhiều outbox rows cho nhiều target.
- **Lựa chọn trong plan tiếp theo:** PK surrogate `id`; unique `(eventId, transport, destination)`. Inbox unique `(eventId, consumer)`.
- **Lý do rõ trong nguồn:** Cho phép fan-out, chặn trùng target, mỗi consumer có quyền xử lý event độc lập.
- **Phân tích:** Đúng ranh giới identity. Trạng thái delivery phải cập nhật theo `id`, không theo eventId chung; nếu không sẽ cập nhật nhầm một target. Unique constraint không bảo đảm duplicate publish trả thành công, chỉ bảo đảm DB không có hai hàng trùng tuple.
- **Đánh đổi:** Thêm ID/index, cần migration khi DB đã có dữ liệu. Plan PK chủ động loại migration khỏi scope; metadata/unit tests không đủ để chứng minh deploy an toàn.
- **Trạng thái:** Thiết kế cũ bị thay thế rõ; code OutboxEntity hiện có surrogate ID/index tương ứng.
- **Nguồn:** `docs/workflow/archive/2026-11-26-messaging-outbox-inbox-entities/plan.md:40-66`; `docs/workflow/archive/2026-11-26-messaging-outbox-pk-and-destination-typo/plan.md:3-16,80-108`; `backend/src/modules/core/messaging/domain/entities/outbox.entity.ts:12-23`.

### M2 — Public contract facade; ports/repositories giữ nội bộ

- **Lựa chọn:** Plan contracts-wiring thay plan ports-wiring: downstream dùng TOPOLOGY_REGISTRY, OUTBOX_SERVICE, INBOX_SERVICE, QUEUE_SERVICE, EVENT_STREAM_SERVICE; không inject repository/transport port từ ngoài.
- **Lý do trong nguồn:** Đóng gói TypeORM/AMQP/Redis, thực thi module boundary và mock qua contract.
- **Phân tích:** Hợp lý cho shared messaging. Facade có giá trị khi giữ semantics ổn định, không phải chỉ đổi tên token. Code hiện còn export RabbitmqModule để discovery/consumer dùng được; vì thế không diễn đạt hiện trạng là tuyệt đối chỉ export đúng 5 tokens.
- **Giảm tầng có chủ đích:** Outbox cron plan bỏ InboxPort trùng Repository và bỏ OutboxProcessorPort/Adapter, inject concrete service nội bộ. Không cần interface cho mỗi lớp nếu không có boundary thay thế.
- **Nguồn:** `docs/workflow/archive/2026-11-26-messaging-ports-adapters-wiring/plan.md:49-77`; `docs/workflow/archive/2026-11-26-messaging-ports-adapters-contracts-wiring/plan.md:3-8,37,88-106`; `docs/workflow/active/2026-11-26-outbox-cronjob/plan.md:4-16`; `backend/src/modules/core/messaging/messaging.module.ts:67-74`.

### M3 — Outbox-first thay publish trực tiếp, transactional khi dùng cùng tx

- **Lựa chọn:** Public QueueService/EventStreamService chỉ persist; relay riêng gửi broker. API nhận `tx` để cùng transaction với business state.
- **Lợi ích:** Business write + event record cùng commit/rollback khi caller truyền đúng EntityManager. Broker gián đoạn không làm mất event đã commit.
- **Đánh đổi/phạm vi bảo đảm:** Publish resolved nghĩa là đã ghi outbox, không nghĩa consumer đã nhận. Broker publish thành công rồi process chết trước markProcessed vẫn có thể giao lại: không phải exactly-once end-to-end. Call không dùng cùng tx vẫn có khoảng trống consistency.
- **Cảnh báo quan sát code:** Không có route thì public QueueService trả `[]`, không ghi event. Fallback direct-adapter trong plan cũ không cứu được vì relay không có row để xử lý. Topology registration là điều kiện correctness, không phải cấu hình phụ.
- **Khuyến nghị, chưa triển khai:** Giữ outbox-first; bổ sung kiểm tra route coverage/fail-fast cho event bắt buộc khi có scope được duyệt. Kiểm tra crash/retry trước khi dùng từ "reliable" như bảo đảm tuyệt đối.
- **Nguồn:** `docs/workflow/active/2026-11-26-outbox-cronjob/plan.md:6-13,44-82`; `docs/workflow/archive/2026-11-27-migrate-modules-to-messaging/plan.md:27-30`; `backend/src/modules/core/messaging/contracts/queue/queue.service.ts:43-63`.

### M4 — Cron 1 phút, claim SKIP LOCKED và cập nhật từng delivery

- **Lựa chọn:** Concrete OutboxProcessorService; cron mỗi phút; batch 100, retry cap 5; PROCESSING; transaction claim SKIP LOCKED; release stuck sau 5 phút; per-row transitions.
- **Lợi ích:** Ít thành phần vận hành; claim DB giúp nhiều instance không lấy cùng hàng trong lúc claim; in-process guard ngăn reentry trong một instance.
- **Đánh đổi suy ra:** Nếu chỉ có cron, ít backlog, một relay hop chờ khoảng 0–60 giây, trung bình khoảng 30 giây với arrivals phân bố đều. Pipeline có outbox backend và outbox transcoder nên tổng riêng thời gian chờ có thể gần 120 giây, chưa kể transcode/queue/backlog. SSE không xóa độ trễ này.
- **Giới hạn:** Release stuck là phục hồi lease đơn giản, không phải exactly-once hoặc fencing. Worker cũ còn chạy khi row bị release vẫn có thể gửi trùng. Các hàng hết retry cap cần quy trình quan sát/phục hồi; không suy ra đã có admin DLQ UI.
- **Khuyến nghị:** Chưa thêm CDC hoặc broker khác. Đầu tiên chốt latency target và đo oldest-pending age/throughput; đổi relay khi số đo chứng minh cần.
- **Nguồn:** `docs/workflow/active/2026-11-26-outbox-cronjob/plan.md:75-82,97-129`; `backend/src/modules/core/messaging/application/services/outbox-processor.service.ts:37-95`; `backend/src/modules/core/messaging/infra/repositories/typeorm-outbox.repository.ts:124-170`.

### M5 — Adapter trực tiếp thắng đề xuất delegate về QueueModule/EventModule

- **Phương án cũ có thật:** Active adapters-queue-event plan định reuse QueueModule/EventModule, thêm exchange/delayTime/streamKey tương thích ngược.
- **Quyết định mới có thật:** Migration plan ghi rõ phương án cũ chưa triển khai; giữ AmqpConnection/Redis trực tiếp, gỡ QueueModule/EventModule khỏi CoreModule. Thư mục cũ giữ deprecated để rollback, không bị xóa vật lý.
- **Phân tích:** Giảm hai tầng chuyển tiếp và hai bề mặt API; cùng một chủ sở hữu quản lý outbox, topology, consumer discovery. Đánh đổi là MessagingModule chịu cả transport integration và reliability policy; cần giữ separation nội bộ thay vì mở rộng public APIs tùy tiện.
- **Trạng thái:** Hướng delegation cũ bị thay thế theo migration plan; không chỉ là giả thuyết vì file vẫn nằm active. Code MessagingModule hiện phù hợp hướng direct adapters.
- **Nguồn:** `docs/workflow/active/2026-11-26-messaging-adapters-queue-event/plan.md:3-14,47`; `docs/workflow/archive/2026-11-27-migrate-modules-to-messaging/plan.md:3-11,22-30`; `backend/src/modules/core/messaging/messaging.module.ts:40-45`.

### M6 — Inbox dedup không đồng nghĩa xử lý đúng một lần

- **Lựa chọn trong plan:** atomic tryInsert; duplicate trả false ngay; handler thành công mark PROCESSED, lỗi mark FAILED và rethrow.
- **Lợi ích:** Unique DB xử lý tranh chấp insert tốt hơn check-then-insert trong ứng dụng.
- **Mâu thuẫn semantics:** Event thất bại lần đầu đã để lại FAILED hoặc crash để lại PENDING. Redelivery cùng `(eventId, consumer)` khiến tryInsert=false; executeOnce hiện return false mà không retry handler. Dedup hiện đồng nhất "đã thấy" với "đã hoàn tất".
- **Hệ quả:** Không thể dùng tên executeOnce làm bằng chứng retry an toàn. Consumer coi false là duplicate có thể kết thúc thành công trước khi side effect hoàn tất. Quan sát code, chưa tái hiện broker runtime trong phiên này.
- **Khuyến nghị:** Cần decision riêng cho trạng thái/claim/retry/lease và tính idempotent của side effects; sửa shared messaging phải qua planner và scope được duyệt. Không thêm retry mù dễ chạy song song hai worker.
- **Nguồn:** `docs/workflow/archive/2026-11-26-messaging-ports-adapters-contracts-wiring/plan.md:7,62-71`; `backend/src/modules/core/messaging/contracts/inbox/inbox.service.ts:41-70`; `docs/workflow/active/2026-11-27-video-transcoder-process/plan.md:641`; pipeline `task-matrix.md:18`.

## References & Links

- Relates to: 2026-11-27-source-map, 2026-11-27-workflow-checkpoint, 2026-11-27-media-decisions, 2026-11-27-decision-analysis-index
- Refines: 2026-11-27-documentation-drift — migration plan xác nhận rõ việc thay thế hướng adapter cũ.
