# Tài liệu Kiến trúc Messaging Module (`core/messaging`) — MyCast

Tài liệu này mô tả kiến trúc thống nhất của **`MessagingModule`** (`src/modules/core/messaging`) được triển khai **đồng bộ 100% giữa `app/backend` và `app/video-transcoder`**, cung cấp hạ tầng giao tiếp bất đồng bộ tin cậy theo mẫu **Transactional Outbox**, **Dual-Mode Idempotent Inbox** (Generation-Fenced & Lease-Fenced), **RabbitMQ Durable Topology** và **Redis Streams Consumer Groups**.

---

## 1. Tổng quan & Cấu trúc Module

`MessagingModule` là `@Global()` module đóng gói toàn bộ cơ chế bảo đảm tính nhất quán dữ liệu và chống trùng lặp/zombie khi trao đổi sự kiện giữa các dịch vụ:

```text
src/modules/core/messaging/
├── contracts/
│   ├── inbox/
│   │   ├── inbox.ts                        # INBOX_SERVICE, InboxServiceContract
│   │   └── inbox.service.ts                # InboxService (executeOnce, claimForExecution, claimWithLease, renewLease, completeWithOutbox, failTerminalWithOutbox)
│   ├── outbox/
│   │   ├── outbox.ts                       # OUTBOX_SERVICE, OutboxServiceContract
│   │   └── outbox.service.ts               # OutboxService (publish, publishMany -> resolve topology)
│   ├── queue/                              # QUEUE_SERVICE, QueueService
│   └── topology-registry/                  # TOPOLOGY_REGISTRY, TopologyRegistryService
├── domain/
│   ├── entities/
│   │   ├── inbox.entity.ts                 # InboxEntity (inbox_messages: UQ_inbox_event_consumer, attemptId, lockedUntil, IDX_inbox_status_locked_until)
│   │   └── outbox.entity.ts                # OutboxEntity (outbox_messages: status, retryCount)
│   ├── enums/                              # InboxStatus, OutboxStatus
│   ├── exceptions/inbox.exception.ts       # InboxBusyException, InboxMaxRetriesExceededException, InboxOwnershipLostException, InboxLeaseLostException
│   └── repositories/                       # InboxRepository, OutboxRepository
├── application/
│   ├── ports/                              # QUEUE_PORT, EVENT_STREAM_PORT
│   └── services/outbox-processor.service.ts # OutboxProcessorService (batchSize=100, maxRetryCount=5, stuckThresholdMs=5m)
└── infra/
    ├── adapters/                           # RabbitmqQueueAdapter, RedisEventStreamAdapter
    ├── jobs/outbox-processor.cron.ts       # OutboxProcessorCron (@Cron(EVERY_MINUTE))
    ├── messaging/rabbitmq-topology-bootstrap.ts
    ├── redis-stream/                       # RedisStreamRunner, RedisStreamExplorer, @RedisStreamConsume, @RedisStreamHandle
    └── repositories/                       # TypeOrmInboxRepository, TypeOrmOutboxRepository
```

---

## 2. Transactional Outbox Pattern

- **Ghi nguyên tử:** Nghiệp vụ gọi `outboxService.publish(event, tx)` hoặc `publishMany(events, tx)` trong cùng transaction TypeORM (`EntityManager`) với thao tác cập nhật bảng nghiệp vụ (hoặc cập nhật `inbox_messages` trong `completeWithOutbox`/`failTerminalWithOutbox`). `OutboxService` tra cứu `TopologyRegistry` để ánh xạ `eventType` thành một hoặc nhiều đích `(transport, destination)` (RabbitMQ hoặc Redis Stream) và lưu vào bảng `outbox_messages`.
- **Chuyển tiếp định kỳ (`OutboxProcessorService` & `OutboxProcessorCron`):**
  - Chạy định kỳ mỗi phút (`@Cron(CronExpression.EVERY_MINUTE)`), có cờ `isProcessing` chống chạy chồng lấn trong cùng instance.
  - `releaseStuckMessages(olderThan)` giải phóng các bản ghi `PROCESSING` bị kẹt quá `5 phút` (`stuckThresholdMs`).
  - `claimPendingOutboxMessages(batchSize = 100, maxRetryCount = 5)` dùng `FOR UPDATE SKIP LOCKED` (`setLock('pessimistic_write')`, `setOnLocked('skip_locked')`) để nhiều instance không tranh giành cùng bản ghi.
  - Định tuyến theo `TransportType.RABBITMQ` (`QueuePort.publish`) hoặc `TransportType.REDIS_STREAM` (`EventStreamPort.publish`), sau đó gọi `markByIdAsProcessed(msg.id)` hoặc `markByIdAsFailed(msg.id, error)`.
- **Đánh đổi (Trade-off):** Mô hình cung cấp **At-Least-Once Delivery** (nếu process sập sau khi publish tới broker nhưng trước khi commit `PROCESSED`, message có thể được relay lại). Vì vậy phía consumer bắt buộc phải idempotent thông qua Inbox Pattern.

Chi tiết xem: [outbox-relay.mmd](./outbox/outbox-relay.mmd).

---

## 3. Dual-Mode Inbox Pattern (`inbox_messages`)

Bảng `inbox_messages` dùng ràng buộc duy nhất `(eventId, consumer)` (`UQ_inbox_event_consumer`) và hỗ trợ song song hai chế độ fencing trên cùng một schema:

### 3.1. Chế độ 1 — Generation-Fenced Inbox (`claimForExecution` / `executeOnce`)
Dành cho các consumer ngắn hạn (ví dụ xử lý sự kiện hoàn tất/thất bại video, xóa storage, gửi email):
- **Khóa thế hệ (`claimToken = retryCount`):** Khi `claimForExecution` thực hiện `INSERT ... ON CONFLICT DO NOTHING` thất bại, hệ thống chạy lệnh `UPDATE` nguyên tử chỉ nhận lại khi `retryCount < maxRetries` (clamp `[3..5]`, mặc định `3`) và `(status = 'FAILED' OR (status = 'PENDING' AND "lockedUntil" IS NULL AND "updatedAt" <= now() - :stalePendingSeconds))`. Điều kiện `"lockedUntil" IS NULL` ngăn consumer ngắn hạn giẫm lên dòng đang chạy theo Lease.
- **`executeOnce(req, data, handler, tx?)`:**
  - Nếu `PROCESSED`: trả `false` (bỏ qua idempotent).
  - Nếu `BUSY`: ném `InboxBusyException`.
  - Nếu `EXHAUSTED`: ghi log lỗi `InboxMaxRetriesExceededException` (với `transport === 'rabbitmq'` thì ném lỗi để đẩy DLQ; với `redis_stream` trả `false` để `XACK` tránh kẹt PEL).
  - Khi kết thúc handler, `markAsProcessed` / `markAsFailed` bắt buộc kiểm `WHERE id = :id AND status = 'PENDING' AND "retryCount" = :claimToken`. Nếu `affected !== 1`, ném `InboxOwnershipLostException`.

Chi tiết xem: [claim-for-execution.mmd](./inbox/seq-digram/claim-for-execution.mmd).

### 3.2. Chế độ 2 — Lease-Fenced Inbox (`claimWithLease` / `completeWithOutbox`)
Dành cho tác vụ chạy dài (long-running job như transcode video tại `VideoUploadConsumer`, `LEASE_TTL = 120s`, `MAX_INBOX_RETRIES = 7`):
- **Fencing Token (`attemptId` UUID + `lockedUntil`):**
  - `claimWithLease` trả về một trong 5 trạng thái: `CLAIMED_NEW` (`retryCount = 0`), `CLAIMED_RETRY` (`retryCount + 1` nguyên tử khi `FAILED` hoặc `PENDING` đã hết hạn `lockedUntil <= now()`), `PROCESSED`, `BUSY_ACTIVE_LEASE` (`PENDING` và `lockedUntil > now()`), hoặc `EXHAUSTED` (`retryCount >= maxRetries`).
- **Gia hạn & Xác minh Lease:**
  - `renewLease(eventId, consumer, attemptId, ttlSeconds)`: Cập nhật `lockedUntil = now() + ttl` chỉ khi `"attemptId" = :attemptId AND status = 'PENDING' AND "lockedUntil" > now()`.
  - `verifyAttempt(eventId, consumer, attemptId)`: Kiểm tra quyền sở hữu lease trước các thao tác ghi/điều khiển quan trọng (như `deleteFolderSubPrefixes`, `batchPresignUpload`, `batchConfirmUpload`).
- **Chốt kết quả nguyên tử Inbox + Outbox (`completeWithOutbox` / `failTerminalWithOutbox`):**
  - Mở transaction trên `DataSource`, cập nhật `inbox_messages` thành `PROCESSED` (hoặc `FAILED` với `lockedUntil = null`) với điều kiện `WHERE "eventId" = :eventId AND consumer = :consumer AND "attemptId" = :attemptId AND status = 'PENDING' AND "lockedUntil" > now()`.
  - Nếu `affected !== 1` (worker zombie đã bị hết hạn hoặc bị worker khác chiếm quyền), ném `InboxLeaseLostException` để rollback toàn bộ transaction, **chặn tuyệt đối zombie phát sự kiện Outbox**.
- **Nhả Lease khi lỗi tạm thời (`markFailedReleaseLease`) & `markExhausted`:**
  - Kiểm `WHERE "eventId" = :eventId AND consumer = :consumer AND "attemptId" = :attemptId AND status = 'PENDING'` (không đòi `lockedUntil > now()`) để vẫn giải phóng được dòng treo khi `STALL_TIMEOUT` (`180s`) lớn hơn `LEASE_TTL` (`120s`), nhưng vẫn chặn tuyệt đối zombie nếu worker mới đã đổi `attemptId`.

Chi tiết xem: [lease-fenced-inbox.mmd](./inbox/seq-digram/lease-fenced-inbox.mmd).

---

## 4. RabbitMQ Durable Retry Topology & Redis Streams

### 4.1. RabbitMQ 4-Tier TTL Retry & DLQ (`VideoUploadConsumer`)
- Khai báo qua `VIDEO_PROCESS_TOPOLOGY`: Topic exchange `video.events`, queue chính `video.transcode.queue` (với `x-dead-letter-exchange: video.transcode.dlx`, `x-dead-letter-routing-key: video.transcode.dlq`), và 4 delay retry queues không gắn consumer:
  - `video.transcode.retry.2m` (`120_000 ms`)
  - `video.transcode.retry.5m` (`300_000 ms`)
  - `video.transcode.retry.10m` (`600_000 ms`)
  - `video.transcode.retry.30m` (`1_800_000 ms`)
- Mỗi delay queue cấu hình `x-dead-letter-exchange: video.events` và `x-dead-letter-routing-key: video.upload` để hết TTL tự định tuyến quay về `video.transcode.queue`. Việc tách 4 queue riêng biệt tránh hiện tượng *head-of-line blocking* của RabbitMQ per-queue TTL.
- Khi hết 7 lượt retry hoặc lỗi định dạng/sập quá `consumer-timeout`, bản tin rơi vào `video.transcode.dlq` và được `VideoTranscodeDlqConsumer` phía Backend tiếp nhận qua `InboxService.executeOnce`.

Chi tiết xem: [rabbitmq-retry-topology.mmd](./queue/rabbitmq-retry-topology.mmd).

### 4.2. Redis Streams Consumer Groups & SSE (`RedisStreamRunner` -> `VideoStatusStreamService`)
- `RedisStreamRunner` tự tạo consumer group (`XGROUP CREATE ... $ MKSTREAM`, bỏ qua `BUSYGROUP`), chạy song song vòng lặp đọc mới (`XREADGROUP ... >`) và vòng lặp thu hồi bản tin treo (`XAUTOCLAIM` sau `minIdleTimeMs`).
- Kết quả `dispatch()` trả về `'ack' | 'retain' | 'failed'`:
  - `'ack'`: Thành công hoặc event chưa đăng ký -> `XACK`.
  - `'retain'`: Khi handler ném `INBOX_BUSY` hoặc `INBOX_OWNERSHIP_LOST` -> giữ lại trong PEL để `XAUTOCLAIM` thử lại sau.
  - `'failed'`: Lỗi xử lý khác; nếu `deliveryCount` từ `XPENDING` vượt `maxRetries`, đẩy sang `<stream>:dlq` (`XADD`) rồi `XACK`.
- Các consumer kết quả video (`VideoProcessCompletedConsumer`, `VideoProcessFailedConsumer`) cập nhật DB và gọi `VideoStatusStreamService.emitStatus()` để đẩy sự kiện tới client qua `@Sse(':videoId/status/events')` (kèm snapshot ban đầu và heartbeat định kỳ `20_000 ms`).

Chi tiết xem: [redis-stream-sse.mmd](./event-stream/redis-stream-sse.mmd).
