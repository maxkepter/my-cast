# Tài liệu Kiến trúc Storage Module — MyCast

Tài liệu này mô tả thiết kế kiến trúc hiện tại của **Storage Module** trên cả hai dịch vụ `app/backend/src/modules/core/storage` (lớp điều phối, quản trị node, ký URL và lưu metadata) và `app/video-transcoder/src/modules/core/storage` (lớp client tải lên/tải xuống trực tiếp S3 và quản lý tệp tạm cục bộ).

---

## 1. Tổng quan & Nguyên tắc Thiết kế

Storage Module đóng vai trò **lớp trừu tượng hóa lưu trữ đối tượng (Object Storage Abstraction Layer)** tương thích S3 (AWS S3, MinIO, Cloudflare R2) với các đặc tính cốt lõi:

- **100% Phi nghiệp vụ (Domain-Agnostic):** `core/storage` hoàn toàn không chứa bất kỳ tham chiếu nào tới `video`, `videoId`, `videos/`, `hls/`, `storyboard/`, hay `thumbnails/`. Các quy tắc phân cấp đường dẫn tổng quát được đặt tại `StorageKeyValidationPolicy`; cấu trúc đường dẫn cụ thể do các module nghiệp vụ sở hữu (`VideoStorageKeys` ở Backend, `VideoAssetKeys` ở Transcoder).
- **Đa nút lưu trữ & Điều phối có kiểm tra Quota (`StoragePoolManager`):**
  - Quản lý connection pool gồm cặp `S3Client` nội bộ (`client`, dùng `node.endpoint`) và `S3Client` công khai (`publicClient`, dùng `node.publicUrl || node.endpoint`) cho mỗi `StorageNode` đang `isActive`.
  - Phân bổ lưu trữ theo thuật toán **Round-Robin có lọc hạn mức (`selectNodeForSize(requiredBytes)`)**: chỉ chọn node đang `isActive && isHealthy` và còn đủ dung lượng (`quotaBytes === 0 || quotaBytes - usedBytes >= requiredBytes`).
- **Tách biệt Chữ ký SigV4 Nội bộ vs Công khai (`client` & `publicClient`):**
  - Luồng nội bộ (Backend đọc manifest `.m3u8`/`.vtt` qua `readObjectText`, Worker tải source video qua `getPresignedDownloadUrl` hoặc PUT trực tiếp) ký bằng `client` (`endpoint` nội bộ).
  - Luồng phát trực tiếp cho trình duyệt (HLS `.ts`, sprite, preview, thumbnail qua `getPublicPresignedDownloadUrl` và `batchGetPublicPresignedDownloadUrls`) ký bằng `publicClient` (`StorageNode.publicUrl`), đảm bảo chữ ký AWS SigV4 khớp chính xác `Host` header mà trình duyệt gọi tới mà không cần lộ `endpoint` nội bộ.
- **Ghim Node theo Thư mục (`folderKey`) & Tra cứu Tổ tiên Dài nhất:**
  - Các đối tượng thuộc cùng một thư mục nghiệp vụ (ví dụ `videos/{videoId}/`) được ghim vào một `StorageNode` cố định và gộp thành **1 dòng `StorageObject` duy nhất** trong bảng `storages` với `storageKey = folderKey`.
  - Khi truy xuất một object con, `S3StorageService.resolveStorageNode()` tra cứu khớp chính xác trước, sau đó dùng `StorageKeyValidationPolicy.extractCandidateFolderKeys()` để tìm bản ghi khớp tiền tố thư mục tổ tiên dài nhất (*Longest Ancestor Folder Prefix Match*).

---

## 2. Cấu trúc Phân lớp (`app/backend/src/modules/core/storage`)

```text
app/backend/src/modules/core/storage/
├── contracts/
│   └── storage.contract.ts                # STORAGE_CONTRACT, StorageContract & MockStorageContract
├── domain/
│   ├── entities/
│   │   ├── storage.entity.ts              # StorageObject (storageKey PK, storageNodeId, size, status)
│   │   └── storage-node.entity.ts         # StorageNode (endpoint, publicUrl, quotaBytes, usedBytes, isActive, isHealthy)
│   ├── enums/
│   │   └── storage-object-status.enum.ts  # PENDING | READY | FAILED | DELETING
│   ├── events/
│   │   └── delete-storage.event.ts        # DeleteStorageEvent ('storage.delete')
│   ├── exceptions/
│   │   └── storage-domain.exception.ts    # StorageNodeNotFoundException, StorageNodeQuotaExceededException, StorageNodePinConflictException, ...
│   ├── policies/
│   │   └── storage-key-validation.policy.ts # Quy tắc chuẩn hóa & bảo vệ đường dẫn phân cấp
│   └── repositories/
│       └── storage-node.repository.interface.ts
├── application/
│   ├── ports/
│   │   ├── s3-bucket-probe.interface.ts   # S3_BUCKET_PROBE
│   │   ├── storage-internal.port.ts       # STORAGE_INTERNAL_CONTRACT
│   │   ├── storage-node-admin.port.ts     # STORAGE_NODE_ADMIN_SERVICE
│   │   └── storage-pool-manager.port.ts   # STORAGE_POOL_MANAGER
│   ├── policies/
│   │   └── storage-node-deletion.policy.ts
│   ├── services/
│   │   ├── storage-pool-manager.ts        # StoragePoolManager (dual S3Client pool + quota-aware Round-Robin)
│   │   └── storage-node-admin.service.ts  # CRUD StorageNode + probe + pool sync
│   └── handlers/
│       └── delete-storage.handler.ts      # Xử lý DeleteStorageEvent (Promise.allSettled + ném lỗi để retry/DLQ)
├── infrastructure/
│   ├── adapters/
│   │   └── s3-bucket-probe.adapter.ts     # S3BucketProbeAdapter (HeadBucketCommand, timeout 10s)
│   ├── controllers/
│   │   ├── storage-admin.controller.ts    # /admin/storage-nodes (JwtGuard + RoleGuard ADMIN)
│   │   └── storage-internal.controller.ts # /api/v1/storage/* (@InternalEndpoint)
│   ├── interceptors/                      # StorageInterceptor, StorageExceptionInterceptor
│   ├── listeners/                         # StorageListener (RabbitMQ storage.delete.queue)
│   ├── messaging/                         # STORAGE_MESSAGING_TOPOLOGY (storage.delete.queue + storage.delete.dlq)
│   ├── repositories/                      # StorageNodeTypeOrmRepository
│   └── s3-storage.service.ts              # Cài đặt StorageContract & StorageInternalContract
├── dtos/
│   ├── internal-storage.dto.ts            # BatchPresignUploadReq, BatchConfirmUploadReq, DeleteFolderSubPrefixesReq
│   ├── req.dto.ts
│   └── res.dto.ts
└── storage.module.ts                      # @Global() Module
```

---

## 3. Các Thành phần Trọng yếu tại Backend

### 3.1. `StoragePoolManager` & `S3BucketProbeAdapter`
- **`StoragePoolManager`** (`application/services/storage-pool-manager.ts`):
  - Khi khởi động (`onModuleInit`), nạp toàn bộ `StorageNode` có `isActive: true` vào `Map<string, StoragePoolEntry>`.
  - Mỗi `StoragePoolEntry` giữ đồng thời `client` (trỏ `node.endpoint`) và `publicClient` (trỏ `node.publicUrl?.trim() || node.endpoint`). Khi `loadNode`/`refreshNode`/`removeNode` được gọi, cả hai client cũ đều được gọi `.destroy()` để tránh rò rỉ socket.
  - `selectNodeForSize(requiredBytes)` lọc các node `isHealthy && isActive` thỏa mãn `quota === 0 || quota - used >= requiredBytes`, sau đó xoay vòng bằng `roundRobinCursor`. Nếu không có node nào đủ chỗ, ném `StorageNodeQuotaExceededException`.
  - `updateCachedUsedBytes(nodeId, usedBytes)` đồng bộ ngay dung lượng đã dùng vào bộ nhớ cache của pool sau mỗi lần `batchConfirmUpload` hoặc `deleteFolderSubPrefixes`.
- **`S3BucketProbeAdapter`** (`infrastructure/adapters/s3-bucket-probe.adapter.ts`):
  - Tạo `S3Client` tạm thời, gửi `HeadBucketCommand({ Bucket })` với `AbortSignal.timeout(10_000)` và luôn gọi `client.destroy()` trong `finally`. Trả về `boolean` để `StorageNodeAdminService` kiểm tra kết nối trước khi lưu hoặc cập nhật trạng thái `isHealthy`.

### 3.2. `StorageKeyValidationPolicy` (`domain/policies/storage-key-validation.policy.ts`)
Thực thi các quy tắc an toàn đường dẫn tổng quát (không phụ thuộc nghiệp vụ):
- `normalize(key)`: Chặn chuỗi rỗng, độ dài `> 500`, bắt đầu bằng `/`, chứa `..`, `//`, `\`, ký tự điều khiển `[\x00-\x1f\x7f]`, hoặc segment `.` / `..`.
- `validateFolderKey(folderKey)`: Yêu cầu kết thúc bằng `/` và có **ít nhất 2 phân đoạn thư mục** (ví dụ `videos/{id}/`).
- `assertKeyInFolder(key, folderKey)`: Đảm bảo `key` là tệp (không kết thúc bằng `/`) nằm bên trong `folderKey`.
- `normalizeRelativeSubPrefix(subPrefix)`: Yêu cầu đường dẫn con tương đối có `>= 1` phân đoạn và kết thúc bằng `/`, đảm bảo không bao giờ trỏ ngược ra root `folderKey`.
- `extractCandidateFolderKeys(objectKey)`: Sinh danh sách các tiền tố thư mục tổ tiên từ dài nhất đến ngắn nhất (tối thiểu 2 phân đoạn) phục vụ tra cứu node.
- `validateDeletePrefix(prefixKey)`: Chặn xóa prefix rỗng hoặc quá nông (`< 2` phân đoạn).

### 3.3. `StorageInternalController` (`/api/v1/storage`)
Được bảo vệ ở cấp Controller bằng `@InternalEndpoint()` (kích hoạt `InternalTokenGuard` kiểm tra header `x-internal-service-key` qua `InternalTokenService`) và `StorageExceptionInterceptor`:
- `POST /api/v1/storage/batch-presign-upload`: Nhận `BatchPresignUploadReq` (`folderKey`, `nodeId`, `expiresInSeconds`, `items` tối đa `1000` phần tử). Kiểm tra `assertKeyInFolder`, giới hạn kích thước từng item `<= MAX_PRESIGNED_UPLOAD_BYTES` (`104_857_600` bytes = 100 MB), kiểm tra xung đột ghim node (`StorageNodePinConflictException` -> HTTP `409`), kiểm tra quota còn trống trên node, và ký hàng loạt `PutObjectCommand` URLs (TTL mặc định `900s`).
- `POST /api/v1/storage/batch-confirm`: Nhận `BatchConfirmUploadReq` (`folderKey`, `nodeId`, `keys` tối đa `5000` khóa). Dùng `ListObjectsV2Command` phân trang theo `Prefix: folderKey` để xác minh sự tồn tại thực tế trên S3 và kiểm tra `Size <= maxBytes`. Nếu không có `missingKeys`, upsert dòng `StorageObject` duy nhất cho `folderKey` với `status = READY` và tổng dung lượng thực tế `totalFolderBytes`, sau đó gọi `syncUsedBytes(nodeId)`.
- `POST /api/v1/storage/delete-subprefixes`: Nhận `DeleteFolderSubPrefixesReq` (`folderKey`, `nodeId`, `subPrefixes` tối đa `50` mục). Chuẩn hóa từng sub-prefix qua `normalizeRelativeSubPrefix`, liệt kê và xóa phân trang (`DeleteObjectsCommand` 1000 keys/lô) các đối tượng trong `<folderKey><subPrefix>`. **Bảo toàn tuyệt đối các tệp gốc nằm trực tiếp ở root `folderKey`**, giữ nguyên bản ghi `StorageObject` của `folderKey` và đồng bộ lại `usedBytes`.
- `GET /api/v1/storage/:storageId/presigned-download`: Xác thực `storageId` qua `keyPolicy.normalize()`, kiểm tra `expiresIn` trong khoảng `60..3600`, trả về presigned GET URL nội bộ.

### 3.4. Các phương thức đọc & ký URL công khai trên `S3StorageService` (`StorageContract`)
- `readObjectText(storageId, maxBytes = 2MB)`: Đọc nội dung văn bản UTF-8 (như `master.m3u8`, `playlist.m3u8`, `storyboard.vtt`) qua `node.client` nội bộ, kiểm tra `ContentLength` và đếm byte thực tế trên stream để chặn vượt quá `maxBytes` (`PayloadTooLargeException`).
- `getPublicPresignedDownloadUrl(storageId, expiresIn?)`: Phân giải node với `usePublicClient = true` (`resolveStorageNode(storageId, true)`) và ký `GetObjectCommand` bằng `publicClient`.
- `batchGetPublicPresignedDownloadUrls({ folderKey, keys, expiresIn })`: Xác thực `folderKey` và từng khóa con qua `assertKeyInFolder`, tra cứu `storageNodeId` từ dòng `folderKey` trong DB, và ký song song toàn bộ khóa qua `publicClient` (dùng để rewrite các đường dẫn `.ts` / sprite trong playlist và storyboard trả về trình duyệt).

---

## 4. Phía Video Transcoder (`app/video-transcoder/src/modules/core/storage`)

Transcoder tách biệt rạch ròi hai kênh giao tiếp mạng:
1. **Kênh điều khiển nội bộ (`InternalHttpClientService` từ `core/internal-com`):** Gọi `POST /api/v1/storage/batch-presign-upload`, `batch-confirm`, `delete-subprefixes` và `GET :storageId/presigned-download` kèm header `x-internal-service-key` và `Origin-Pinning`.
2. **Kênh truyền tải S3 trực tiếp (`HttpCloudStorageService` dùng Node `fetch`):** Gửi yêu cầu `PUT`/`GET` trực tiếp tới presigned URL với `redirect: 'error'` và `AbortSignal`, **tuyệt đối không gắn `x-internal-service-key`** để bảo toàn chữ ký AWS SigV4.

### Cơ chế Bounded Upload Pool (`HttpCloudStorageService.uploadFolderBatch`)
- **Giới hạn đồng thời:** Đọc `UPLOAD_CONCURRENCY` (mặc định `10`, giới hạn cứng `MAX_POOL_CONCURRENCY = 32` trong `http-cloud-storage.service.ts`).
- **Phân lô & Stream Factory:** Chia `orderedPlan` thành các lô tối đa `MAX_PRESIGN_CHUNK_SIZE = 1000` để gọi `batchPresignUpload`. Mỗi worker dùng chung con trỏ `cursor` trong event loop, mở `createReadStream(item.localPath)` lười tại thời điểm `PUT` (`Readable.toWeb(nodeStream)`), hủy stream ngay khi lỗi.
- **Retry Tầng 1 & Tạm dừng Stall Timer:** Mỗi item thử tối đa `maxPutAttempts` lần (backoff + jitter) cho lỗi mạng/`429`/`5xx` (lỗi `4xx` fail-fast ngay lập tức qua `poolController.abort()`). Khi tất cả worker đang ngủ backoff (`backoffSleepers > 0 && inFlightPuts === 0`), pool gọi `hooks.pauseStall()` để không bị `JobWatcher` ngắt nhầm do chờ mạng, và gọi `hooks.resumeStall()` ngay khi có PUT hoạt động trở lại.
- **Rào chắn thứ tự (Ordering Barrier):** Các tệp thuộc `finalSequentialItems` (các variant `playlist.m3u8` và cuối cùng là `master.m3u8`) được giữ URL riêng trong Phase 1 và chỉ được `PUT` tuần tự ở Phase 2 sau khi 100% các segment `.ts` và asset song song đã tải lên thành công (tự động xin presign mới nếu URL sắp hết hạn).
- **Xác nhận & Phục hồi (`batchConfirmUpload`):** Gọi `batch-confirm` theo từng lô tối đa `5000` keys; nếu Backend báo còn `missingKeys`, tự động chạy lại quy trình presign + upload chỉ cho tập `missingKeys` tối đa `maxConfirmRounds` vòng.

---

## 5. Sơ đồ Tuần tự Upload theo Lô

Chi tiết luồng phối hợp giữa Bounded Upload Pool, Control Plane nội bộ và S3 xem tại: [batch-presign-worker-pool.mmd](./batch-presign-worker-pool.mmd).
