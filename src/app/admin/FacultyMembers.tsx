"use client";

import { useEffect, useState } from "react";
import { searchStudents } from "@/lib/student-search";
import { addFacultyMember, deleteBranchMember, listFacultyMembers, updateBranchMember } from "./branch-actions";

type Profile = Parameters<typeof addFacultyMember>[1];
type Roster = NonNullable<Awaited<ReturnType<typeof listFacultyMembers>>["data"]>;
const emptyProfile: Profile = {
  full_name: "", student_class: "", birth_place: "", union_date: "",
  party_date: "", so_doan: "Chưa nộp", chua_ket_nap_doan: false,
};

export default function FacultyMembers() {
  const [roster, setRoster] = useState<Roster>();
  const [branch, setBranch] = useState("");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<{ mssv: string; profile: Profile; editing: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    listFacultyMembers().then((result) => {
      if (!active) return;
      setRoster(result.data);
      setError(result.error || "");
    }).catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  const selectedBranch = roster?.branches.includes(branch) ? branch : roster?.branches[0] || "";
  const members = searchStudents(
    roster?.members.filter((member) => member.student_class?.trim() === selectedBranch) ?? [], search
  );
  const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";

  async function mutate(action: () => Promise<{ error?: string | { message: string } | null }>, destination = selectedBranch) {
    setBusy(true);
    setError("");
    try {
      const { error: failure } = await action();
      if (failure) {
        setError(typeof failure === "string" ? failure : failure.message);
        return;
      }
      setForm(null);
      const refreshed = await listFacultyMembers();
      if (refreshed.data) {
        setRoster(refreshed.data);
        setBranch(destination);
        setSearch("");
      }
      setError(refreshed.error || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật danh sách đoàn viên.");
    } finally {
      setBusy(false);
    }
  }

  function edit(member: Roster["members"][number]) {
    setError("");
    setForm({
      mssv: member.mssv,
      editing: true,
      profile: {
        full_name: member.full_name || "",
        student_class: member.student_class?.trim() || selectedBranch,
        birth_place: member.birth_place || "",
        union_date: member.union_date || "",
        party_date: member.party_date || "",
        so_doan: member.so_doan || "Chưa nộp",
        chua_ket_nap_doan: Boolean(member.chua_ket_nap_doan),
      },
    });
  }

  function changeProfile<K extends keyof Profile>(key: K, value: Profile[K]) {
    setForm((current) => current ? { ...current, profile: { ...current.profile, [key]: value } } : current);
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-40 text-xs font-bold text-[#004A52]">
          Chi đoàn
          <select value={selectedBranch} disabled={busy || !roster?.branches.length} className={fieldClass} onChange={(event) => {
            setBranch(event.target.value);
            setForm(null);
            setError("");
          }}>
            {roster?.branches.length ? roster.branches.map((name) => <option key={name} value={name}>{name}</option>)
              : <option value="">Chưa có chi đoàn</option>}
          </select>
        </label>
        <label className="min-w-40 flex-1 text-xs font-bold text-[#004A52]">
          Tìm đoàn viên
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Họ tên hoặc MSSV" className={fieldClass} />
        </label>
        <button type="button" disabled={busy || !selectedBranch} onClick={() => {
          setError("");
          setForm({ mssv: "", editing: false, profile: { ...emptyProfile, student_class: selectedBranch } });
        }} className="rounded-lg bg-[#007A87] px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Thêm đoàn viên</button>
      </div>

      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!roster && !error && <p role="status" className="text-xs text-slate-500">Đang tải danh sách đoàn viên.</p>}

      {form && (
        <form className="grid gap-3 rounded-xl border border-teal-200 bg-teal-50/40 p-4 sm:grid-cols-2" onSubmit={(event) => {
          event.preventDefault();
          const save = () => form.editing
            ? updateBranchMember(form.mssv, form.profile)
            : addFacultyMember(form.mssv, form.profile);
          void mutate(save, form.profile.student_class);
        }}>
          <label className="text-xs font-semibold">MSSV
            <input value={form.mssv} required minLength={4} readOnly={form.editing} onChange={(event) => setForm({ ...form, mssv: event.target.value })} className={fieldClass} />
          </label>
          <label className="text-xs font-semibold">Họ tên
            <input value={form.profile.full_name} required onChange={(event) => changeProfile("full_name", event.target.value)} className={fieldClass} />
          </label>
          <label className="text-xs font-semibold">Chi đoàn
            <select value={form.profile.student_class} required onChange={(event) => changeProfile("student_class", event.target.value)} className={fieldClass}>
              {roster?.branches.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </label>
          <label className="text-xs font-semibold">Nơi sinh
            <input value={form.profile.birth_place} onChange={(event) => changeProfile("birth_place", event.target.value)} className={fieldClass} />
          </label>
          <label className="text-xs font-semibold">Ngày vào Đoàn
            <input type="date" value={form.profile.union_date} onChange={(event) => changeProfile("union_date", event.target.value)} className={fieldClass} />
          </label>
          <label className="text-xs font-semibold">Ngày vào Đảng
            <input type="date" value={form.profile.party_date} onChange={(event) => changeProfile("party_date", event.target.value)} className={fieldClass} />
          </label>
          <label className="text-xs font-semibold">Sổ Đoàn
            <select value={form.profile.so_doan} onChange={(event) => changeProfile("so_doan", event.target.value)} className={fieldClass}>
              <option>Chưa nộp</option><option>Đã nộp</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={form.profile.chua_ket_nap_doan} onChange={(event) => changeProfile("chua_ket_nap_doan", event.target.checked)} />
            Chưa kết nạp Đoàn
          </label>
          <div className="flex gap-3 sm:col-span-2">
            <button disabled={busy} className="rounded-lg bg-[#007A87] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
              {busy ? "Đang lưu..." : form.editing ? "Lưu thay đổi" : "Thêm đoàn viên"}
            </button>
            <button type="button" disabled={busy} onClick={() => setForm(null)} className="px-2 text-xs font-bold text-slate-600">Hủy</button>
          </div>
        </form>
      )}

      {roster && (members.length ? (
        <div className="overflow-x-auto">
          <table className="staff-responsive-table w-full text-left text-sm md:min-w-96">
            <thead className="bg-slate-50 text-xs text-slate-600"><tr>
              <th className="p-2">MSSV</th><th className="p-2">Họ tên</th><th className="p-2">Sổ Đoàn</th><th className="p-2">Thao tác</th>
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((member) => (
                <tr key={member.mssv}>
                  <td className="p-2" data-label="MSSV">{member.mssv}</td>
                  <td className="p-2 font-semibold" data-label="Họ tên">{member.full_name}</td>
                  <td className="p-2" data-label="Sổ Đoàn">{member.so_doan || "—"}</td>
                  <td className="space-x-3 whitespace-nowrap p-2 text-xs font-bold" data-label="Thao tác">
                    <button type="button" disabled={busy} onClick={() => edit(member)} className="text-[#007A87]">Sửa</button>
                    <button type="button" disabled={busy} onClick={() => {
                      if (confirm(`Xóa đoàn viên ${member.full_name} (${member.mssv}) khỏi danh sách?`)) {
                        void mutate(() => deleteBranchMember(member.mssv, true));
                      }
                    }} className="text-red-700">Xóa</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="text-sm text-slate-500">{search.trim() ? "Không tìm thấy đoàn viên phù hợp." : "Chi đoàn chưa có đoàn viên."}</p>)}
    </section>
  );
}
