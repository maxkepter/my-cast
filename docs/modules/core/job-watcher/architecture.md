# Tài liệu Kiến trúc JobWatcher Module (`core/job-watcher`) — MyCast

Tài liệu này mô tả thiết kế kiến trúc của **`JobWatcherModule`** tại `app/video-transcoder/src/modules/core/job-watcher`. Đây là module lõi độc lập (zero domain/infra coupling) chịu trách nhiệm giám sát tiến độ, giới hạn ngân sách thời gian 2 pha, kiểm tra điều kiện ngoài (như gia hạn lease), và hủy tác vụ nguyên tử cho các job chạy dài.

---

## 1. Nguyên tắc Thiết kế & Cấu trúc Module

`JobWatcherModule` là `@Global()` module chỉ phụ thuộc `@nestjs/common` và `@nestjs/config` (`@Optional()`), hoàn toàn không biết tới `InboxService`, RabbitMQ, S3 hay FFmpeg:

```text
app/video-transcoder/src/modules/core/job-watcher/
├── contracts/
│   └── job-watcher.contract.ts               # JOB_WATCHER_FACTORY, JobWatcherSession, ChildJobWatcher, JobProgressHooks, JobWatchCondition
├── domain/
│   ├── enums/
│   │   ├── job-abort-category.enum.ts        # 11 mã phân loại hủy (STALL_TIMEOUT, CHILD_STALL_TIMEOUT, PARENT_ABORTED, ...)
│   │   ├── settlement-state.enum.ts          # OPEN | COMPLETED | ABORTED
│   │   └── watcher-stage.enum.ts             # SURVEY | EXECUTION
│   ├── exceptions/
│   │   └── job-watcher.exception.ts          # JobWatcherConfigurationException, JobWatcherStateException
│   └── value-objects/
│       └── job-abort-info.vo.ts              # createFrozenJobAbortInfo() (Object.freeze)
├── application/services/
│   ├── job-watcher-factory.service.ts        # JobWatcherFactoryService (đọc env defaults & tạo RootJobWatcherSession)
│   ├── root-job-watcher.session.ts           # RootJobWatcherSession (Master Tick, 2-stage budgets, ConditionSlot, 5-step atomic abort)
│   ├── child-job-watcher.session.ts          # ChildJobWatcherSession (dùng chung Master Tick của Cha, isolateFailure bulkhead)
│   └── condition-slot.ts                     # ConditionSlot (intervalMs, timeoutMs, stale-result guard)
├── mocks/
│   └── job-watcher.mock.ts                   # createMockJobWatcherFactory(), createMockJobWatcherSession(), createMockJobProgressHooks()
└── job-watcher.module.ts
```

---

## 2. Bốn Trụ cột Kiến trúc

### 2.1. Ngân sách Thực thi Động 2 Pha (`SURVEY` -> `EXECUTION`) & Trần cứng
Mỗi `RootJobWatcherSession` vận hành qua hai pha ngân sách rõ ràng:
1. **Pha 1 — `WatcherStage.SURVEY` (Mặc định khi khởi tạo):**
   - Áp dụng cho bước chuẩn bị ngắn (ví dụ `deleteFolderSubPrefixes`, tải file nguồn từ S3, chạy `ffprobe` lấy thời lượng/độ phân giải).
   - Ngưỡng mặc định: `JOB_WATCHER_SURVEY_BUDGET_MS` (`300_000 ms` = 5 phút) và `JOB_WATCHER_SURVEY_STALL_TIMEOUT_MS` (`60_000 ms` = 1 phút).
2. **Pha 2 — `WatcherStage.EXECUTION` (`enterExecutionStage({ executionBudgetMs, stallTimeoutMs? })`):**
   - Sau khi `ffprobe` xác định được `duration` và danh sách `renditions`, caller chuyển sang pha thực thi với ngân sách động tính theo độ dài video (`SURVEY_BUDGET_MS + durationSec * sumWeights * 1.35 * 1000`), và `stallTimeoutMs` mặc định `JOB_WATCHER_STALL_TIMEOUT_MS` (`180_000 ms` = 3 phút).
   - Toàn bộ phiên luôn bị chặn bởi trần cứng **`hardMaxDurationMs`** (`JOB_WATCHER_HARD_MAX_DURATION_MS = 39_600_000 ms` = 11 giờ, luôn nhỏ hơn `consumer-timeout` 12 giờ của RabbitMQ).

### 2.2. Master Tick Đơn nhất & Cơ chế Tạm ngưng Stall (`pause` / `resume`)
- `RootJobWatcherSession` duy trì **đúng một `setInterval` (Master Tick <= `1000 ms`)**, tự động co giãn chu kỳ qua `reconcileTickInterval()` khi có ngưỡng nhỏ hơn (ví dụ từ `ChildJobWatcherSession`, `autoResumeMs`, hoặc unit test).
- `reportProgress()` cập nhật mốc thời gian tiến độ đơn điệu trong RAM với chi phí `O(1)`.
- `pause({ autoResumeMs? })` / `resume()` / `withPausedStall()` **chỉ tạm ngưng kiểm tra treo (`stallTimeoutMs`)** (ví dụ khi toàn bộ worker upload pool đang ngủ backoff chờ mạng), trong khi vẫn giữ nguyên đồng hồ tổng ngân sách pha, `hardMaxDurationMs` và các khe điều kiện ngoài.

### 2.3. Điều kiện Ngoài (Pull `ConditionSlot`) & Hủy Tức thì (Push `AbortSignal`)
- **Pull (`ConditionSlot`):** Caller đăng ký các điều kiện định kỳ (ví dụ gia hạn lease `inbox.renewLease`). Mỗi `ConditionSlot` theo dõi `lastSeenProgress` riêng để thực hiện **progress-gated renewal**: `context.hasProgressSinceLastCheck` chỉ bằng `true` khi job có tiến độ thật kể từ lần kiểm tra trước. Mỗi lần `check()` chạy có đua `timeoutMs` (`CONDITION_TIMEOUT`) và *Stale-Result Guard* chống callback trả về muộn sau khi phiên đã đóng.
- **Push (`0 ms`):** Hỗ trợ gắn `externalSignal` / `externalSignals` (ví dụ tín hiệu đứt kết nối AMQP) hoặc gọi `cancelExternally(code, detail)` để ngắt ngay lập tức với `JobAbortCategory.EXTERNAL_ABORT`.

### 2.4. Phiên Con Phân cấp (`ChildJobWatcherSession`) & Bulkhead (`isolateFailure`)
- `createChild(options)` / `runChild(options, fn)` tạo nhánh con **dùng chung Master Tick của Phiên Cha** (không tạo timer mới).
- Tiến độ từ Con (`child.reportProgress()`) tự động đẩy lên Cha.
- **Hai chế độ xử lý lỗi Con:**
  - `isolateFailure: false` (mặc định): Nếu nhánh Con bị treo (`CHILD_STALL_TIMEOUT`) hoặc vượt ngân sách (`CHILD_BUDGET_EXCEEDED`), lỗi lan truyền làm hủy toàn bộ Phiên Cha và các nhánh Con khác.
  - `isolateFailure: true` (**Bulkhead**): Lỗi chỉ hủy riêng `AbortSignal` của nhánh Con đó và gỡ Con khỏi `activeChildren`; Phiên Cha và các tác vụ Con song song khác tiếp tục chạy bình thường.
- Khi Phiên Cha bị hủy, lệnh hủy lan truyền đồng bộ xuống toàn bộ Con đang mở với `JobAbortCategory.PARENT_ABORTED`.

---

## 3. Kết cục Nguyên tử 5 Bước (`SettlementState`)

Trạng thái phiên được khóa bằng một biến duy nhất `SettlementState` (`OPEN` -> `COMPLETED` | `ABORTED`). Quá trình chuyển sang `ABORTED` (`settleAborted`) diễn ra **đồng bộ 100% (không `await`)** theo 5 bước để triệt tiêu race condition và đệ quy hủy:
1. Kiểm tra và khóa ngay `settlement = SettlementState.ABORTED`.
2. Tạo và đóng băng `JobAbortInfo` bằng `Object.freeze(...)`.
3. Dọn dẹp Master Tick, các `ConditionSlot`, và gỡ bỏ mọi listener của `externalSignals`.
4. Lan truyền hủy xuống toàn bộ `activeChildren` (`PARENT_ABORTED`).
5. Phát `abortController.abort(abortInfo)` đúng 1 lần duy nhất tới mọi consumer đang lắng nghe `signal`.

Chi tiết luồng vòng đời xem tại: [job-watcher-lifecycle.mmd](./job-watcher-lifecycle.mmd).
