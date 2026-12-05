---
id: 2026-11-27-memory-index
title: "MyCast — chỉ mục memory riêng tư"
kind: note
scope: project
trust: unreviewed
created_at: 2026-11-27T15:24:05Z
tags: [index, recall, evidence]
---

# MyCast — chỉ mục memory riêng tư

## Context & Problem

Khởi tạo theo yêu cầu người dùng từ workflow, docs và workspace ngày 2026-11-27. Memory là công cụ tìm lại bằng chứng, không thay thế code, quy tắc repository hoặc chấp thuận của người dùng.

## Content / Decision / Findings

| Khi cần | Đọc |
| --- | --- |
| Tìm nguồn kiến trúc, hợp đồng, nghiệp vụ và thiết kế | [Bản đồ nguồn](../facts/2026-11-27-source-map.md) |
| Tiếp tục công việc đang dở | [Checkpoint workflow và pipeline](../handoffs/2026-11-27-workflow-checkpoint.md) |
| Tránh dùng nhầm kế hoạch hoặc kết quả cũ | [Các điểm lệch docs/code](../lessons/2026-11-27-documentation-drift.md) |
| Thực hiện thay đổi và xác minh đúng cổng | [Runbook tiếp tục và kiểm tra](../runbooks/2026-11-27-resume-and-verify.md) |

### Cách diễn giải

- **Quan sát code**: đã đọc nguồn, chưa chứng minh chạy đúng ở runtime.
- **Báo cáo lịch sử**: số test/PASS/BLOCKED từ workflow; không phải lần chạy mới.
- **Kế hoạch**: ý định, không chứng minh đã triển khai hoặc được duyệt.
- Đường dẫn nguồn tương đối repository root. Dòng nguồn là mốc tại lúc ghi; tìm lại symbol nếu code đổi.
- Trước khi hành động, đọc lại nguồn liên quan và `git status`; không dùng snapshot làm quyền tiếp tục pipeline.
- Bản ghi lịch sử trong vault giữ append-only: khi thay đổi, tạo bản mới có liên kết `supersedes`; không sửa lịch sử thành hiện trạng giả.
- Không chứa credential, nội dung `.env`, token, presigned URL hay thông tin tài khoản.

## References & Links

- `.claude/skills/memory-vault/SKILL.md`: định dạng và nguyên tắc vault.
- `.gitignore:49`: `.ecc/memory/project/` đã được ignore trước phiên này.
- `docs/workflow/` và `graphify-out/` cũng được ignore; chỉ mục có thể không đầy đủ trên clone mới.
- Relates to: 2026-11-27-source-map, 2026-11-27-workflow-checkpoint, 2026-11-27-documentation-drift, 2026-11-27-resume-and-verify
