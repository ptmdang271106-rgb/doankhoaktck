"use client";

import { useEffect, useState } from "react";
import { deleteBranchOfficer, listBranchOfficers, saveBranchOfficer } from "./branch-actions";
import { getOfficerRole } from "@/lib/officer-roles";
import { branchRanks, editorialBranch, facultyBranch, isSpecialStaffGroup, manageableBranchRanks, type BranchRank } from "@/lib/branch-workflow";

const emptyForm = { username: "", fullName: "", password: "", rank: "member" as BranchRank };
const rankOrder = Object.keys(branchRanks);

export default function BranchOfficers({ branch, administrator = false, rank = "member" }: {
  branch: string; administrator?: boolean; rank?: BranchRank;
}) {
  const [accounts, setAccounts] = useState<Awaited<ReturnType<typeof listBranchOfficers>>["data"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<number>();
  const [form, setForm] = useState(emptyForm);
  const specialGroup = isSpecialStaffGroup(branch);
  const heading = branch === facultyBranch ? "Tài khoản BTV Đoàn khoa"
    : branch === editorialBranch ? "Tài khoản Ban biên tập"
    : "Cán bộ chi đoàn " + branch;
  const allowedRanks = administrator ? rankOrder : manageableBranchRanks[rank];

  useEffect(() => {
    let active = true;
    listBranchOfficers().then((result) => {
      if (active) {
        setAccounts(result.data);
        setError(result.error || "");
      }
    }).catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, []);

  async function mutate(action: () => Promise<{ error?: string }>) {
    setError("");
    setBusy(true);
    try {
      const result = await action();
      if (result.error) {
        setError(result.error);
        return;
      }
      setEditing(undefined);
      setForm(emptyForm);
      const refreshed = await listBranchOfficers();
      setAccounts(refreshed.data);
      setError(refreshed.error || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể cập nhật tài khoản.");
    } finally {
      setBusy(false);
    }
  }

  const visible = accounts?.filter((account) => branch === facultyBranch
    ? getOfficerRole(account.branch_class) === "faculty_reviewer"
    : account.branch_class?.trim() === branch)
    .sort((a, b) => rankOrder.indexOf(a.branch_rank) - rankOrder.indexOf(b.branch_rank));
  const field = "w-full rounded-xl border border-slate-300 px-3 py-2 text-xs";
  const deletePermission = rank === "secretary" ? "Bí thư được xóa tài khoản Phó Bí thư và Ủy viên."
    : rank === "deputy" ? "Phó Bí thư được xóa tài khoản Ủy viên."
    : "Ủy viên có quyền xem danh sách cán bộ.";
  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div>
        <h2 className="font-bold text-[#004A52]">{heading}</h2>
        {!administrator && <p className="mt-1 text-xs text-slate-600">{deletePermission}</p>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {(administrator || editing !== undefined) && (
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => {
          event.preventDefault();
          const currentBranch = visible?.find((account) => account.id === editing)?.branch_class ?? branch;
          void mutate(() => saveBranchOfficer({ ...form, id: editing, branch: currentBranch }));
        }}>
          <label className="text-xs font-semibold">Tên tài khoản
            <input className={field} required value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} />
          </label>
          <label className="text-xs font-semibold">Họ tên
            <input className={field} required value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          </label>
          <label className="text-xs font-semibold">{editing ? "Mật khẩu mới (tùy chọn)" : "Mật khẩu"}
            <input className={field} type="password" autoComplete="new-password" required={!editing} minLength={4} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          </label>
          {!specialGroup && (
            <label className="text-xs font-semibold">Chức vụ
              <select className={field} value={form.rank} onChange={(e) => setForm({ ...form, rank: e.target.value as BranchRank })}>
                {Object.entries(branchRanks).filter(([option]) => allowedRanks.includes(option as BranchRank))
                  .map(([rank, label]) => <option key={rank} value={rank}>{label}</option>)}
              </select>
            </label>
          )}
          <div className="flex gap-3 sm:col-span-2">
            <button disabled={busy} className="rounded-xl bg-[#007A87] px-4 py-2 text-xs font-bold text-white disabled:opacity-50">{editing ? "Lưu thay đổi" : "Thêm tài khoản"}</button>
            {editing && <button type="button" onClick={() => { setEditing(undefined); setForm(emptyForm); }} className="text-xs font-bold text-slate-600">Hủy sửa</button>}
          </div>
        </form>
      )}
      {visible?.length === 0 && <p className="text-sm text-slate-500">Chưa có tài khoản.</p>}
      <ul className="divide-y divide-slate-100">
        {visible?.map((account) => {
          const canManage = allowedRanks.includes(account.branch_rank);
          return (
            <li key={account.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
              <div><strong>{account.full_name}</strong> <span className="text-slate-500">· {account.username}{!specialGroup && " · " + branchRanks[account.branch_rank as BranchRank]}</span></div>
              <div className="flex gap-3 text-xs font-bold">
                {canManage && <button type="button" disabled={busy} className="text-[#007A87]" onClick={() => {
                  setEditing(account.id);
                  setForm({ username: account.username, fullName: account.full_name, password: "", rank: account.branch_rank });
                }}>Sửa</button>}
                <button
                  type="button"
                  aria-label={`Xóa tài khoản ${account.username}`}
                  disabled={busy || !canManage}
                  className="text-red-700 disabled:text-slate-400"
                  onClick={() => {
                    if (confirm("Xóa tài khoản " + account.username + "?")) void mutate(() => deleteBranchOfficer(account.id, account.branch_class));
                  }}
                >
                  Xóa tài khoản
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
