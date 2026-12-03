"use client";

import { useEffect, useRef, useState } from "react";

export function proofUrls(value?: unknown) {
  if (typeof value !== "string" || !value.trim()) return [];
  return [...new Set(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
}

export function ProofLinks({ value, onRemove }: { value?: string; onRemove?: (url: string) => void | Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<{ url: string; label: string } | null>(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState("");
  const [failed, setFailed] = useState(false);
  const [removingUrl, setRemovingUrl] = useState("");
  const urls = proofUrls(value || "").filter(url => /^https?:\/\//i.test(url));
  const [detectedImages, setDetectedImages] = useState<Set<string>>(new Set());

  useEffect(() => {
    const unknownDriveUrls = urls.filter((url) =>
      /(?:\/api\/v1\/(?:minhchung|avatar|file|web)\/(?:stream|thumbnail)(?:\/|\?)|lh3\.googleusercontent\.com\/)/i.test(url)
      && !/\.(?:jpe?g|jfif|png|webp|gif|avif|heic|heif|bmp|tiff?|ico|svg)(?:[?#]|$)/i.test(url),
    );
    if (!unknownDriveUrls.length) return;
    const controller = new AbortController();
    Promise.all(unknownDriveUrls.map(async (url) => {
      try {
        const response = await fetch(url, { method: "HEAD", signal: controller.signal });
        return response.ok && response.headers.get("content-type")?.startsWith("image/") ? url : "";
      } catch {
        return "";
      }
    })).then((imageUrls) => {
      if (!controller.signal.aborted) setDetectedImages(new Set(imageUrls.filter(Boolean)));
    });
    return () => controller.abort();
  }, [value]);

  if (!urls.length) return null;
  return (
    <div className="my-1 flex flex-wrap items-center gap-2">
      {urls.map((url, index) => {
        const label = `Minh chứng ${index + 1}`;
        const isImage = /\.(?:jpe?g|jfif|png|webp|gif|avif|heic|heif|bmp|tiff?|ico|svg)(?:[?#]|$)/i.test(url)
          || /lh3\.googleusercontent\.com\//i.test(url)
          || /\/api\/v1\/(?:minhchung|avatar|file|web)\/(?:stream|thumbnail)(?:\/|\?)/i.test(url)
          || detectedImages.has(url);
        if (!isImage) {
          return <span key={url} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1">
            <a href={url} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-600 hover:underline">Xem tệp {index + 1}</a>
            {onRemove && <button type="button" disabled={removingUrl === url} onClick={async () => {
              setRemovingUrl(url);
              try { await onRemove(url); } finally { setRemovingUrl(""); }
            }} className="ml-1 rounded px-1 text-sm font-black text-red-500 hover:bg-red-100 disabled:opacity-50" aria-label={`Xóa tệp minh chứng ${index + 1}`}>{removingUrl === url ? "…" : "×"}</button>}
          </span>;
        }
        const thumbnail = url.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, "$1c_fill,w_160,h_160,f_auto,q_auto/");
        return (
          <span key={url} className="relative inline-block">
            <button type="button" aria-label={`Phóng to ảnh minh chứng ${index + 1}`} aria-haspopup="dialog"
              className="h-16 w-16 cursor-zoom-in overflow-hidden rounded-lg border border-slate-300 bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-700"
              onClick={() => {
                setSelected({ url, label });
                setSelectedImageUrl(url);
                setFailed(false);
                dialog.current?.showModal();
              }}>
              <img src={thumbnail} alt={label} loading="lazy" className="h-full w-full object-cover" />
            </button>
            {onRemove && <button type="button" disabled={removingUrl === url} onClick={async () => {
              setRemovingUrl(url);
              try { await onRemove(url); } finally { setRemovingUrl(""); }
            }} className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-red-500 text-sm font-black text-white shadow hover:bg-red-600 disabled:opacity-50" aria-label={`Xóa ảnh minh chứng ${index + 1}`}>{removingUrl === url ? "…" : "×"}</button>}
          </span>
        );
      })}
      <dialog ref={dialog} aria-label={selected?.label || "Ảnh minh chứng"}
        className="fixed inset-0 m-auto max-h-[95dvh] max-w-[95vw] rounded-xl bg-white p-3 shadow-xl backdrop:bg-black/75"
        onClose={() => setSelected(null)}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        {selected && <div>
          <div className="mb-2 flex items-center justify-between gap-6 text-sm font-bold">
            <span>{selected.label}</span>
            <button type="button" onClick={() => dialog.current?.close()} className="rounded px-3 py-2 text-teal-800 hover:bg-slate-100">Đóng</button>
          </div>
          {failed ? <p role="alert">Không thể hiển thị ảnh này.</p> :
            <img src={selectedImageUrl.replace(/^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/, "$1f_auto/")} alt={selected.label} onError={() => {
              const fallback = selectedImageUrl
                .replace(/\/api\/v1\/(minhchung|avatar|file|web)\/thumbnail\//i, "/api/v1/$1/stream/")
                .replace(/=w\d+(?:-h\d+)?(?:[&#].*)?$/i, "");
              if (fallback && fallback !== selectedImageUrl) setSelectedImageUrl(fallback);
              else setFailed(true);
            }} className="mx-auto max-h-[78dvh] max-w-full object-contain" />}
        </div>}
      </dialog>
    </div>
  );
}
