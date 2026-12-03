import { NextResponse } from "next/server";

export const runtime = "nodejs";

const MEBIBYTE = 1024 * 1024;

function getMaximumFileSize() {
  const configured = Number(process.env.GOOGLE_DRIVE_STORAGE_MAX_FILE_MB || 25);
  const maximumMb = Number.isFinite(configured) && configured > 0 ? configured : 25;
  return { maximumMb, maximumBytes: maximumMb * MEBIBYTE };
}

async function readApiResponse(response: Response) {
  const raw = await response.text();
  if (!raw) return null;

  try {
    return JSON.parse(raw);
  } catch {
    return { error: raw.slice(0, 500) };
  }
}

function safeFolderPath(value: string) {
  return value
    .split("/")
    .map((part) => part.trim().replace(/[\\\x00-\x1f]/g, "-").replace(/^\.+$|[<>:"|?*]/g, "-"))
    .filter(Boolean)
    .slice(0, 10)
    .join("/");
}

export async function POST(request: Request) {
  try {
    const apiKey = process.env.GOOGLE_DRIVE_STORAGE_API_KEY;
    const apiBase = (process.env.GOOGLE_DRIVE_STORAGE_API_URL || "http://media.khanhduy.id.vn").replace(/\/$/, "");
    if (!apiKey) {
      return NextResponse.json({ error: "Chưa cấu hình GOOGLE_DRIVE_STORAGE_API_KEY." }, { status: 503 });
    }

    const incoming = await request.formData();
    const file = incoming.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "Không tìm thấy tệp minh chứng hợp lệ." }, { status: 400 });
    }

    const { maximumMb, maximumBytes } = getMaximumFileSize();
    if (file.size > maximumBytes) {
      return NextResponse.json(
        {
          error: `Tệp có dung lượng ${(file.size / MEBIBYTE).toFixed(1)} MiB, vượt giới hạn ${maximumMb} MiB của kho Drive. Hãy chọn tệp nhỏ hơn hoặc cấu hình GOOGLE_DRIVE_STORAGE_API_KEY bằng khóa quản trị và tăng GOOGLE_DRIVE_STORAGE_MAX_FILE_MB.`,
          code: "FILE_TOO_LARGE",
          maximumMb,
        },
        { status: 413 },
      );
    }

    const folder = safeFolderPath(String(incoming.get("folder") || ""));
    let folderId = "";
    if (folder) {
      const createResponse = await fetch(`${apiBase}/api/v1/minhchung/create`, {
        method: "POST",
        headers: {
          "X-API-Key": apiKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ folder }),
        cache: "no-store",
      });
      const created = await readApiResponse(createResponse);
      if (!createResponse.ok || typeof created?.folderId !== "string") {
        return NextResponse.json({ error: created?.error || "Không tạo được thư mục minh chứng." }, { status: createResponse.status || 502 });
      }
      folderId = created.folderId;
    }

    const extension = file.name.match(/\.[^.]+$/)?.[0] || "";
    const baseName = file.name.replace(/\.[^.]+$/, "").replace(/[^\p{L}\p{N}._-]+/gu, "-").slice(0, 80) || "minh-chung";
    const uniqueName = `${baseName}-${Date.now()}${extension}`;
    const uploadBody = new FormData();
    uploadBody.append("file", file, uniqueName);
    const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
    const uploadResponse = await fetch(`${apiBase}/api/v1/minhchung/upload${query}`, {
      method: "POST",
      headers: { "X-API-Key": apiKey },
      body: uploadBody,
      cache: "no-store",
    });
    const uploaded = await readApiResponse(uploadResponse);
    const fileId = uploaded?.id || uploaded?.fileId || uploaded?.data?.id || uploaded?.data?.fileId;
    const streamUrl = uploaded?.streamUrl
      || uploaded?.data?.streamUrl
      || (typeof fileId === "string" ? `${apiBase}/api/v1/minhchung/stream/${encodeURIComponent(fileId)}` : null);
    if (!uploadResponse.ok || typeof streamUrl !== "string") {
      const error = uploadResponse.status === 413
        ? uploaded?.error || `Tệp vượt giới hạn của Google Drive Storage. Khóa thường chỉ hỗ trợ tối đa 25 MiB; hãy dùng khóa quản trị nếu cần tải tệp lớn hơn.`
        : uploaded?.error || `Google Drive Storage trả lỗi HTTP ${uploadResponse.status}.`;
      return NextResponse.json(
        { error, code: uploadResponse.status === 413 ? "FILE_TOO_LARGE" : "DRIVE_UPLOAD_FAILED" },
        { status: uploadResponse.status || 502 },
      );
    }

    return NextResponse.json({
      url: streamUrl,
      storage: "google-drive",
      id: fileId || null,
      name: uploaded.name || uploaded.fileName || uniqueName,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Không kết nối được Google Drive Storage API." },
      { status: 502 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const apiKey = process.env.GOOGLE_DRIVE_STORAGE_API_KEY;
    const apiBase = (process.env.GOOGLE_DRIVE_STORAGE_API_URL || "http://media.khanhduy.id.vn").replace(/\/$/, "");
    if (!apiKey) return NextResponse.json({ error: "Chưa cấu hình GOOGLE_DRIVE_STORAGE_API_KEY." }, { status: 503 });

    const body = await request.json().catch(() => null);
    const rawUrl = typeof body?.url === "string" ? body.url : "";
    const parsed = new URL(rawUrl);
    const expected = new URL(apiBase);
    const match = parsed.pathname.match(/^\/api\/v1\/minhchung\/stream\/([A-Za-z0-9_-]{10,})$/);
    if (parsed.hostname !== expected.hostname || !match) {
      return NextResponse.json({ error: "Đường dẫn không thuộc kho minh chứng Google Drive." }, { status: 400 });
    }

    const response = await fetch(`${apiBase}/api/v1/minhchung/delete?id=${encodeURIComponent(match[1])}`, {
      method: "DELETE",
      headers: { "X-API-Key": apiKey },
      cache: "no-store",
    });
    const result = await readApiResponse(response);
    if (!response.ok) {
      return NextResponse.json({ error: result?.error || `Google Drive Storage trả lỗi HTTP ${response.status}.` }, { status: response.status || 502 });
    }
    return NextResponse.json({ success: true, deleted: true });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Không xóa được tệp Google Drive." },
      { status: 400 },
    );
  }
}
