This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

Điền `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` và `CLOUDINARY_API_SECRET` trong `.env` theo [.env.example](.env.example). Máy chủ ký từng lượt tải ảnh cho người dùng đã đăng nhập. Khi triển khai, đặt ba biến này trong môi trường máy chủ.

## Upload Media trực tiếp

Các hàm `uploadMediaFile` gọi thẳng `https://media.khanhduy.id.vn/api/v1/.../upload`,
không gửi file qua `/api/media-storage` của Next/Vercel. Cấu hình khi build:

```env
NEXT_PUBLIC_MEDIA_STORAGE_API_URL=https://media.khanhduy.id.vn
NEXT_PUBLIC_MEDIA_STORAGE_API_KEY=<khóa upload riêng, không dùng khóa admin>
```

Ảnh được gửi bằng `multipart/form-data` từ `File` gốc. Ứng dụng không resize, không đổi
định dạng và không nén lại; kích thước/độ phân giải ảnh được giữ nguyên. Không đặt
`Content-Type` thủ công để trình duyệt tự tạo boundary multipart.

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Quản lý chi đoàn và duyệt điểm rèn luyện

1. Chạy `supabase/drl_branch_workflow.sql` trên cơ sở dữ liệu Supabase. Migration sử dụng các bảng `students`, `branch_officers`, `drl_semesters`, `drl_submissions`, `proofs`, `events` và `site_settings` hiện có.
2. Đặt `SUPABASE_SERVICE_ROLE_KEY` trong biến môi trường phía máy chủ và triển khai ứng dụng cùng phiên bản migration. Cán bộ và quản trị viên đăng nhập lại sau khi triển khai.
3. Vào **Quản lý chi đoàn** hoặc **Cán bộ chi đoàn**, chọn chi đoàn và gán Bí thư cho tài khoản phụ trách. Tài khoản cán bộ hiện có được xếp cấp Ủy viên khi nâng cấp. Mỗi chi đoàn có tối đa một Bí thư. Chỉ quản trị viên cao nhất được tạo tài khoản cán bộ. Bí thư được sửa và xóa tài khoản Phó Bí thư và Ủy viên. Phó Bí thư được sửa và xóa tài khoản Ủy viên trong cùng chi đoàn. Vào **Cán bộ chi đoàn → Tài khoản BTV Đoàn khoa → Thêm tài khoản** để cấp tài khoản duyệt điểm. Tài khoản BTV đăng nhập bằng mục Quản trị và được chuyển tới `/admin/btv`.

Hạn ngày được tính đến hết ngày theo giờ Việt Nam. Cán bộ có thể chấm phiếu đã nộp từ khi học kỳ bắt đầu đến hết 48 giờ sau khi khóa cổng toàn khoa. Bí thư có thể gửi bảng điểm toàn bộ chi đoàn sau khi chấm hết các phiếu đã nộp. Đoàn viên chưa nộp tự động được ghi 0 điểm ở mọi tiêu chí. Khi gửi, cổng nộp phiếu của riêng chi đoàn và học kỳ đó khóa ngay. Trong mục **Duyệt ĐRL**, BTV thấy các chi đoàn đã gửi và có thể duyệt từng đoàn viên hoặc duyệt cả lớp. Điểm được công bố theo từng lượt duyệt. Khi tất cả phiếu trong bảng đã được duyệt, cán bộ chi đoàn có thể xuất Excel.

Quản trị viên cao nhất có thể thêm và xóa chi đoàn ngay trong danh sách. Nếu chi đoàn còn tài khoản cán bộ, quản trị viên có thể xác nhận để xóa các tài khoản đó cùng chi đoàn. Chi đoàn có đoàn viên hoặc lịch sử điểm rèn luyện, điểm danh được giữ lại. Nếu đã triển khai trước đó, chạy lại `supabase/drl_branch_workflow.sql` để cập nhật chức năng xóa.

Tài khoản BTV có mục **Quản lý đoàn viên** để xem, tìm, thêm và sửa hồ sơ theo chi đoàn. Có thể xóa hồ sơ chưa có minh chứng hoặc dữ liệu điểm.
