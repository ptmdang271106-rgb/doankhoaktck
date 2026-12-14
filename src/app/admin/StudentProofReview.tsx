"use client";

import { ProofLinks, proofUrls } from "@/components/ProofLinks";
import { drlFormProofSource, isDrlFormAttachment, isEventAttendanceProof, scoredProofSource } from "@/lib/drl-proof-scores";

type StudentProof = {
  id: string;
  title: string;
  category_code?: string;
  points?: number;
  source?: string;
  image?: string;
  status?: string;
};

export function CriterionEvidence({ proofs, attached, canReview = false, onToggle, onRemove }: {
  proofs: StudentProof[];
  attached?: string;
  canReview?: boolean;
  onToggle?: (proof: StudentProof) => void;
  onRemove?: (proof: StudentProof) => void;
}) {
  const summaryProofs = proofs.filter((proof) => !isDrlFormAttachment(proof));
  const links = proofUrls([attached, ...proofs.map((proof) => proof.image)].filter(Boolean).join("\n")).join("\n");
  if (!summaryProofs.length && !links) return null;

  return (
    <div className="mt-2 space-y-1">
      {summaryProofs.map((proof) => {
        const approved = proof.status === "Đã duyệt";
        const autoCounted = proof.source === scoredProofSource || isEventAttendanceProof(proof.source);
        return (
          <div key={proof.id} className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-700">
            <span className="font-semibold">{proof.title}</span>
            {Number(proof.points) > 0 && (
              <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[10px] font-bold text-[#004A52]">
                +{proof.points} đ
              </span>
            )}
            {autoCounted ? (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                Tự động cộng điểm
              </span>
            ) : canReview && onToggle ? (
              <button
                type="button"
                aria-pressed={approved}
                aria-label={`${approved ? "Bỏ duyệt" : "Duyệt"} minh chứng ${proof.title}`}
                onClick={() => onToggle(proof)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold transition ${approved
                  ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                  : "bg-amber-100 text-amber-900 hover:bg-amber-200"}`}
              >
                {proof.status || "Chờ duyệt"}
              </button>
            ) : (
              <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                approved ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"
              }`}>
                {proof.status || "Chờ duyệt"}
              </span>
            )}
            {canReview && onRemove && (
              <button
                type="button"
                aria-label={`Xóa minh chứng ${proof.title}`}
                onClick={() => onRemove(proof)}
                className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-red-800 hover:bg-red-50"
              >
                Xóa
              </button>
            )}
          </div>
        );
      })}
      {links && <ProofLinks value={links} />}
    </div>
  );
}

export default function StudentProofReview({ proofs, canReview, onToggle, onRemove }: {
  proofs: StudentProof[];
  canReview: boolean;
  onToggle: (proof: StudentProof) => void;
  onRemove: (proof: StudentProof) => void;
}) {
  return (
    <section aria-label="Minh chứng sinh viên nộp">
      <h3 className="mb-2 text-xs font-bold uppercase text-slate-700">Minh chứng sinh viên nộp ({proofs.length})</h3>
      {proofs.length ? (
        <ul className="space-y-2 rounded-xl md:max-h-[min(55dvh,32rem)] md:overflow-y-auto md:pr-1" tabIndex={0} aria-label="Danh sách minh chứng">
          {proofs.map((proof) => {
            const approved = proof.status === "Đã duyệt";
            const autoCounted = proof.source === scoredProofSource || isEventAttendanceProof(proof.source);
            return (
              <li key={proof.id} className="grid min-w-0 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs md:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <p className="font-bold leading-relaxed text-slate-800">{proof.title}</p>
                  <p className="mt-1 text-slate-600">
                    {proof.category_code}{proof.source !== drlFormProofSource && ` (+${proof.points ?? 0} đ)`}
                  </p>
                </div>
                {proof.image && (
                  <div className="min-w-0 md:col-start-1">
                    <ProofLinks value={proof.image} />
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-2 md:col-start-2 md:row-start-1 md:self-start md:border-0 md:pt-0">
                  {autoCounted ? (
                    <span className="min-h-11 shrink-0 whitespace-nowrap rounded-lg bg-emerald-50 px-3 py-3 font-bold text-emerald-700">
                      Tự động cộng điểm
                    </span>
                  ) : (
                    <button
                      type="button" disabled={!canReview} onClick={() => onToggle(proof)}
                      className={`min-h-11 shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 font-bold transition disabled:cursor-default ${approved
                        ? "bg-emerald-100 text-emerald-800 enabled:hover:bg-emerald-200"
                        : "bg-amber-100 text-amber-900 enabled:hover:bg-amber-200"}`}
                    >
                      {proof.status || "Chờ duyệt"}
                    </button>
                  )}
                  {canReview && (
                    <button type="button" onClick={() => onRemove(proof)} aria-label={`Xóa minh chứng ${proof.title}`}
                      className="min-h-11 min-w-11 shrink-0 whitespace-nowrap rounded-lg border border-red-200 bg-white px-3 font-bold text-red-800 hover:bg-red-50">
                      Xóa
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-slate-600">Sinh viên chưa nộp minh chứng nào trong học kỳ này.</p>
      )}
    </section>
  );
}
