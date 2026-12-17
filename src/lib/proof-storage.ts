import { deleteCloudinaryProof } from "@/app/image-upload";
import { deleteMediaFile, uploadMediaFile } from "@/lib/media-storage";

export async function uploadProofToGoogleDrive(file: File, folder: string | undefined, mssv: string): Promise<string> {
  return uploadMediaFile(file, "minhchung", folder, true, mssv);
}

export async function deleteProofFromStorage(url: unknown): Promise<boolean> {
  if (typeof url !== "string" || !url.trim()) return false;
  const normalizedUrl = url.trim();

  if (/^https:\/\/res\.cloudinary\.com\//i.test(normalizedUrl)) {
    const result = await deleteCloudinaryProof(normalizedUrl);
    if ("error" in result) throw new Error(result.error);
    return !("skipped" in result);
  }

  if (/\/api\/v1\/(?:minhchung|avatar|file|web)\/(?:stream|thumbnail)(?:\/[A-Za-z0-9_-]+|\?(?:[^#]*&)?(?:id|fileId)=[A-Za-z0-9_-]+)(?:[?#]|$)/.test(normalizedUrl)) {
    return deleteMediaFile(normalizedUrl);
  }

  return false;
}
