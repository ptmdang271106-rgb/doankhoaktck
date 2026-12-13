"use client";

import { siteImages } from "@/lib/site-images";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { branchAttendancePrefix, eventCheckinSource, eventCheckinTitle, legacyEventCheckinSource } from "@/lib/event-attendance";

function calculateDistanceInMeters(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371e3;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

function formatEventDateTime(value: unknown) {
  const date = new Date(String(value || ""));
  return Number.isNaN(date.getTime()) ? String(value || "") : date.toLocaleString("vi-VN");
}

async function broadcastBranchCheckin(eventId: string, proof: Record<string, unknown>) {
  const channel = supabase.channel(`branch-attendance-${eventId}`);
  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("Kết nối WebSocket quá thời gian.")), 8000);
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          window.clearTimeout(timeout);
          resolve();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          window.clearTimeout(timeout);
          reject(new Error(`WebSocket ${status.toLowerCase()}.`));
        }
      });
    });
    const result = await channel.send({
      type: "broadcast",
      event: "student-checked-in",
      payload: proof,
    });
    if (result !== "ok") throw new Error(`Không gửi được thông báo realtime: ${result}`);
  } finally {
    await supabase.removeChannel(channel);
  }
}

export default function DiemDanhPage() {
  const router = useRouter();
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [qrCodeInput, setQrCodeInput] = useState("");
  const [currentLat, setCurrentLat] = useState<number | null>(null);
  const [currentLng, setCurrentLng] = useState<number | null>(null);
  const [gpsStatusText, setGpsStatusText] = useState("Đang dò tìm tọa độ GPS...");
  const [successInfo, setSuccessInfo] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [checkingIn, setCheckingIn] = useState(false);

  useEffect(() => {
    const userStr = localStorage.getItem("ctut_current_user");
    if (!userStr) {
      router.push("/dang-nhap?redirect=/diem-danh");
      return;
    }
    setCurrentUser(JSON.parse(userStr));

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCurrentLat(pos.coords.latitude);
          setCurrentLng(pos.coords.longitude);
          setGpsStatusText(`Đã định vị: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`);
        },
        () => setGpsStatusText("Không bật GPS (Áp dụng theo cấu hình sự kiện)")
      );
    }
  }, [router]);

  const handleCheckinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessInfo(null);

    if (currentUser?.role !== "student") return setErrorMsg("Hãy đăng nhập bằng tài khoản sinh viên để điểm danh.");
    const checkCode = qrCodeInput.trim();
    if (!checkCode) return setErrorMsg("Vui lòng nhập hoặc quét mã QR sự kiện!");
    setCheckingIn(true);

    // 1. Kiểm tra sự kiện trên Supabase
    const { data: matchedEvent, error: eventError } = await supabase
      .from("events")
      .select("*")
      .eq("id", checkCode)
      .maybeSingle();

    if (eventError || !matchedEvent) {
      setCheckingIn(false);
      return setErrorMsg("Mã QR không hợp lệ hoặc sự kiện chưa được mở trên hệ thống!");
    }

    const branchTargetClass = String(matchedEvent.category || "").startsWith(branchAttendancePrefix)
      ? String(matchedEvent.category).slice(branchAttendancePrefix.length).trim()
      : "";
    if (branchTargetClass && branchTargetClass !== String(currentUser.studentClass || "").trim()) {
      setCheckingIn(false);
      return setErrorMsg(`Sự kiện điểm danh này chỉ dành cho lớp ${branchTargetClass}.`);
    }

    const now = Date.now();
    const startsAt = new Date(String(matchedEvent.time || "")).getTime();
    const endsAt = new Date(String(matchedEvent.deadline || "")).getTime();
    if (Number.isFinite(startsAt) && now < startsAt) {
      setCheckingIn(false);
      return setErrorMsg(`Buổi điểm danh chưa bắt đầu. Thời gian mở: ${formatEventDateTime(matchedEvent.time)}.`);
    }
    if (Number.isFinite(endsAt) && now > endsAt) {
      setCheckingIn(false);
      return setErrorMsg(`Buổi điểm danh đã kết thúc lúc ${formatEventDateTime(matchedEvent.deadline)}.`);
    }

    const eventId = String(matchedEvent.id);
    const source = branchTargetClass ? `${branchAttendancePrefix}${eventId}` : eventCheckinSource(eventId);
    const title = eventCheckinTitle(matchedEvent.title);
    let registered = false;
    let uniqueTitle = false;
    if (!branchTargetClass) {
      const [registration, sameTitle] = await Promise.all([
        supabase.from("registrations").select("mssv").eq("mssv", currentUser.mssv).eq("event_id", eventId).limit(1),
        supabase.from("events").select("id").eq("title", matchedEvent.title).neq("id", eventId).limit(1),
      ]);
      if (registration.error || sameTitle.error) {
        setCheckingIn(false);
        return setErrorMsg("Không kiểm tra được đăng ký sự kiện. Vui lòng thử lại.");
      }
      registered = registration.data.length > 0;
      uniqueTitle = sameTitle.data.length === 0;
      if (!registered && uniqueTitle) {
        const legacy = await supabase.from("registrations").select("mssv").eq("mssv", currentUser.mssv)
          .is("event_id", null).eq("event_title", matchedEvent.title).limit(1);
        if (legacy.error) {
          setCheckingIn(false);
          return setErrorMsg("Không kiểm tra được đăng ký sự kiện. Vui lòng thử lại.");
        }
        registered = legacy.data.length > 0;
      }
    }

    // 3. Kiểm tra GPS
    const radiusLimit = matchedEvent.gps_radius ? Number(matchedEvent.gps_radius) : 200;
    if (matchedEvent.gps_radius !== "none" && matchedEvent.lat && matchedEvent.lng) {
      if (!branchTargetClass && Number.isFinite(startsAt) && Number.isFinite(endsAt) &&
        endsAt > startsAt && (currentLat === null || currentLng === null)) {
        setCheckingIn(false);
        return setErrorMsg("Sự kiện yêu cầu vị trí GPS. Hãy bật quyền vị trí rồi tải lại trang để điểm danh.");
      }
      if (currentLat !== null && currentLng !== null) {
        const dist = calculateDistanceInMeters(currentLat, currentLng, matchedEvent.lat, matchedEvent.lng);
        if (dist > radiusLimit) {
          setCheckingIn(false);
          return setErrorMsg(`Điểm danh thất bại! Bạn đang cách sự kiện ~${dist}m (Vượt quá bán kính ${radiusLimit}m).`);
        }
      }
    }

    // 4. Kiểm tra xem đã điểm danh chưa
    const existingQuery = () => supabase.from("proofs").select("id").eq("mssv", currentUser.mssv).limit(1);
    const [existingProof, legacyProof] = await Promise.all([
      existingQuery().eq("source", source),
      uniqueTitle ? existingQuery().eq("source", legacyEventCheckinSource).eq("title", title) : null,
    ]);
    if (existingProof.error || legacyProof?.error) {
      setCheckingIn(false);
      return setErrorMsg("Không kiểm tra được lượt điểm danh trước. Vui lòng thử lại.");
    }
    if (existingProof.data.length || legacyProof?.data?.length) {
      setCheckingIn(false);
      return setErrorMsg(`Bạn đã được điểm danh sự kiện "${matchedEvent.title}" trước đó rồi!`);
    }

    // 5. Lưu minh chứng và cộng điểm tự động lên Supabase
    const newProof = {
      mssv: currentUser.mssv,
      full_name: currentUser.fullName,
      title,
      category_code: matchedEvent.category_code || "III.8",
      points: branchTargetClass ? (Number(matchedEvent.points) || 0) : registered ? (Number(matchedEvent.points) || 4) : 0,
      source,
      status: "Đã duyệt",
    };

    const { error } = await supabase.from("proofs").insert([newProof]);
    if (error) {
      setCheckingIn(false);
      return setErrorMsg("Lỗi khi lưu điểm danh: " + error.message);
    }

    if (branchTargetClass) {
      void broadcastBranchCheckin(String(matchedEvent.id), {
        ...newProof,
        created_at: new Date().toISOString(),
      }).catch((broadcastError) => {
        console.error("Không gửi được thông báo điểm danh realtime:", broadcastError);
      });
    }

    setSuccessInfo({
      eventTitle: matchedEvent.title,
      points: newProof.points,
      unregistered: !branchTargetClass && !registered,
      code: newProof.category_code,
      location: matchedEvent.location,
    });
    setQrCodeInput("");
    setCheckingIn(false);
  };

  return (
    <main className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8 font-sans antialiased">
      <div className="max-w-lg mx-auto bg-white rounded-3xl p-6 sm:p-8 shadow-xl border border-slate-200">
        <div className="text-center mb-6">
          <Link href="/">
            <img src={siteImages.logo} alt="Logo" className="h-12 mx-auto object-contain mb-3 cursor-pointer" />
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-[#004A52]">QUÉT MÃ QR ĐIỂM DANH</h1>
          <p className="text-xs text-slate-500 mt-1">Hệ thống xác thực tọa độ GPS Cloud Realtime</p>
        </div>

        <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 text-xs mb-5 space-y-1.5">
          <div className="flex justify-between">
            <span className="text-slate-500">Sinh viên:</span>
            <strong className="text-[#004A52]">{currentUser?.fullName}</strong>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-500">MSSV / Lớp:</span>
            <span className="font-mono font-bold text-slate-700">{currentUser?.mssv} • {currentUser?.studentClass || "Khoa Cơ Khí"}</span>
          </div>
          <div className="flex justify-between pt-1.5 border-t border-slate-200 text-[11px]">
            <span className="text-slate-400">Định vị GPS:</span>
            <span className="text-[#EE6425] font-semibold">{gpsStatusText}</span>
          </div>
        </div>

        {errorMsg && (
          <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl font-medium">
            ⚠️ {errorMsg}
          </div>
        )}

        {successInfo && (
          <div className="mb-5 p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-2xl space-y-2">
            <div className="flex items-center gap-1.5 text-emerald-700 font-extrabold text-sm">
              <span>✓</span> Điểm danh thành công!
            </div>
            <p>Hoạt động: <strong>{successInfo.eventTitle}</strong></p>
            <p className="text-emerald-800">
              {successInfo.unregistered ? "Đã ghi nhận có mặt. Lượt điểm danh chưa đăng ký có 0 điểm ĐRL."
                : <>Đã tự động cộng <strong>+{successInfo.points} Điểm</strong> tại <strong>Mục {successInfo.code}</strong> trong Cổng ĐRL.</>}
            </p>
            <Link href="/tra-cuu" className="inline-block font-bold text-[#007A87] hover:underline pt-1">
              → Xem minh chứng tại Cổng ĐRL
            </Link>
          </div>
        )}

        <form onSubmit={handleCheckinSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nhập mã sự kiện trên máy chiếu (hoặc quét mã QR) *
            </label>
            <input
              type="text"
              inputMode="text"
              autoCapitalize="none"
              autoComplete="one-time-code"
              required
              value={qrCodeInput}
              onChange={(e) => setQrCodeInput(e.target.value.trimStart())}
              placeholder="Nhập hoặc dán mã sự kiện"
              className="w-full border border-slate-300 rounded-xl px-4 py-3 text-center text-base font-bold font-mono outline-none focus:border-[#007A87]"
            />
          </div>

          <button
            type="submit"
            disabled={checkingIn}
            className="w-full bg-[#007A87] hover:bg-[#00606B] text-white font-extrabold py-3.5 rounded-2xl transition shadow-md uppercase text-xs tracking-wider disabled:cursor-wait disabled:opacity-60"
          >
            {checkingIn ? "ĐANG XÁC NHẬN..." : "XÁC NHẬN ĐIỂM DANH GPS"}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-100 flex justify-between text-xs font-bold text-[#007A87]">
          <Link href="/dang-ky" className="hover:underline">← Xem sự kiện</Link>
          <Link href="/tra-cuu" className="hover:underline">Cổng ĐRL →</Link>
        </div>
      </div>
    </main>
  );
}
