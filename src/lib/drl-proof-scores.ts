export function isCriterionProof(source: unknown) {
  return source === "Phiếu đánh giá ĐRL" || source === "Hoạt động ngoài khoa";
}

export function criterionScore(proofPoints: number, extraPoints: number, max: number) {
  return Math.min(max, Math.max(0, proofPoints) + Math.max(0, extraPoints));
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
) {
  const points: Record<string, number> = {};
  for (const proof of proofs) {
    const itemId = itemIdsByCode.get(proof.category_code);
    if (!itemId || !isCriterionProof(proof.source) || typeof proof.image !== "string" || !proof.image.trim()) continue;
    const value = Number(proof.points);
    if (Number.isFinite(value) && value > 0) points[itemId] = (points[itemId] ?? 0) + value;
  }
  return points;
}
