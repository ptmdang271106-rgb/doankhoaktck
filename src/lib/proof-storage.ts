import { deleteCloudinaryProof } from "@/app/image-upload";

export type ProofStorage = "cloudinary" | "google-drive";

export async function uploadProofToGoogleDrive(file: File, folder?: string): Promise<string> {
  const body = new FormData();
  body.append("file", file);
  if (folder) body.append("folder", folder);

  const response = await fetch("/api/proof-storage/google-drive", {
    method: "POST",
    body,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.url !== "string") {
    throw new Error(result?.error || "Không tải được minh chứng lên Google Drive.");
  }
  return result.url;
}

export async function deleteProofFromStorage(url: unknown): Promise<boolean> {
  if (typeof url !== "string" || !url.trim()) return false;
  const normalizedUrl = url.trim();

  if (/^https:\/\/res\.cloudinary\.com\//i.test(normalizedUrl)) {
    const result = await deleteCloudinaryProof(normalizedUrl);
    if ("error" in result) throw new Error(result.error);
    return !("skipped" in result);
  }

  if (/\/api\/v1\/minhchung\/stream\/[A-Za-z0-9_-]+(?:[?#]|$)/.test(normalizedUrl)) {
    const response = await fetch("/api/proof-storage/google-drive", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: normalizedUrl }),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) throw new Error(result?.error || "Không xóa được tệp trên Google Drive.");
    return true;
  }

  return false;
}
