import type { ReactNode } from "react";

export type Notice = { type: "success" | "error"; title: string; message: string };

export default function SiteNotice({ notice, onClose, children }: {
  notice: Notice; onClose: () => void; children?: ReactNode;
}) {
  return (
    <div role="status" aria-live="polite" className="fixed right-3 top-3 z-[90] w-[calc(100%-1.5rem)] max-w-md sm:right-5 sm:top-5">
      <div className={`overflow-hidden rounded-2xl border bg-white shadow-2xl ${notice.type === "success" ? "border-emerald-200" : "border-red-200"}`}>
        <div className="flex items-start gap-3 p-4">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${notice.type === "success" ? "bg-emerald-100 text-emerald-600" : "bg-red-100 text-red-600"}`}>
            {notice.type === "success" ? (
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d="m5 12 4 4L19 6" /></svg>
            ) : (
              <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path strokeLinecap="round" d="M12 8v5m0 3h.01" /><circle cx="12" cy="12" r="9" /></svg>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h3 className={`text-sm font-black ${notice.type === "success" ? "text-emerald-800" : "text-red-800"}`}>{notice.title}</h3>
            <p className="mt-1 whitespace-pre-line [overflow-wrap:anywhere] text-xs leading-5 text-slate-600">{notice.message}</p>
            {children}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng thông báo" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700">×</button>
        </div>
        <div className={`h-1 ${notice.type === "success" ? "bg-emerald-500" : "bg-red-500"}`} />
      </div>
    </div>
  );
}
