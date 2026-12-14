export const drlFormProofSource = "Phiếu đánh giá ĐRL";
export const scoredProofSource = "Hoạt động ngoài khoa";

export function isDrlFormAttachment(proof: { source?: unknown; status?: unknown }) {
  return proof.source === drlFormProofSource || String(proof.status ?? "").trim() === "Đã nạp theo phiếu";
}

export function isEventAttendanceProof(source: unknown) {
  return typeof source === "string" && source.startsWith("Điểm danh");
}

export function isCriterionProof(source: unknown) {
  return source === drlFormProofSource || source === scoredProofSource || isEventAttendanceProof(source);
}

export function getProofCriterionId(categoryCode: unknown, itemIdsByCode: ReadonlyMap<string, string>) {
  const code = String(categoryCode ?? "").trim().toUpperCase().replace(/\s*\.\s*/g, ".");
  return itemIdsByCode.get(code);
}

export function groupProofsByCriterion<T extends { category_code?: unknown }>(
  proofs: T[],
  itemIdsByCode: ReadonlyMap<string, string>,
): Record<string, T[]> {
  const grouped: Record<string, T[]> = {};
  for (const proof of proofs) {
    const itemId = getProofCriterionId(proof.category_code, itemIdsByCode);
    if (!itemId) continue;
    (grouped[itemId] ??= []).push(proof);
  }
  return grouped;
}

export function criterionScore(proofPoints: number, extraPoints: number) {
  return Math.max(0, proofPoints) + Math.max(0, extraPoints);
}

export function readExtraPoints(
  savedScores: Record<string, unknown> | undefined,
  proofPoints: Record<string, number>,
  { restoreSubmittedTotals = false }: { restoreSubmittedTotals?: boolean } = {},
): Record<string, number> {
  const savedExtra = savedScores?.extraPoints;
  const values = !restoreSubmittedTotals && savedExtra && typeof savedExtra === "object" ? savedExtra : savedScores;
  return Object.fromEntries(Object.entries(values || {}).flatMap(([itemId, value]) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return [];
    return [[itemId, Math.max(0, value - (values === savedExtra ? 0 : proofPoints[itemId] ?? 0))]];
  }));
}

export function criterionProofPoints(
  proofs: { source: unknown; category_code: string; points: unknown; image?: unknown; status?: unknown }[],
  itemIdsByCode: ReadonlyMap<string, string>,
  { includeLegacyAttachmentPoints = false }: { includeLegacyAttachmentPoints?: boolean } = {},
) {
  const points: Record<string, number> = {};
  for (const proof of proofs) {
    const attachment = isDrlFormAttachment(proof);
    const hasImage = typeof proof.image === "string" && proof.image.trim().length > 0;
    const countsTowardScore = attachment
      ? includeLegacyAttachmentPoints && hasImage
      : proof.source === scoredProofSource
        ? hasImage
        : proof.status === "Đã duyệt";
    if (!countsTowardScore) continue;
    const itemId = getProofCriterionId(proof.category_code, itemIdsByCode);
    if (!itemId) continue;
    const value = Number(proof.points);
    if (Number.isFinite(value) && value > 0) points[itemId] = (points[itemId] ?? 0) + value;
  }
  return points;
}
