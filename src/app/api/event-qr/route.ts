import { NextResponse } from "next/server";
import { getEventQr } from "@/app/image-upload";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id.trim() : "";
  if (!id || !/^[\w-]{1,128}$/.test(id)) {
    return NextResponse.json({ error: "Mã sự kiện không hợp lệ." }, { status: 400 });
  }

  try {
    const result = await getEventQr(id);
    if ("error" in result) return NextResponse.json(result, { status: 502 });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : "Không tạo được mã QR.",
    }, { status: 502 });
  }
}
