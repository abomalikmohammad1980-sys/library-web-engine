

/** جدولُ ألوان السمة من word/theme/theme1.xml: اسمُ اللون ← RRGGBB.
 *  ‏w:themeColor يشير إلى هذه الأسماء؛ وWord يسمّي dk1/lt1 في المستند
 *  ‏text1/background1 (وdk2/lt2 ⟵ text2/background2) فنُسجّل الاسمَين. */
export function parseTheme(themeXml: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!themeXml) return out;
  const scheme = themeXml.match(/<a:clrScheme[\s\S]*?<\/a:clrScheme>/);
  if (!scheme) return out;
  const ALIAS: Record<string, string> = { dk1: "text1", lt1: "background1",
    dk2: "text2", lt2: "background2" };
  for (const m of scheme[0].matchAll(/<a:(\w+)>([\s\S]*?)<\/a:\1>/g)) {
    const name = m[1]!;
    const srgb = m[2]!.match(/<a:srgbClr val="([0-9A-Fa-f]{6})"/);
    const sys = m[2]!.match(/<a:sysClr[^>]*lastClr="([0-9A-Fa-f]{6})"/);
    const hex = (srgb?.[1] ?? sys?.[1] ?? "").toUpperCase();
    if (!hex) continue;
    out.set(name, hex);
    if (ALIAS[name]) out.set(ALIAS[name]!, hex);
  }
  const fontScheme = themeXml.match(/<a:fontScheme\b[^>]*>([\s\S]*?)<\/a:fontScheme>/)?.[1];
  if (fontScheme) {
    for (const size of ["major", "minor"] as const) {
      const family = fontScheme.match(new RegExp(`<a:${size}Font>([\\s\\S]*?)<\\/a:${size}Font>`))?.[1];
      if (!family) continue;
      const face = (tag: string) => family.match(new RegExp(`<a:${tag}\\b[^>]*typeface="([^"]*)"`))?.[1];
      const latin = face("latin"), eastAsia = face("ea"), bidi = face("cs");
      if (latin) { out.set(`__font:${size}Ascii`, latin); out.set(`__font:${size}HAnsi`, latin); }
      if (eastAsia) out.set(`__font:${size}EastAsia`, eastAsia);
      if (bidi) out.set(`__font:${size}Bidi`, bidi);
    }
  }
  // ‏fillRef@idx يشير إلى ترتيب fillStyleLst، وقد يكون تدرجًا لا لونًا مصمتًا.
  // نحفظ القالب ثم نستبدل phClr بلون المرجع الفعلي عند تحليل الشكل.
  const fills = themeXml.match(/<a:fillStyleLst>([\s\S]*?)<\/a:fillStyleLst>/)?.[1];
  if (fills) {
    let idx = 0;
    for (const m of fills.matchAll(/<a:(solidFill|gradFill)\b([^>]*)>([\s\S]*?)<\/a:\1>/g)) {
      idx++;
      if (m[1] !== "gradFill") continue;
      const linear = m[3]!.match(/<a:lin\b([^>]*)\/?\s*>/);
      const attr = (raw: string, name: string) => raw.match(new RegExp(`${name}="([^"]+)"`))?.[1];
      const stops: { pos: number; token: string; transforms: Record<string, number> }[] = [];
      for (const gs of m[3]!.matchAll(/<a:gs\b([^>]*)>([\s\S]*?)<\/a:gs>/g)) {
        const rgb = gs[2]!.match(/<a:srgbClr\b[^>]*val="([0-9A-Fa-f]{6})"/)?.[1]?.toUpperCase();
        const sch = gs[2]!.match(/<a:schemeClr\b[^>]*val="([^"]+)"/)?.[1];
        const transforms: Record<string, number> = {};
        for (const tr of gs[2]!.matchAll(/<a:(tint|shade|satMod|lumMod|lumOff)\b[^>]*val="(\d+)"/g))
          transforms[tr[1]!] = Number(tr[2]);
        stops.push({ pos: Number(attr(gs[1]!, "pos") ?? 0) / 100000,
          token: rgb ?? sch ?? "phClr", transforms });
      }
      if (stops.length) out.set(`__fillStyle:${idx}`, JSON.stringify({
        angle: ((Number(attr(linear?.[1] ?? "", "ang") ?? 0) / 60000) + 90) % 360,
        stops,
      }));
    }
  }
  // مراجع effectRef في أشكال DrawingML لا تحمل الظل داخل الشكل نفسه؛ بل تشير
  // إلى قائمة fmtScheme في theme1.xml. نحفظ الوصفَ مضغوطًا في الجدول نفسه كي
  // يبقى توقيع parseTheme المتداول متوافقًا، ثم يحلّه imageEffectsOf.
  const effects = themeXml.match(/<a:effectStyleLst>([\s\S]*?)<\/a:effectStyleLst>/)?.[1];
  if (effects) {
    let idx = 0;
    for (const m of effects.matchAll(/<a:effectStyle>([\s\S]*?)<\/a:effectStyle>/g)) {
      idx++;
      const sh = m[1]!.match(/<a:outerShdw([^>]*)>([\s\S]*?)<\/a:outerShdw>/);
      if (!sh) continue;
      const attr = (name: string) => sh[1]!.match(new RegExp(`${name}="([^"]+)"`))?.[1];
      const rgb = sh[2]!.match(/<a:srgbClr[^>]*val="([0-9A-Fa-f]{6})"/)?.[1]?.toUpperCase();
      const schemeName = sh[2]!.match(/<a:schemeClr[^>]*val="([^"]+)"/)?.[1];
      const alpha = sh[2]!.match(/<a:alpha[^>]*val="(\d+)"/)?.[1];
      out.set(`__effectStyle:${idx}`, JSON.stringify({
        blurRad: Number(attr("blurRad") ?? 0), dist: Number(attr("dist") ?? 0),
        dir: Number(attr("dir") ?? 0), color: rgb ?? out.get(schemeName ?? "") ?? "000000",
        opacity: alpha == null ? 1 : Math.max(0, Math.min(1, Number(alpha) / 100000)),
      }));
    }
  }
  return out;
}

