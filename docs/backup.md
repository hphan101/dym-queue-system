# Sao lưu dữ liệu

Workflow `.github/workflows/backup.yml` chạy lúc 02:00 (giờ Việt Nam) mỗi đêm.
Nó chép database và file hồ sơ nhân sự, mã hóa, rồi tải lên Cloudflare R2.

Mỗi bản sao lưu là một file `daily/YYYY-MM-DD.tar.gpg`. Bên trong có:

- `backup/database.dump`: các schema `public`, `auth`, `storage` và `supabase_migrations`, gồm cả cấu trúc lẫn dữ liệu (định dạng custom của pg_dump).
- `backup/realtime.sql`: danh sách bảng được phát qua Realtime. pg_dump không lưu phần này.
- `backup/personnel-documents/`: toàn bộ file trong bucket hồ sơ nhân sự.

Không có mật khẩu mã hóa thì không mở được file. Mất mật khẩu nghĩa là mất mọi bản sao lưu.

## Thiết lập lần đầu

### 1. Cloudflare R2

1. Vào R2 → Create bucket, đặt tên ví dụ `dym-backups`, Location chọn Asia-Pacific. Để bucket ở chế độ riêng tư, không bật Public access.
2. Mở bucket → Settings → Object lifecycle rules → thêm rule: prefix `daily/`, xóa object sau 30 ngày.
3. Vào R2 → Manage API tokens → Create API token:
   - Permissions: Object Read & Write.
   - Chỉ áp dụng cho bucket `dym-backups`.
   - Ghi lại Access Key ID, Secret Access Key, và Account ID (hiện trên trang R2).

### 2. Supabase

1. Chuỗi kết nối database: Project → Connect → **Session pooler** (cổng 5432), thay `[YOUR-PASSWORD]` bằng mật khẩu database. Không dùng Direct connection, vì máy chạy GitHub Actions không có IPv6.
2. Secret key: Project Settings → API Keys → Secret key (hoặc khóa `service_role` cũ).

### 3. Mật khẩu mã hóa

Tạo một chuỗi ngẫu nhiên dài, ví dụ bằng `openssl rand -base64 32`.
Lưu trong trình quản lý mật khẩu và giao cho ít nhất 2 người tin cậy.

### 4. GitHub Secrets

Repository → Settings → Secrets and variables → Actions → New repository secret:

| Secret | Giá trị |
|---|---|
| `SUPABASE_DB_URL` | Chuỗi Session pooler ở bước 2 |
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_SECRET_KEY` | Secret key ở bước 2 |
| `R2_ACCOUNT_ID` | Account ID của Cloudflare |
| `R2_ACCESS_KEY_ID` | Access Key ID của token R2 |
| `R2_SECRET_ACCESS_KEY` | Secret Access Key của token R2 |
| `R2_BUCKET` | `dym-backups` |
| `BACKUP_PASSPHRASE` | Mật khẩu mã hóa ở bước 3 |

### 5. Chạy thử

Actions → Nightly backup → Run workflow. Khi chạy xong, kiểm tra trong bucket R2 có file của ngày hôm nay.

Repository đang công khai, nên log của Actions ai cũng xem được. Workflow chỉ in số file và dung lượng, không in dữ liệu hay tên file.
GitHub tự tắt lịch chạy nếu repository công khai không có commit nào trong 60 ngày.
Khi đó GitHub gửi email báo, bạn vào Actions bật lại.
Nếu một lần chạy bị lỗi, GitHub cũng gửi email cho người sửa workflow gần nhất.

## Khôi phục

Cần PostgreSQL 17 client (`psql`, `pg_restore`), `gpg` và Supabase CLI.

### Giải mã

```sh
gpg -d 2026-12-17.tar.gpg | tar -xf -
```

### Lấy lại vài dòng bị xóa nhầm

Đừng khôi phục đè lên database đang chạy. Khôi phục bản sao vào một database tạm,
ví dụ một dự án Supabase miễn phí mới, rồi chép những dòng cần lấy lại sang database thật.

### Dựng lại toàn bộ trên một dự án Supabase mới

`NEW_DB_URL` là chuỗi Session pooler của dự án mới. Chạy theo đúng thứ tự:

```sh
# 1. Extension dùng cho tìm kiếm tên.
psql "$NEW_DB_URL" -c 'create extension if not exists pg_trgm with schema extensions'

# 2. Bỏ quyền mặc định của dự án mới. Nếu bỏ qua bước này, các bảng và hàm nội bộ
#    sẽ mở cho người chưa đăng nhập. Bước 4 tự trả lại quyền mặc định của dự án cũ.
psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 <<'SQL'
alter default privileges in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges in schema public revoke all on functions from anon, authenticated, service_role;
alter default privileges in schema public revoke all on sequences from anon, authenticated, service_role;
create schema if not exists supabase_migrations;
SQL

# 3. Tài khoản nhân viên (chỉ dữ liệu; dự án mới đã có sẵn schema auth).
PGOPTIONS='-c session_replication_role=replica' pg_restore --data-only --no-owner \
  --schema=auth --table=users --table=identities -d "$NEW_DB_URL" backup/database.dump

# 4. Toàn bộ bảng của hệ thống và lịch sử migration.
PGOPTIONS='-c session_replication_role=replica' pg_restore --no-owner \
  --schema=public --schema=supabase_migrations -d "$NEW_DB_URL" backup/database.dump

# 5. Danh sách bảng phát qua Realtime (màn hình chờ và trang tiếp nhận cần phần này).
psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -f backup/realtime.sql

# 6. Bucket hồ sơ nhân sự và quyền truy cập file.
pg_restore --data-only --no-owner --schema=storage --table=buckets -d "$NEW_DB_URL" backup/database.dump
pg_restore -l backup/database.dump | grep ' POLICY storage ' > storage-policies.list
pg_restore --no-owner -L storage-policies.list -d "$NEW_DB_URL" backup/database.dump

# 7. File hồ sơ nhân sự. Đích là ss:/// (gốc), không phải ss:///personnel-documents:
#    bucket đã có sẵn nên ghi tên bucket ở đích sẽ làm file bị lồng thêm một thư mục.
supabase link --project-ref <ref-dự-án-mới>
supabase storage cp -r backup/personnel-documents ss:/// --experimental
```

Kiểm tra quyền trước khi dùng. Lệnh này phải trả về 0:

```sh
psql "$NEW_DB_URL" -Atc "select count(*) from pg_proc where proname in ('issue_registration', 'revoke_staff_sessions') and has_function_privilege('anon', oid, 'execute')"
```

Sau đó:

- Deploy lại các edge function lên dự án mới.
- Đổi URL và khóa Supabase trong Cloudflare Pages và trong secrets của edge function.
- Cập nhật GitHub Secrets ở trên.

Ngày 22/12/2026, các bước database (1 đến 6) đã chạy thử trên PostgreSQL 16 với cấu trúc thật và
dữ liệu giả. Quy trình chưa được chạy với dữ liệu thật hoặc trên một dự án Supabase mới.
Nên làm thử một lần ngay sau khi có bản sao lưu đầu tiên, rồi mỗi quý một lần.
