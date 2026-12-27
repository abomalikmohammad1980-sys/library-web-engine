

/** ‏wp14:sizeRel*: النسبة صفر لا تستبدل wp:extent؛ Word يبقي المقاس المطلق. */
export function relativeSize(from: string | undefined, rawPct: unknown):
  { from: string; pct: number } | undefined {
  if (rawPct == null) return undefined;
  const pct = Number(rawPct) / 100000;
  if (!Number.isFinite(pct) || pct <= 0) return undefined;
  return { from: from ?? "page", pct };
}

