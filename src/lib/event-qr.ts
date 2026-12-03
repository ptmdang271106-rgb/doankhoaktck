export async function getEventQr(id: string) {
  const response = await fetch("/api/event-qr", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id }),
  });
  const result = await response.json().catch(() => null);
  if (!response.ok) return { error: result?.error || "Không tạo được mã QR." } as const;
  return result as { url: string; thumbnailUrl?: string; streamUrl?: string };
}
