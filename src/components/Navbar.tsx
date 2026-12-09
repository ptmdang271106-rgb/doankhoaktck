"use client";

import { isFacultyOfficerRole } from "@/lib/officer-roles";
import { siteImages } from "@/lib/site-images";
import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { endImageSession, changeUserPassword } from "@/app/dang-nhap/actions";
import { uploadMediaFile } from "@/lib/media-storage";

export default function Navbar() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [avatarUrl, setAvatarUrl] = useState("/avatar-fme.jpg");
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [isIntroOpen, setIsIntroOpen] = useState(false);
  const [isBranchOpen, setIsBranchOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // State đổi mật khẩu
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changePassLoading, setChangePassLoading] = useState(false);
  const [changePassError, setChangePassError] = useState("");
  const [changePassSuccess, setChangePassSuccess] = useState("");

  const introDropdownRef = useRef<HTMLDivElement>(null);
  const branchDropdownRef = useRef<HTMLDivElement>(null);
  const userDropdownRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const savedUser = localStorage.getItem("ctut_current_user");
    if (savedUser) {
      try {
        setCurrentUser(JSON.parse(savedUser));
      } catch {
        setCurrentUser(null);
      }
    }

    const handleClickOutside = (e: MouseEvent) => {
      if (introDropdownRef.current && !introDropdownRef.current.contains(e.target as Node)) {
        setIsIntroOpen(false);
      }
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(e.target as Node)) {
        setIsBranchOpen(false);
      }
      if (
        userDropdownRef.current &&
        !userDropdownRef.current.contains(e.target as Node) &&
        !userMenuRef.current?.contains(e.target as Node)
      ) {
        setIsUserMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setAvatarUrl("/avatar-fme.jpg");
      return;
    }
    const avatarKey = `ctut_avatar_${currentUser.mssv || currentUser.username || "user"}`;
    setAvatarUrl(localStorage.getItem(avatarKey) || "/avatar-fme.jpg");
  }, [currentUser]);

  const handleAvatarChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!currentUser) return;

    setAvatarUploading(true);
    try {
      const owner = String(currentUser.mssv || currentUser.username || "user").replace(/[^a-zA-Z0-9_-]/g, "-");
      const uploadedUrl = await uploadMediaFile(file, "avatar", owner);
      const avatarKey = `ctut_avatar_${currentUser.mssv || currentUser.username || "user"}`;
      localStorage.setItem(avatarKey, uploadedUrl);
      setAvatarUrl(uploadedUrl);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Không thể tải ảnh đại diện. Vui lòng thử lại.";
      alert(message);
    } finally {
      setAvatarUploading(false);
      event.target.value = "";
    }
  };

  const handleLogout = async () => {
    // Xóa phiên local trước để thao tác luôn hoàn tất kể cả khi mạng/server lỗi.
    localStorage.removeItem("ctut_current_user");
    sessionStorage.removeItem("ctut_current_user");
    setCurrentUser(null);
    setAvatarUrl("/avatar-fme.jpg");
    setIsUserMenuOpen(false);
    setIsMobileMenuOpen(false);
    window.location.replace("/");

    // Dọn các phiên phía server ở chế độ nền, không chặn giao diện.
    void Promise.allSettled([endImageSession(), supabase.auth.signOut({ scope: "local" })]);
  };

  const handleChangePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangePassError("");
    setChangePassSuccess("");

    if (!currentPassword.trim() || !newPassword.trim()) {
      setChangePassError("Vui lòng điền đầy đủ mật khẩu cũ và mật khẩu mới.");
      return;
    }
    if (newPassword.length < 4) {
      setChangePassError("Mật khẩu mới phải có tối thiểu 4 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setChangePassError("Mật khẩu mới và xác nhận mật khẩu không khớp.");
      return;
    }

    setChangePassLoading(true);
    try {
      const usernameOrMssv = currentUser.username || currentUser.mssv;
      const res = await changeUserPassword({
        usernameOrMssv,
        role: currentUser.role,
        currentPassword,
        newPassword,
      });

      if (res.error) {
        setChangePassError(res.error);
      } else {
        setChangePassSuccess(res.message || "Đổi mật khẩu thành công!");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setTimeout(() => {
          setIsChangePasswordOpen(false);
          setChangePassSuccess("");
        }, 2000);
      }
    } catch (err: any) {
      setChangePassError("Đã có lỗi xảy ra: " + (err.message || "Vui lòng thử lại"));
    } finally {
      setChangePassLoading(false);
    }
  };

  return (
    <header className="border-b border-gray-100 bg-white sticky top-0 z-40 shadow-xs font-sans">
      <div className="w-full px-3 sm:px-6 lg:px-10">
        <div className="py-2.5 sm:py-3 lg:h-24 grid grid-cols-12 items-center text-[13px] font-medium text-[#2C3E50]">
          
          {/* 1. MENU TRÁI (DESKTOP) */}
          <div className="col-span-4 hidden lg:flex items-center justify-start space-x-3 whitespace-nowrap">
            <Link
              href="/diem-danh"
              className="bg-[#007A87] hover:bg-[#00606B] text-white px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors shadow-sm inline-block"
            >
              Điểm danh
            </Link>
            
            <Link
              href="/tra-cuu"
              className="bg-[#00707b] hover:bg-[#005a63] text-white px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors inline-block shadow-sm"
            >
              Cổng ĐRL
            </Link>

            {/* GIỚI THIỆU DROPDOWN */}
            <div className="relative group py-2" ref={introDropdownRef}>
              <div className="flex items-center gap-1 cursor-pointer">
                <span className="hover:text-[#EE6425] transition-colors text-xs font-semibold pl-1">
                  Giới thiệu
                </span>
                <button
                  type="button"
                  onClick={() => setIsIntroOpen(!isIntroOpen)}
                  className="p-0.5 hover:text-[#EE6425] text-xs transition"
                >
                  ▾
                </button>
              </div>

              <div className={`absolute left-0 top-full w-52 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50 text-xs font-bold text-slate-700 transition-all ${
                isIntroOpen ? "block" : "hidden group-hover:block"
              }`}>
                <Link
                  href="/gioi-thieu?tab=doankhoa"
                  onClick={() => setIsIntroOpen(false)}
                  className="block px-4 py-2.5 hover:bg-orange-50 hover:text-[#EE6425] transition"
                >
                  Đoàn khoa KTCK
                </Link>
                <Link
                  href="/gioi-thieu?tab=lienchihoi"
                  onClick={() => setIsIntroOpen(false)}
                  className="block px-4 py-2.5 hover:bg-orange-50 hover:text-[#EE6425] transition border-t border-slate-50"
                >
                  Liên chi hội KTCK
                </Link>
                <Link
                  href="/gioi-thieu?tab=truyenthong-sukien"
                  onClick={() => setIsIntroOpen(false)}
                  className="block border-t border-slate-50 px-4 py-2.5 transition hover:bg-orange-50 hover:text-[#EE6425]"
                >
                  Ban Truyền thông và Sự kiện
                </Link>
              </div>
            </div>

            {/* CHI ĐOÀN / CHI HỘI DROPDOWN */}
            <div className="relative group py-2" ref={branchDropdownRef}>
              <div className="flex items-center gap-1 cursor-pointer">
                <span className="hover:text-[#EE6425] transition-colors text-xs font-semibold">
                  Chi đoàn / Chi hội
                </span>
                <button
                  type="button"
                  onClick={() => setIsBranchOpen(!isBranchOpen)}
                  className="p-0.5 hover:text-[#EE6425] text-xs transition"
                >
                  ▾
                </button>
              </div>

              <div className={`absolute left-0 top-full w-60 bg-white rounded-2xl shadow-xl border border-slate-100 py-2 z-50 text-xs font-bold text-slate-700 transition-all ${
                isBranchOpen ? "block" : "hidden group-hover:block"
              }`}>
                <Link
                  href="/tra-cuu-thong-tin"
                  onClick={() => setIsBranchOpen(false)}
                  className="block px-4 py-3 hover:bg-orange-50 hover:text-[#EE6425] transition text-blue-700 font-bold"
                >
                  Tra cứu thông tin sinh viên
                </Link>
                <Link
                  href="/ho-tro-sinh-vien"
                  onClick={() => setIsBranchOpen(false)}
                  className="block border-t border-slate-50 px-4 py-3 font-bold text-[#007A87] transition hover:bg-orange-50 hover:text-[#EE6425]"
                >
                  Hỗ trợ sinh viên
                </Link>
              </div>
            </div>
          </div>

          {/* 2. LOGO NGANG CHUẨN Ở GIỮA */}
          <div className="col-span-12 lg:col-span-4 relative flex items-center justify-between py-1 lg:justify-center">
            <Link href="/">
              <img
                src={siteImages.logo}
                alt="Tuổi trẻ Khoa Kỹ thuật Cơ khí - Trường Đại học Kỹ thuật - Công nghệ Cần Thơ"
                className="block h-10 w-auto max-w-[min(62vw,290px)] cursor-pointer object-contain transition-transform hover:scale-105 sm:h-14 sm:max-w-[420px] lg:h-16"
              />
            </Link>
            <div className="flex items-center gap-1.5 lg:hidden">
              <Link
                href="/tra-cuu"
                className="inline-flex h-9 min-w-[38px] shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-[#007A87] px-2 text-[10px] font-extrabold text-white shadow-sm transition hover:bg-[#00606B]"
              >
                ĐRL
              </Link>
              {currentUser && (
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className="p-0.5 rounded-full border-2 border-orange-200 hover:border-[#EE6425] transition active:scale-95 cursor-pointer shadow-xs bg-white block flex-shrink-0"
                  title={currentUser.fullName || currentUser.mssv}
                >
                  <img
                    src={avatarUrl}
                    alt="Avatar"
                    className="w-8 h-8 rounded-full object-cover block"
                  />
                </button>
              )}
              <button
                type="button"
                aria-label="Mở menu"
                aria-expanded={isMobileMenuOpen}
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="inline-flex h-9 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-[#004A52] shadow-xs transition hover:bg-slate-50 active:scale-95"
              >
                <svg className="h-5 w-6" viewBox="0 0 28 24" fill="none" stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeWidth={2.5} d="M3 5h22M3 12h22M3 19h22" />
                </svg>
              </button>
            </div>
          </div>

          {/* 3. MENU PHẢI (DESKTOP): HỖ TRỢ SINH VIÊN | VĂN PHÒNG ĐIỆN TỬ | USER AVATAR */}
          <div className="col-span-4 hidden lg:flex items-center justify-end space-x-3.5 whitespace-nowrap">
            <Link href="/ho-tro-sinh-vien" className="hover:text-[#007A87] transition-colors flex items-center gap-1 text-xs font-semibold text-slate-600">
              Hỗ trợ sinh viên
            </Link>
            
            <a href="#" className="hover:text-[#007A87] transition-colors flex items-center gap-1 text-xs font-semibold text-slate-600">
              Văn phòng điện tử
            </a>

            {currentUser ? (
              /* NÚT AVATAR GỌN GÀNG (CHỈ CÒN AVATAR LOGO KHOA CƠ KHÍ) */
              <div className="relative" ref={userDropdownRef}>
                <button
                  type="button"
                  onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
                  className="p-0.5 rounded-full border-2 border-orange-200 hover:border-[#EE6425] transition-all hover:scale-105 active:scale-95 cursor-pointer shadow-xs bg-white block flex-shrink-0"
                  title={currentUser.fullName || currentUser.mssv}
                >
                  <img
                    src={avatarUrl}
                    alt="Avatar"
                    className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover block"
                  />
                </button>
              </div>
            ) : (
              <Link
                href="/dang-nhap"
                className="bg-[#EE6425] hover:bg-[#d85216] text-white px-4 py-2 rounded-full text-xs font-bold transition-all inline-block shadow-md"
              >
                Đăng nhập
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* POPUP DROPDOWN KHI BẤM VÀO AVATAR (MOBILE & DESKTOP) */}
      {isUserMenuOpen && currentUser && (
        <>
          <div
            className="fixed inset-0 z-[65] bg-black/10 backdrop-blur-[0.5px]"
            onClick={() => setIsUserMenuOpen(false)}
          />
          <div
            ref={userMenuRef}
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            className="fixed top-14 sm:top-16 right-2 sm:right-6 w-[280px] bg-white rounded-2xl shadow-2xl border border-slate-100 py-3 px-3.5 z-[70] text-xs animate-in fade-in slide-in-from-top-2 duration-150"
          >
            {/* THÔNG TIN TÀI KHOẢN */}
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <label className={`relative block h-10 w-10 shrink-0 ${avatarUploading ? "cursor-wait opacity-70" : "cursor-pointer"}`} title={avatarUploading ? "Đang tải avatar" : "Đổi avatar"}>
                <img
                  src={avatarUrl}
                  alt="Avatar"
                  className="h-10 w-10 rounded-full object-cover border border-orange-200 shadow-2xs"
                />
                <span className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[#007A87] text-[11px] font-black text-white">{avatarUploading ? "…" : "+"}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" disabled={avatarUploading} onChange={handleAvatarChange} className="hidden" />
              </label>
              <div className="min-w-0 flex-1">
                <h4 className="font-extrabold text-slate-900 text-xs truncate leading-snug">
                  {currentUser.fullName || currentUser.mssv}
                </h4>
                <p className="text-[11px] text-[#007A87] font-semibold truncate mt-0.5">
                  {currentUser.studentClass || "Khoa Kỹ thuật Cơ khí"}
                </p>
                <span className="inline-block text-[9px] font-bold px-2 py-0.5 rounded-full bg-orange-100 text-[#EE6425] mt-1">
                  {currentUser.role === "super_admin"
                    ? "Admin Tối Cao"
                    : currentUser.role === "content_editor"
                    ? "Ban biên tập"
                    : isFacultyOfficerRole(currentUser.role)
                    ? "BTV Đoàn khoa"
                    : currentUser.role === "branch_admin"
                    ? "Cán bộ Chi đoàn"
                    : "Đoàn viên sinh viên"}
                </span>
              </div>
            </div>

            {/* DANH SÁCH CHỨC NĂNG */}
            <div className="py-1.5 space-y-0.5">
              {(currentUser.role === "super_admin" || currentUser.role === "admin" || currentUser.role === "content_editor") && (
                <Link
                  href={currentUser.role === "content_editor" ? "/admin/bien-tap" : "/admin"}
                  onClick={() => setIsUserMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-700 hover:text-[#007A87] hover:bg-slate-50 font-bold transition-colors"
                >
                  Trang Quản trị Hệ thống
                </Link>
              )}

              {currentUser.role === "branch_admin" && (
                <Link
                  href="/admin/chi-doan"
                  onClick={() => setIsUserMenuOpen(false)}
                  className="block px-3 py-2 rounded-xl text-slate-700 hover:text-[#007A87] hover:bg-slate-50 font-bold transition-colors"
                >
                  Quản trị Chi đoàn
                </Link>
              )}

              {isFacultyOfficerRole(currentUser.role) && (
                <Link
                  href="/admin/btv"
                  onClick={() => setIsUserMenuOpen(false)}
                  className="block rounded-xl px-3 py-2 font-bold text-slate-700 transition-colors hover:bg-slate-50 hover:text-[#007A87]"
                >
                  BTV Đoàn khoa · Duyệt điểm
                </Link>
              )}

              {/* NÚT ĐỔI MẬT KHẨU */}
              <button
                type="button"
                onClick={() => {
                  setIsUserMenuOpen(false);
                  setIsChangePasswordOpen(true);
                  setChangePassError("");
                  setChangePassSuccess("");
                }}
                className="w-full text-left px-3 py-2 rounded-xl text-slate-700 hover:text-[#EE6425] hover:bg-orange-50/70 font-bold transition-colors cursor-pointer"
              >
                Đổi mật khẩu
              </button>
            </div>

            {/* NÚT ĐĂNG XUẤT */}
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full text-center py-2 px-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-600 font-bold text-xs transition cursor-pointer"
              >
                Đăng xuất
              </button>
            </div>
          </div>
        </>
      )}
      {/* MODAL POPUP ĐỔI MẬT KHẨU */}
      {isMobileMenuOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <button
            type="button"
            aria-label="Đóng menu"
            onClick={() => setIsMobileMenuOpen(false)}
            className="absolute inset-0 h-full w-full bg-slate-950/40 backdrop-blur-[1px]"
          />
          <nav aria-label="Điều hướng chính trên điện thoại" className="absolute right-0 top-0 flex h-full w-[min(86vw,340px)] flex-col overflow-y-auto bg-white px-3 pb-5 pt-3 shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
              <Link href="/" onClick={() => setIsMobileMenuOpen(false)} className="min-w-0">
                <img src={siteImages.logo} alt="Tuổi trẻ Khoa Kỹ thuật Cơ khí" className="h-9 w-auto max-w-[190px] object-contain" />
              </Link>
              <button type="button" aria-label="Đóng menu" onClick={() => setIsMobileMenuOpen(false)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-xl font-bold text-slate-500">×</button>
            </div>

            <p className="mb-1 px-2 text-[10px] font-black uppercase tracking-widest text-slate-400">Điều hướng</p>
            <div className="grid grid-cols-1 gap-2 text-xs font-bold">
            {[
              ["/diem-danh", "Điểm danh"],
              ["/tra-cuu", "Cổng ĐRL"],
              ["/tra-cuu-thong-tin", "Tra cứu sinh viên"],
              ["/ho-tro-sinh-vien", "Hỗ trợ sinh viên"],
              ["/dang-ky", "Hoạt động – sự kiện"],
              ["/gioi-thieu", "Giới thiệu"],
              ["/gioi-thieu?tab=truyenthong-sukien", "Ban Truyền thông và Sự kiện"],
              ["/chuyen-muc/xem-gi-hom-nay", "Xem gì hôm nay"],
              ["/chuyen-muc/ban-tin-hoc-thuat", "Bản tin học thuật"],
              ["/chuyen-muc/guong-sang-fme", "Gương sáng FME"],
            ].map(([href, label]) => (
              <Link
                key={href}
                href={href}
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-10 items-center rounded-lg px-2.5 py-1.5 text-[#23545A] transition hover:bg-slate-50 hover:text-[#007A87]"
              >
                {label}
              </Link>
            ))}
            </div>
            <div className="mt-4 flex flex-col gap-2 border-t border-slate-100 pt-3 text-xs">
            {currentUser ? (
              <>
                <p className="truncate font-semibold text-slate-600">{currentUser.fullName || currentUser.mssv}</p>
                <div className="flex w-full flex-nowrap gap-1">
                  <Link
                    href={currentUser.role === "branch_admin" ? "/admin/chi-doan" : isFacultyOfficerRole(currentUser.role) ? "/admin/btv" : currentUser.role === "content_editor" ? "/admin/bien-tap" : currentUser.role === "super_admin" || currentUser.role === "admin" ? "/admin" : "/tra-cuu"}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="flex min-h-9 min-w-0 flex-1 items-center justify-center overflow-hidden rounded-lg bg-[#004A52] px-1.5 py-1.5 text-center text-[10px] font-bold leading-tight text-white"
                  >
                    {currentUser.role === "branch_admin" || currentUser.role === "super_admin" || currentUser.role === "admin" || currentUser.role === "content_editor" || isFacultyOfficerRole(currentUser.role) ? "Trang quản lý" : "Cổng ĐRL"}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      setIsChangePasswordOpen(true);
                      setChangePassError("");
                      setChangePassSuccess("");
                    }}
                    className="min-h-9 min-w-0 flex-1 rounded-lg border border-slate-200 px-1.5 py-1.5 text-center text-[10px] font-bold leading-tight text-slate-700"
                  >
                    Đổi mật khẩu
                  </button>
                  <button type="button" onClick={handleLogout} className="min-h-9 min-w-0 flex-1 overflow-hidden rounded-lg bg-red-50 px-1.5 py-1.5 text-center text-[10px] font-bold leading-tight text-red-600">
                    Đăng xuất
                  </button>
                </div>
              </>
            ) : (
              <Link
                href="/dang-nhap"
                onClick={() => setIsMobileMenuOpen(false)}
                className="flex min-h-11 items-center justify-center rounded-xl bg-[#EE6425] px-4 py-2 font-bold text-white shadow-sm"
              >
                Đăng nhập
              </Link>
            )}
            </div>
          </nav>
        </div>
      )}

      {isChangePasswordOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-100 overflow-hidden">
            {/* MODAL HEADER */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/60">
              <h3 className="font-extrabold text-sm sm:text-base text-slate-800">
                Đổi mật khẩu tài khoản
              </h3>
              <button
                type="button"
                onClick={() => setIsChangePasswordOpen(false)}
                className="text-slate-400 hover:text-slate-600 w-7 h-7 rounded-full hover:bg-slate-200/60 flex items-center justify-center text-base font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* MODAL BODY */}
            <form onSubmit={handleChangePasswordSubmit} className="p-5 space-y-3.5 text-xs">
              {changePassError && (
                <div className="p-3 bg-red-50 text-red-700 border border-red-200 rounded-xl font-medium">
                  {changePassError}
                </div>
              )}

              {changePassSuccess && (
                <div className="p-3 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl font-medium">
                  {changePassSuccess}
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mật khẩu hiện tại:
                </label>
                <input
                  type="password"
                  required
                  placeholder="Nhập mật khẩu đang dùng..."
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-[#EE6425] transition"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mật khẩu mới:
                </label>
                <input
                  type="password"
                  required
                  placeholder="Nhập mật khẩu mới (tối thiểu 4 ký tự)..."
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-[#EE6425] transition"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Xác nhận mật khẩu mới:
                </label>
                <input
                  type="password"
                  required
                  placeholder="Nhập lại mật khẩu mới..."
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 outline-none focus:border-[#EE6425] transition"
                />
              </div>

              {/* MODAL FOOTER */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsChangePasswordOpen(false)}
                  className="px-4 py-2 rounded-xl font-bold text-slate-500 hover:bg-slate-100 transition cursor-pointer"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={changePassLoading}
                  className="bg-[#EE6425] hover:bg-[#d85216] text-white px-5 py-2 rounded-xl font-bold transition shadow-xs cursor-pointer disabled:opacity-50"
                >
                  {changePassLoading ? "Đang xử lý..." : "Cập nhật mật khẩu"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MENU PHỤ BÊN DƯỚI */}
      <div className="bg-[#F8FCFC] border-t border-b border-[#E6F4F4]">
        <div className="w-full px-4 sm:px-6 lg:px-10">
          <div className="mx-auto flex w-full max-w-3xl items-center justify-center gap-[clamp(0.25rem,1.25vw,1.5rem)] py-2.5 text-center text-[clamp(9px,1.15vw,13.5px)] font-semibold leading-tight tracking-tight text-[#007A87]">
            <Link href="/dang-ky" className="min-w-0 flex-1 sm:flex-none hover:text-[#004A52] transition-colors font-bold text-[#EE6425]">
              Hoạt động – Sự kiện
            </Link>
            <Link href="/chuyen-muc/xem-gi-hom-nay" className="min-w-0 flex-1 sm:flex-none hover:text-[#004A52] transition-colors">
              Xem gì hôm nay
            </Link>
            <Link href="/chuyen-muc/ban-tin-hoc-thuat" className="min-w-0 flex-1 sm:flex-none hover:text-[#004A52] transition-colors">
              Bản tin học thuật
            </Link>
            <Link href="/chuyen-muc/guong-sang-fme" className="min-w-0 flex-1 sm:flex-none hover:text-[#004A52] transition-colors">
              Gương sáng FME
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}
