import { criterionCode, DRL_SECTIONS_FULL } from "@/lib/drl-criteria";
import { getDRLScoreSummary, readDrlScore } from "@/lib/drl-status";
import type { Notes } from "@/lib/drl-feedback";
import { ProofLinks } from "@/components/ProofLinks";

export type ResultFields = {
  branch_scores_detail?: Record<string, unknown> | null;
  branchNotes?: Notes;
  facultyNotes?: Notes;
  overrides?: Record<string, number>;
  facultyRejected?: string[];
  proofs_detail?: Record<string, string> | null;
};

type Result = ResultFields & NonNullable<Parameters<typeof getDRLScoreSummary>[0]> & {
  scores_detail: Record<string, number> | null;
};

function ScoreCell({ value, rejected = false }: { value: number | null; rejected?: boolean }) {
  return (
    <td className={`px-1 py-2 text-center font-bold tabular-nums ${rejected ? "bg-red-100 text-red-800" : value === null ? "text-slate-400" : "text-[#004A52]"}`}>
      {value ?? "—"}
      {rejected && <span className="mt-1 block text-[10px] font-semibold leading-tight">Không duyệt</span>}
    </td>
  );
}

export default function ResultDetails({ submission }: { submission: Result | null }) {
  const summary = getDRLScoreSummary(submission);
  const graded = summary.branchScore !== null;
  const published = summary.finalScore !== null && submission?.overrides !== undefined;
  const branch = submission?.branch_scores_detail;
  const rejected = new Set(Array.isArray(branch?.__rejected) ? branch.__rejected : []);
  const branchNotes = Object.entries(submission?.branchNotes ?? {}).filter(([, text]) => Boolean(text));
  return (
    <section className="space-y-3 pt-2 text-left">
      {branchNotes.length > 0 && (
        <div className="rounded-xl border border-orange-100 bg-orange-50 p-3 text-xs leading-5 text-[#7C3515]">
          <strong>Ghi chú của cán bộ chi đoàn</strong>
          <div className="mt-1 space-y-1">
            {branchNotes.map(([id, text]) => <p key={id}><strong>{criterionCode(id)}: </strong>{text}</p>)}
          </div>
        </div>
      )}
      {published && submission?.facultyNotes?.general && (
        <div className="rounded-xl border border-teal-100 bg-teal-50 p-3 text-xs leading-5 text-[#004A52]">
          <strong>Ghi chú chung của BTV Đoàn khoa</strong>
          <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{submission.facultyNotes.general}</p>
        </div>
      )}
      <h3 className="text-sm font-bold text-[#004A52]">Điểm theo từng tiêu chí</h3>
      <p className="text-xs leading-5 text-slate-600">Dấu — là chưa có điểm. Ô màu đỏ là mục không được duyệt.</p>
      {DRL_SECTIONS_FULL.map((section) => (
        <div key={section.id} className="overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full table-fixed text-xs">
            <caption className="bg-[#004A52] px-3 py-2.5 text-left font-bold leading-5 text-white">
              {section.title} · Tối đa {section.maxPoints} đ
            </caption>
            <thead className="bg-slate-100 text-center text-slate-700">
              <tr>
                <th scope="col" className="hidden w-[38%] p-2 text-left md:table-cell">Tiêu chí</th>
                {["Tự chấm", "Lớp chấm", "BTV chấm"].map((label) => (
                  <th scope="col" key={label} className="w-[19%] px-1 py-2 md:w-[10%]">{label}</th>
                ))}
                <th scope="col" className="w-[14%] px-2 py-2 text-left">Minh chứng</th>
                <th scope="col" className="px-2 py-2 text-left">Ghi chú lớp chấm</th>
                <th scope="col" className="px-2 py-2 text-left">Ghi chú BTV</th>
              </tr>
            </thead>
            {section.items.map((item) => {
              const id = item.id;
              const title = `${criterionCode(id)} · ${item.title}`;
              const self = summary.submitted ? readDrlScore(submission?.scores_detail?.[id], item.allowDeduction) : null;
              const grade = graded ? readDrlScore(branch?.[id], item.allowDeduction) : null;
              const final = published ? submission?.overrides?.[id] ?? grade : null;
              const classDenied = graded && (rejected.has(id) || (grade === 0 && self !== null && self > 0));
              const facultyDenied = published && (submission?.facultyRejected?.includes(id) || (final === 0 && grade !== null && grade > 0));
              const classNote = submission?.branchNotes?.[id];
              const proofLinks = submission?.proofs_detail?.[id] ?? "";
              const facultyNote = published && submission?.facultyNotes?.[id];
              // Zero is the empty/default value in a submitted form. Highlight
              // only an actual score (including negative deductions) or a note.
              const hasScore = [self, grade, final].some((value) => value !== null && value !== 0);
              const hasNote = Boolean(classNote || facultyNote);
              const highlighted = hasScore || hasNote;
              return (
                <tbody key={id} className="border-t border-slate-200">
                  <tr className="md:hidden"><th scope="rowgroup" colSpan={7} className={`${highlighted ? "bg-teal-100/80" : "bg-slate-50"} px-2 py-2 text-left font-semibold leading-5 text-slate-800`}>{title}</th></tr>
                  <tr className={`divide-x divide-slate-100 ${highlighted ? "bg-[#DDF7EF]" : "bg-white"}`}>
                    <th scope="row" className="hidden p-3 text-left font-medium leading-5 text-slate-800 md:table-cell">{title}</th>
                    <ScoreCell value={self} />
                    <ScoreCell value={grade} rejected={classDenied} />
                    <ScoreCell value={final} rejected={facultyDenied} />
                    <td className="align-top px-2 py-2 text-left">{proofLinks ? <ProofLinks value={proofLinks} /> : <span className="text-slate-400">—</span>}</td>
                    <td className="whitespace-pre-wrap p-2 text-left leading-5 text-slate-700 [overflow-wrap:anywhere]">{classNote || "—"}</td>
                    <td className="whitespace-pre-wrap p-2 text-left leading-5 text-slate-700 [overflow-wrap:anywhere]">{facultyNote || "—"}</td>
                  </tr>
                </tbody>
              );
            })}
          </table>
        </div>
      ))}
    </section>
  );
}
