import { currentProofUrl } from "./media-urls";

export type MediaStorageGroup = "minhchung" | "avatar" | "file" | "web";

const IMAGE_EXTENSION = /\.(?:avif|bmp|gif|heic|heif|ico|jpe?g|jfif|png|svg|tiff?|webp)$/i;
const AVATAR_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AVATAR_EXTENSION = /\.(?:jpe?g|png|webp)$/i;

function isImageFile(file: File) {
  return file.type.toLowerCase().startsWith("image/") || IMAGE_EXTENSION.test(file.name);
}

function normalizeMediaUrl(value: string, apiBase: string) {
  if (!value) return "";
  try {
    const parsed = new URL(value, `${apiBase}/`);
    // API self-host có thể trả localhost trong streamUrl; thay bằng host công khai.
    if (["localhost", "127.0.0.1"].includes(parsed.hostname)) {
      const base = new URL(apiBase);
      parsed.protocol = base.protocol;
      parsed.hostname = base.hostname;
      parsed.port = base.port;
    }
    return parsed.toString();
  } catch {
    return value;
  }
}

function resolveStorageGroup(file: File, requestedGroup: MediaStorageGroup): MediaStorageGroup {
  if (requestedGroup === "minhchung") return "minhchung";
  if (requestedGroup === "file") return "file";
  if (requestedGroup === "avatar") {
    const mimeType = file.type.toLowerCase();
    if (!(AVATAR_MIME_TYPES.has(mimeType) || (!mimeType && AVATAR_EXTENSION.test(file.name)))) {
      throw new Error("Ảnh đại diện chỉ chấp nhận tệp JPG, PNG hoặc WEBP.");
    }
    return "avatar";
  }

  // Nhóm web chỉ giữ ảnh; tệp không phải ảnh tự chuyển sang nhóm file.
  return isImageFile(file) ? "web" : "file";
}

const mediaErrors: Record<number, string> = {
  400: "Kiểm tra tên tệp, thư mục và dữ liệu gửi lên.",
  401: "Khóa truy cập Media bị thiếu hoặc không hợp lệ.",
  403: "Media từ chối truy cập. Cần kiểm tra quyền, dung lượng Drive và cấu hình CORS.",
  404: "Không tìm thấy tệp, thư mục hoặc đường dẫn API.",
  409: "Tên thư mục bị xung đột hoặc có nhiều mục cùng tên. Vui lòng báo quản trị viên kiểm tra.",
  413: "Dữ liệu vượt giới hạn. Mỗi tệp được phép tối đa 2 GiB.",
  415: "Định dạng tệp không được hỗ trợ. Ảnh đại diện cần dùng JPEG, PNG hoặc WEBP.",
  416: "Phạm vi dữ liệu yêu cầu không hợp lệ.",
  429: "Đã vượt hạn mức yêu cầu của Media hoặc Google Drive. Vui lòng thử lại sau.",
  500: "Máy chủ Media gặp lỗi nội bộ.",
  502: "Máy chủ Media gặp lỗi xác thực Google Drive. Vui lòng báo quản trị viên.",
  503: "Dịch vụ lưu trữ tạm thời gián đoạn hoặc quá thời gian chờ.",
  504: "Máy chủ trung gian đã hết thời gian chờ.",
};

function mediaError(stage: string, response: Response, detail: unknown) {
  const reason = mediaErrors[response.status] ?? "Yêu cầu gửi đến Media thất bại.";
  const info = typeof detail === "string" && detail.trim() && detail !== reason ? ` ${detail.trim()}` : "";
  return new Error(`${stage} (HTTP ${response.status}). ${reason}${info}`);
}

function duplicateFilename(name: string, suffix: number) {
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : "";
  return `${base} (${suffix})${extension}`;
}

export async function uploadMediaFile(file: File, group: MediaStorageGroup, folder = "", preferStream = false, mssv?: string) {
  const storageGroup = resolveStorageGroup(file, group);
  const apiBase = (process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_URL || "https://media.khanhduy.id.vn").replace(/\/$/, "");
  const apiKey = process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_KEY;
  if (!apiKey) throw new Error("Chưa cấu hình NEXT_PUBLIC_MEDIA_STORAGE_API_KEY cho upload trực tiếp.");

  let folderId = "";
  let folderCreationFailed = false;
  if (folder.trim()) {
    const folderResponse = await fetch(`${apiBase}/api/v1/${storageGroup}/create`, {
      method: "POST",
      headers: { "X-API-Key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({ folder: folder.trim() }),
    });
    const folderResult = await folderResponse.json().catch(() => null);
    if (folderResponse.ok && typeof folderResult?.folderId === "string" && folderResult.folderId.trim()) {
      folderId = folderResult.folderId;
    } else if (storageGroup === "minhchung" && folderResponse.status >= 500) {
      // The API can store proof files in the group's default folder when creation fails.
      folderCreationFailed = true;
    } else {
      if (folderResponse.ok) throw new Error("Media chưa trả về mã thư mục.");
      throw mediaError("Tạo thư mục", folderResponse, folderResult?.error);
    }
  }

  const query = folderId ? `?folderId=${encodeURIComponent(folderId)}` : "";
  const uploadUrl = `${apiBase}/api/v1/${storageGroup}/upload${query}`;
  const studentId = storageGroup === "minhchung" ? mssv?.trim() : undefined;
  if (storageGroup === "minhchung" && !studentId) throw new Error("Thiếu MSSV khi tải minh chứng lên.");

  let uploadFile = file;
  let response!: Response;
  let result: any;
  for (let attempt = 0; attempt <= 10; attempt += 1) {
    const body = new FormData();
    // The minhchung API watermarks the image with the student ID. Append MSSV
    // before file so multipart parsers receive it before processing the upload.
    if (studentId) body.append("MSSV", studentId);
    body.append("file", uploadFile);
    response = await fetch(uploadUrl, {
      method: "POST",
      headers: { "X-API-Key": apiKey },
      body,
    });
    result = await response.json().catch(() => null);
    if (response.status !== 409 || attempt === 10) break;
    // Media rejects duplicate names. Retry with "(1)", "(2)", ... before
    // surfacing the conflict to the user.
    uploadFile = new File([file], duplicateFilename(file.name, attempt + 1), {
      type: file.type,
      lastModified: file.lastModified,
    });
  }
  if (!response.ok) {
    const stage = folderCreationFailed ? "Tải vào thư mục minh chứng mặc định" : "Tải tệp";
    throw mediaError(stage, response, result?.error);
  }
  const thumbnailUrl = typeof result?.thumbnailUrl === "string" ? normalizeMediaUrl(result.thumbnailUrl.trim(), apiBase) : "";
  const streamUrl = typeof result?.streamUrl === "string" ? normalizeMediaUrl(result.streamUrl.trim(), apiBase) : "";
  const responseUrl = typeof result?.url === "string" ? normalizeMediaUrl(result.url.trim(), apiBase) : "";
  const displayUrl = preferStream
    ? (streamUrl || thumbnailUrl || responseUrl)
    : isImageFile(uploadFile) ? (thumbnailUrl || streamUrl || responseUrl) : (streamUrl || responseUrl);
  if (!displayUrl) throw new Error("Media chưa trả về đường dẫn tệp. Hãy kiểm tra trước khi tải lại.");
  return displayUrl;
}

export async function deleteMediaFile(url: string) {
  const apiBase = (process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_URL || "https://media.khanhduy.id.vn").replace(/\/$/, "");
  const apiKey = process.env.NEXT_PUBLIC_MEDIA_STORAGE_API_KEY;
  if (!apiKey) throw new Error("Chưa cấu hình NEXT_PUBLIC_MEDIA_STORAGE_API_KEY cho xóa tệp.");
  const parsed = currentProofUrl(new URL(url));
  const match = parsed.pathname.match(/^\/api\/v1\/(minhchung|avatar|file|web)\/(?:stream|thumbnail)\/([A-Za-z0-9_-]+)$/);
  const group = match?.[1] || parsed.pathname.match(/^\/api\/v1\/(minhchung|avatar|file|web)\/(?:stream|thumbnail)$/)?.[1];
  const fileId = match?.[2] || parsed.searchParams.get("id") || parsed.searchParams.get("fileId");
  if (parsed.hostname !== new URL(apiBase).hostname || !group || !fileId) throw new Error("URL Media không hợp lệ.");
  const response = await fetch(`${apiBase}/api/v1/${group}/delete?id=${encodeURIComponent(fileId)}`, {
    method: "DELETE", headers: { "X-API-Key": apiKey },
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) throw mediaError("Xóa tệp", response, result?.error);
  return true;
}
