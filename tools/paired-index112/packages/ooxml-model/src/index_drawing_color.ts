import { type XNode, collectDeep } from './index_xml.js'

export function drawingColor(hex: string, transforms: Record<string, number>): string {
  let rgb = [0, 1, 2].map(i => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
  const shade = transforms.shade; if (shade != null) rgb = rgb.map(v => v * shade / 100000);
  const tint = transforms.tint; if (tint != null) rgb = rgb.map(v => v + (255 - v) * tint / 100000);
  const lumMod = transforms.lumMod; if (lumMod != null) rgb = rgb.map(v => v * lumMod / 100000);
  const lumOff = transforms.lumOff; if (lumOff != null) rgb = rgb.map(v => v + 255 * lumOff / 100000);
  const satMod = transforms.satMod;
  if (satMod != null) {
    const c = rgb.map(v => Math.max(0, Math.min(255, v)) / 255);
    const max = Math.max(...c), min = Math.min(...c), l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      const s0 = l > .5 ? d / (2 - max - min) : d / (max + min);
      const s = Math.max(0, Math.min(1, s0 * satMod / 100000));
      const h = max === c[0] ? ((c[1]! - c[2]!) / d + (c[1]! < c[2]! ? 6 : 0)) / 6
        : max === c[1] ? ((c[2]! - c[0]!) / d + 2) / 6 : ((c[0]! - c[1]!) / d + 4) / 6;
      const hue = (p: number, q: number, t0: number) => { let t = t0; if (t < 0) t += 1; if (t > 1) t -= 1;
        return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
      const q = l < .5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
      rgb = [h + 1 / 3, h, h - 1 / 3].map(t => hue(p, q, t) * 255);
    }
  }
  return rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0").toUpperCase()).join("");
}

export function themeGradient(theme: Map<string, string>, idx: string | undefined, placeholder: string | null) {
  const raw = idx ? theme.get(`__fillStyle:${idx}`) : undefined;
  if (!raw || !placeholder) return undefined;
  try {
    const parsed = JSON.parse(raw) as { angle: number; stops: { pos: number; token: string; transforms: Record<string, number> }[] };
    const stops = parsed.stops.map(stop => {
      const base = stop.token === "phClr" ? placeholder
        : theme.get(stop.token) ?? (/^[0-9A-F]{6}$/.test(stop.token) ? stop.token : placeholder);
      return { pos: Math.max(0, Math.min(1, stop.pos)), color: drawingColor(base, stop.transforms) };
    });
    return stops.length ? { angle: parsed.angle, stops } : undefined;
  } catch { return undefined; }
}

export function drawingGradient(node: XNode[] | undefined, theme: Map<string, string>) {
  if (!node) return undefined;
  const stops = collectDeep(node, "a:gs").map(gs => {
    const rgb = collectDeep(gs.node, "a:srgbClr")[0]?.attrs?.["@val"]?.toUpperCase();
    const scheme = collectDeep(gs.node, "a:schemeClr")[0]?.attrs?.["@val"];
    const base = rgb ?? theme.get(scheme ?? "");
    if (!base) return null;
    const transforms: Record<string, number> = {};
    for (const name of ["tint", "shade", "satMod", "lumMod", "lumOff"])
      for (const hit of collectDeep(gs.node, `a:${name}`)) transforms[name] = Number(hit.attrs["@val"] ?? 0);
    return { pos: Math.max(0, Math.min(1, Number(gs.attrs["@pos"] ?? 0) / 100000)),
      color: drawingColor(base, transforms) };
  }).filter((stop): stop is { pos: number; color: string } => Boolean(stop));
  if (!stops.length) return undefined;
  const angle = ((Number(collectDeep(node, "a:lin")[0]?.attrs?.["@ang"] ?? 0) / 60000) + 90) % 360;
  return { angle, stops };
}

/** يطبّق tint/shade على لونٍ ست عشريّ (ECMA-376: القيمة جزءٌ من ٢٥٥ ست عشريّ).
 *  ‏tint يُفتِح نحو الأبيض، وshade يُعتِم نحو الأسود. */
export function applyTintShade(hex: string, tint?: string, shade?: string): string {
  const f = (v: string | undefined) => (v ? parseInt(v, 16) / 255 : null);
  const t = f(tint), sh = f(shade);
  if (t == null && sh == null) return hex;
  const ch = (i: number) => parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  const conv = (c: number) => {
    if (t != null) return Math.round(c * t + 255 * (1 - t));
    return Math.round(c * (sh as number));
  };
  return [0, 1, 2].map((i) => conv(ch(i)).toString(16).padStart(2, "0").toUpperCase()).join("");
}

/** لونُ عنصرٍ من rPr/tcPr: ‏w:color@val المباشر، أو themeColor محلولًا بالسمة.
 *  «auto» تعني «يقرّره Word» ⟵ نُعيد null فيرثه الراسمُ (أسود عادةً). */
export function resolveColor(
  attrs: Record<string, string> | null | undefined, theme: Map<string, string>,
): string | null {
  if (!attrs) return null;
  const tc = attrs["@w:themeColor"];
  if (tc) {
    const base = theme.get(tc);
    if (base) return applyTintShade(base, attrs["@w:themeTint"], attrs["@w:themeShade"]);
  }
  const v = attrs["@w:val"];
  if (v && v !== "auto" && /^[0-9A-Fa-f]{6}$/.test(v)) return v.toUpperCase();
  return null;
}

