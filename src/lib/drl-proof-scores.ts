export const drlFormProofSource = "Phiếu đánh giá ĐRL";

export function isCriterionProof(source: unknown) {
  return source === drlFormProofSource || source === "Hoạt động ngoài khoa";
}

export function getProofCriterionId(categoryCode: unknown, itemIdsByCode: ReadonlyMap<string, string>) {
  const code = String(categoryCode ?? "").trim().toUpperCase().replace(/\s*\.\s*/g, ".");
  return itemIdsByCode.get(code);
}

export function criterionScore(proofPoints: number, extraPoints: number) {
  return Math.max(0, proofPoints) + Math.max(0, extraPoints);
}

export function readExtraPoints(
  savedScores: Record<string, unknown> | undefined,
  proofPoints: Record<string, number>,
): Record<string, number> {
  const savedExtra = savedScores?.extraPoints;
  const values = savedExtra && typeof savedExtra === "object" ? savedExtra : savedScores;
  return Object.fromEntries(Object.entries(values || {}).flatMap(([itemId, value]) => {
    if (typeof value !== "number" || !Number.isFinite(value)) return [];
    return [[itemId, Math.max(0, value - (values === savedExtra ? 0 : proofPoints[itemId] ?? 0))]];
  }));
}

export function criterionProofPoints(
  proofs: { source: unknown; category_code: string; points: unknown; image: unknown }[],
  itemIdsByCode: ReadonlyMap<string, string>,
  { includeLegacyAttachmentPoints = false }: { includeLegacyAttachmentPoints?: boolean } = {},
) {
  const points: Record<string, number> = {};
  for (const proof of proofs) {
    if (!includeLegacyAttachmentPoints && proof.source === drlFormProofSource) continue;
    const itemId = getProofCriterionId(proof.category_code, itemIdsByCode);
    if (!itemId || !isCriterionProof(proof.source) || typeof proof.image !== "string" || !proof.image.trim()) continue;
    const value = Number(proof.points);
    if (Number.isFinite(value) && value > 0) points[itemId] = (points[itemId] ?? 0) + value;
  }
  return points;
}
