"use client";

import { useRef, useState, type ReactNode } from "react";
import { currentProofUrl } from "@/lib/media-urls";

const imageExtension = /\.(?:jpe?g|jfif|png|webp|gif|avif|heic|heif|bmp|tiff?|ico|svg)$/i;
const mediaPath = /^(\/api\/v1\/(?:minhchung|avatar|file|web)\/)(stream|thumbnail)(?=\/|$)/i;

function proofPreviewSources(url: URL, thumbnail: boolean) {
  const original = url.href;
  const media = url.pathname.match(mediaPath);
  if (media) {
    const alternate = new URL(original);
    const isThumbnail = media[2].toLowerCase() === "thumbnail";
    alternate.pathname = url.pathname.replace(mediaPath, media[1] + (isThumbnail ? "stream" : "thumbnail"));
    const variants = thumbnail === isThumbnail ? [url, alternate] : [alternate, url];
    return [...new Set([...variants, ...variants.map(currentProofUrl)].map((source) => source.href))];
  }
  if (url.hostname === "lh3.googleusercontent.com") {
    const fullSize = new URL(original);
    fullSize.pathname = url.pathname.replace(/=(?:w\d+(?:-h\d+)?|s\d+)(?:-[a-z0-9-]+)?$/i, "");
    return [...new Set([original, fullSize.href])];
  }
  const transformed = original.replace(
    /^(https:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(?=v\d+\/)/,
    thumbnail ? "$1c_fill,w_160,h_160,f_auto,q_auto/" : "$1f_auto/",
  );
  return [...new Set([transformed, original])];
}

function ProofImage({ sources, label, thumbnail = false, fallback }: {
  sources: string[];
  label: string;
  thumbnail?: boolean;
  fallback: ReactNode;
}) {
  const [index, setIndex] = useState(0);
  const src = sources[index];
  if (!src) return fallback;

  return (
    <img
      key={src}
      src={src}
      alt={label}
      loading={thumbnail ? "lazy" : "eager"}
      onError={() => setIndex(index + 1)}
      className={thumbnail ? "h-full w-full object-cover" : "mx-auto max-h-[78dvh] max-w-full object-contain"}
    />
  );
}

export function proofUrls(value?: unknown) {
  if (typeof value !== "string" || !value.trim()) return [];
  return [...new Set(value.split(/\r?\n/).map(line => line.trim()).filter(Boolean))];
}

export function ProofLinks({ value, onRemove }: { value?: string; onRemove?: (url: string) => void | Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [selected, setSelected] = useState<{ url: URL; label: string } | null>(null);
  const [removingUrl, setRemovingUrl] = useState("");
  const urls = proofUrls(value).flatMap((url) => {
    try {
      const parsed = new URL(url);
      return parsed.protocol === "http:" || parsed.protocol === "https:" ? [{ url, parsed }] : [];
    } catch {
      return [];
    }
  });
  const selectedSources = selected ? proofPreviewSources(selected.url, false) : [];

  if (!urls.length) return null;
  return (
    <div className="my-1 flex flex-wrap items-center gap-2">
      {urls.map(({ url, parsed }, index) => {
        const label = `Minh chứng ${index + 1}`;
        const isImage = imageExtension.test(parsed.pathname)
          || parsed.hostname === "lh3.googleusercontent.com"
          || mediaPath.test(parsed.pathname);
        if (!isImage) {
          return <span key={url} className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-1">
            <a href={url} target="_blank" rel="noreferrer" className="text-xs font-bold text-blue-600 hover:underline">Xem tệp {index + 1}</a>
            {onRemove && <button type="button" disabled={removingUrl === url} onClick={async () => {
              setRemovingUrl(url);
              try { await onRemove(url); } finally { setRemovingUrl(""); }
            }} className="ml-1 rounded px-1 text-sm font-black text-red-500 hover:bg-red-100 disabled:opacity-50" aria-label={`Xóa tệp minh chứng ${index + 1}`}>{removingUrl === url ? "…" : "×"}</button>}
          </span>;
        }
        return (
          <span key={url} className="relative inline-block">
            <button type="button" aria-label={`Phóng to ảnh minh chứng ${index + 1}`} aria-haspopup="dialog"
              className="h-16 w-16 cursor-zoom-in overflow-hidden rounded-lg border border-slate-300 bg-slate-100 focus-visible:outline-2 focus-visible:outline-teal-700"
              onClick={() => {
                setSelected({ url: parsed, label });
                dialog.current?.showModal();
              }}>
              <ProofImage
                sources={proofPreviewSources(parsed, true)}
                label={label}
                thumbnail
                fallback={<span className="block px-1 text-xs font-bold text-teal-800">{label}</span>}
              />
            </button>
            {onRemove && <button type="button" disabled={removingUrl === url} onClick={async () => {
              setRemovingUrl(url);
              try { await onRemove(url); } finally { setRemovingUrl(""); }
            }} className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-red-500 text-sm font-black text-white shadow hover:bg-red-600 disabled:opacity-50" aria-label={`Xóa ảnh minh chứng ${index + 1}`}>{removingUrl === url ? "…" : "×"}</button>}
          </span>
        );
      })}
      <dialog ref={dialog} aria-label={selected?.label || "Ảnh minh chứng"}
        className="fixed inset-0 m-auto max-h-[95dvh] max-w-[95vw] rounded-xl bg-white p-3 text-slate-900 shadow-xl backdrop:bg-black/75"
        onClose={() => setSelected(null)}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        {selected && <div>
          <div className="mb-2 flex items-center justify-between gap-6 text-sm font-bold">
            <span>{selected.label}</span>
            <button type="button" onClick={() => dialog.current?.close()} className="rounded px-3 py-2 text-teal-800 hover:bg-slate-100">Đóng</button>
          </div>
          <ProofImage
            key={selected.url.href}
            sources={selectedSources}
            label={selected.label}
            fallback={<div className="space-y-2 px-2 py-3 text-sm text-slate-700">
              <p role="alert">Không tải được bản xem trước minh chứng.</p>
              <a href={currentProofUrl(new URL(selectedSources[0])).href} target="_blank" rel="noreferrer" className="font-bold text-teal-800 underline">
                Mở tệp minh chứng
              </a>
              {currentProofUrl(selected.url).href !== selected.url.href && (
                <a href={selectedSources[0]} target="_blank" rel="noreferrer" className="block font-bold text-teal-800 underline">
                  Mở liên kết gốc
                </a>
              )}
            </div>}
          />
        </div>}
      </dialog>
    </div>
  );
}
