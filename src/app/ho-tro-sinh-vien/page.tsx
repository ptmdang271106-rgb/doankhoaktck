"use client";

import { FormEvent, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { supabase } from "@/lib/supabase";

const categories = [
  "Học tập và điểm rèn luyện",
  "Đoàn - Hội",
  "Sự kiện và điểm danh",
  "Quyền lợi sinh viên",
  "Góp ý hoạt động",
  "Khác",
];

const initialForm = {
  full_name: "",
  mssv: "",
  student_class: "",
  email: "",
  zalo_phone: "",
  category: categories[0],
  subject: "",
  message: "",
  website: "",
};

export default function HoTroSinhVienPage() {
  const [form, setForm] = useState(initialForm);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const update = (field: keyof typeof initialForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice(null);

    if (form.website) return;
    if (!form.email.trim() && !form.zalo_phone.trim()) {
      setNotice({ type: "error", text: "Vui lòng nhập email hoặc số điện thoại Zalo để chúng tôi phản hồi." });
      return;
    }

    setSubmitting(true);
    const { error } = await supabase.from("student_support_requests").insert({
      full_name: form.full_name.trim(),
      mssv: form.mssv.trim().toUpperCase() || null,
      student_class: form.student_class.trim() || null,
      email: form.email.trim().toLowerCase() || null,
      zalo_phone: form.zalo_phone.replace(/\s+/g, "") || null,
      category: form.category,
      subject: form.subject.trim(),
      message: form.message.trim(),
      status: "new",
    });

    if (error) {
      console.error(error);
      setNotice({ type: "error", text: "Chưa gửi được câu hỏi. Vui lòng thử lại sau." });
    } else {
      setForm(initialForm);
      setNotice({ type: "success", text: "Câu hỏi đã được gửi. Ban hỗ trợ sẽ liên hệ với bạn qua Zalo hoặc email." });
    }
    setSubmitting(false);
  };

  const inputClass = "w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none transition focus:border-[#007A87] focus:ring-2 focus:ring-[#007A87]/10";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      <Navbar />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[0.75fr_1.25fr]">
          <aside className="bg-[#004A52] p-6 text-white sm:p-9">
            <span className="inline-flex rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider">Hỗ trợ sinh viên</span>
            <h1 className="mt-4 text-2xl font-black leading-tight sm:text-3xl">Bạn cần chúng tôi hỗ trợ điều gì?</h1>
            <p className="mt-4 text-sm leading-6 text-cyan-50/80">Gửi câu hỏi, phản ánh hoặc góp ý đến Đoàn khoa. Thông tin của bạn chỉ được dùng để xử lý yêu cầu.</p>
            <div className="mt-8 space-y-4 text-sm">
              <div className="rounded-2xl bg-white/10 p-4">
                <strong className="block text-orange-300">Phản hồi thuận tiện</strong>
                <span className="mt-1 block text-xs leading-5 text-cyan-50/75">Chọn email hoặc số điện thoại có sử dụng Zalo.</span>
              </div>
              <div className="rounded-2xl bg-white/10 p-4">
                <strong className="block text-orange-300">Mô tả rõ vấn đề</strong>
                <span className="mt-1 block text-xs leading-5 text-cyan-50/75">Cung cấp MSSV, lớp và nội dung cụ thể để được xử lý nhanh hơn.</span>
              </div>
            </div>
          </aside>

          <section className="p-5 sm:p-9">
            <h2 className="text-xl font-black text-[#004A52]">Gửi câu hỏi hỗ trợ</h2>
            <p className="mt-1 text-xs text-slate-500"><span className="text-red-500">*</span> là thông tin bắt buộc.</p>

            <form onSubmit={handleSubmit} className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-bold">Họ và tên <span className="text-red-500">*</span></label>
                <input required maxLength={100} value={form.full_name} onChange={(e) => update("full_name", e.target.value)} className={inputClass} placeholder="Nguyễn Văn A" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold">MSSV</label>
                <input maxLength={30} value={form.mssv} onChange={(e) => update("mssv", e.target.value)} className={`${inputClass} uppercase`} placeholder="Mã số sinh viên" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold">Lớp</label>
                <input maxLength={100} value={form.student_class} onChange={(e) => update("student_class", e.target.value)} className={inputClass} placeholder="Tên lớp sinh hoạt" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold">Nhóm vấn đề <span className="text-red-500">*</span></label>
                <select required value={form.category} onChange={(e) => update("category", e.target.value)} className={inputClass}>
                  {categories.map((category) => <option key={category}>{category}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold">Email</label>
                <input type="email" maxLength={150} value={form.email} onChange={(e) => update("email", e.target.value)} className={inputClass} placeholder="email@example.com" />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold">Số điện thoại Zalo</label>
                <input type="tel" maxLength={20} value={form.zalo_phone} onChange={(e) => update("zalo_phone", e.target.value)} className={inputClass} placeholder="09xxxxxxxx" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-bold">Tiêu đề <span className="text-red-500">*</span></label>
                <input required maxLength={200} value={form.subject} onChange={(e) => update("subject", e.target.value)} className={inputClass} placeholder="Tóm tắt nội dung cần hỗ trợ" />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-bold">Nội dung câu hỏi <span className="text-red-500">*</span></label>
                <textarea required minLength={10} maxLength={3000} rows={6} value={form.message} onChange={(e) => update("message", e.target.value)} className={`${inputClass} resize-y`} placeholder="Mô tả chi tiết vấn đề của bạn..." />
                <div className="mt-1 text-right text-[10px] text-slate-400">{form.message.length}/3000</div>
              </div>
              <input aria-hidden="true" tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => update("website", e.target.value)} className="hidden" />

              {notice && (
                <div role="alert" className={`sm:col-span-2 rounded-xl border px-4 py-3 text-xs font-semibold ${notice.type === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-red-200 bg-red-50 text-red-700"}`}>
                  {notice.text}
                </div>
              )}

              <div className="sm:col-span-2">
                <button disabled={submitting} className="w-full rounded-xl bg-[#EE6425] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-[#d95518] disabled:cursor-not-allowed disabled:opacity-60">
                  {submitting ? "Đang gửi..." : "Gửi câu hỏi hỗ trợ"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
