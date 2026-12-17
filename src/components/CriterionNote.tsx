export default function CriterionNote({ label, value, disabled, onChange }: {
  label: string; value: string; disabled: boolean; onChange?: (text: string) => void;
}) {
  if (!onChange) return value ? <p className="mt-2 whitespace-pre-wrap text-xs text-slate-700 [overflow-wrap:anywhere]">Ghi chú: {value}</p> : null;
  return <textarea rows={1} maxLength={500} aria-label={label} placeholder="Ghi chú" disabled={disabled}
    value={value} onChange={(event) => onChange(event.target.value)}
    className="mt-2 block min-h-10 w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white px-2 py-2 text-xs font-normal text-slate-800 focus:border-teal-600" />;
}
