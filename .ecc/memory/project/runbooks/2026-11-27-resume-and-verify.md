---
id: 2026-11-27-resume-and-verify
title: "Runbook tiếp tục và kiểm tra theo nguồn hiện tại"
kind: runbook
scope: project
trust: unreviewed
created_at: 2026-11-27T15:24:05Z
tags: [runbook, verification, workflow, local-development]
---

# Runbook tiếp tục và kiểm tra theo nguồn hiện tại

## Context & Problem

Lệnh và cổng kiểm tra lấy từ package scripts, development skill và audit lịch sử. Chưa chạy test, build hoặc Docker trong phiên ghi memory. Các lệnh dưới đây là hướng dẫn, không phải log đã thực hiện hoặc giấy phép tự tiếp tục workflow blocked.

## Content / Decision / Findings

### Quy trình trước khi tiếp tục

1. Đọc lại `CLAUDE.md`, `.claude/rules/`, memory checkpoint và active matrix; kiểm tra `git status --short` để giữ thay đổi của người dùng.
2. Nếu graph tồn tại, query trước để tìm nguồn; xác minh các symbol bằng code hiện tại. Không rebuild graph chỉ để đọc memory.
3. Với pipeline transcoder đang blocked: cần chấp thuận trực tiếp và planner chốt lại scope T7/T8/T9. Không coi yêu cầu tạo memory là approval triển khai.
4. Theo development skill: runner điều phối, planner viết plan, executor sửa code trong scope, auditor Phase 1 độc lập; chỉ chạy Phase 2 khi tất cả task done. Không bỏ cổng typecheck thất bại hoặc tự đổi BLOCKED thành PASS.
5. Nếu được phép sửa code, cập nhật graph bằng `graphify update .` sau thay đổi; memory-only không cần cập nhật AST.

### Kiểm tra sẵn có

```powershell
# Từ repository root — backend
npm --prefix backend test
npm --prefix backend run lint
npm --prefix backend run build

# Backend E2E cần môi trường thật phù hợp
npm --prefix backend run test:e2e -- test/messaging-migration.e2e-spec.ts

# video-transcoder có test/build; không có script lint tại snapshot
npm --prefix video-transcoder test
npm --prefix video-transcoder run build

# frontend có lint/build; không có script test tại snapshot
npm --prefix frontend run lint
npm --prefix frontend run build
```

- Chạy test đích trước khi full suite khi chỉ thay đổi một phạm vi; không cần chạy tất cả package cho memory-only.
- Không dùng `format` để kiểm tra read-only: script này có `prettier --write`.
- Frontend audit cũ có chạy Vitest nhưng package không khai báo test/Vitest tại snapshot; xác minh runner đã cài trước, không dùng `npx` tải dependency mới ngầm.
- Typecheck dùng đúng config được plan yêu cầu; `nest build`, `tsc --noEmit`, `tsc -p tsconfig.build.json` không phải ba cổng tương đương.

### Phụ thuộc môi trường và an toàn dữ liệu

- `docker-compose.infra.yml` có `postgres`, `redis`, `rabbitmq`, `minio`, `minio-init`; audit storage lịch sử cần MinIO ở `127.0.0.1:9000`.
- Khi được phép khởi động hạ tầng và đã kiểm tra cấu hình local, audit cũ đề xuất:
  ```powershell
  docker compose -f docker-compose.infra.yml up -d postgres redis rabbitmq minio
  ```
- Full suite bị MinIO chặn phải báo rõ. Chạy subset/exclude không được gọi là full suite PASS.
- RabbitMQ queue đã tồn tại có DLX arguments khác: dừng để chọn migration không mất dữ liệu. Không xóa queue, purge hoặc `docker compose down -v` để làm test xanh.
- Không in `.env`, key hoặc presigned URLs vào memory/log. SystemOne nếu cấu hình chỉ nhận input tổng quát đã loại tên dự án, đường dẫn và dữ liệu riêng tư, trừ khi người dùng cho phép rõ việc gửi dữ liệu đó.

## References & Links

- `.claude/skills/development/SKILL.md:7-12`.
- `backend/package.json:8-20`, `video-transcoder/package.json:8-15`, `frontend/package.json:5-8`.
- `docker-compose.infra.yml:2-52`.
- `docs/workflow/active/2026-11-26-outbox-cronjob/audit.md:41-52`.
- Relates to: 2026-11-27-memory-index, 2026-11-27-workflow-checkpoint, 2026-11-27-documentation-drift
