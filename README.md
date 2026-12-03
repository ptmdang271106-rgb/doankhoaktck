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
