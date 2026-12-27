

// ---------- المستند
// ═══════════ نظامُ VML (‏w:pict) — حصادُ «الشاملة الذهبية»، كتلة ١ ═══════════
// خلافَ DrawingML الذي يصف الهندسةَ بعناصرَ ووحداتِ EMU، يصف VML شكلَه بسمة
// ‏`style` نصّيّةٍ شبيهةٍ بـCSS وبوحداتٍ مطبعيّة. فلا `wp:extent` ولا `wp:posOffset`.

/** يفكّ سمةَ `style` في VML: `a:b;c:d` ⟵ خريطةٌ مصغَّرةُ المفاتيح والقيم.
 *  ‏ImageParser.dart:866-875 */
export function parseVmlStyle(style: string | undefined): Map<string, string> {
  const out = new Map<string, string>();
  if (!style) return out;
  for (const part of style.split(";")) {
    const i = part.indexOf(":");
    if (i < 0) continue;
    const k = part.slice(0, i).trim().toLowerCase();
    const v = part.slice(i + 1).trim().toLowerCase();
    if (k) out.set(k, v);
  }
  return out;
}

/** دوران VML: رقم عادي بالدرجات أو Office fixed-point بلاحقة fd (16.16). */
export function vmlAngle(value: string | undefined): number {
  if (!value) return 0;
  const raw = value.trim().toLowerCase();
  return raw.endsWith("fd") ? (Number(raw.slice(0, -2)) || 0) / 65536 : Number(raw) || 0;
}

/** محوّلُ وحدات VML ⟵ **twips**. المرجعُ يحوّل إلى بكسلات ٩٦dpi؛ ونحن نبقى في
 *  شبكة الـtwips (‏ADR-0004) فنضرب مباشرةً: نقطةٌ=٢٠ · بكسل=١٥ · بوصةٌ=١٤٤٠ ·
 *  سم=٥٦٦٫٩٢٩ · مم=٥٦٫٦٩٣. والمجرَّدُ بكسلٌ. ‏ImageParser.dart:1054-1071 */
export function vmlUnit(tok: string | undefined): number {
  if (!tok) return 0;
  const t = tok.trim().toLowerCase();
  const num = parseFloat(t);
  if (!isFinite(num)) return 0;
  if (t.endsWith("pt")) return num * 20;
  if (t.endsWith("in")) return num * 1440;
  if (t.endsWith("cm")) return num * 566.9291;
  if (t.endsWith("mm")) return num * 56.69291;
  if (t.endsWith("px")) return num * 15;
  return num * 15;                                  // مجرَّدٌ = بكسل
}

/** ألوانُ HTML الستّةَ عشرَ التي يعرفها VML. ‏VmlColorResolver.dart:5-58 */
export const VML_NAMED: Record<string, string> = {
  aqua: "00FFFF", black: "000000", blue: "0000FF", fuchsia: "FF00FF",
  gray: "808080", grey: "808080", green: "008000", lime: "00FF00",
  maroon: "800000", navy: "000080", olive: "808000", purple: "800080",
  red: "FF0000", silver: "C0C0C0", teal: "008080", white: "FFFFFF",
  yellow: "FFFF00",
};

/** ألوانُ نظام Windows التي يستعملها Word في VML. ‏VmlColorResolver.dart:20-58 */
export const VML_SYS: Record<string, string> = {
  windowtext: "000000", window: "FFFFFF", buttonface: "F0F0F0",
  buttontext: "000000", buttonshadow: "A0A0A0", buttonhighlight: "FFFFFF",
  highlight: "0078D7", highlighttext: "FFFFFF", graytext: "6D6D6D",
  infobackground: "FFFFE1", infotext: "000000", menu: "F0F0F0",
  menutext: "000000", scrollbar: "C8C8C8", background: "000000",
  activecaption: "99B4D1", inactivecaption: "BFCDDB", captiontext: "000000",
  inactivecaptiontext: "434E54", activeborder: "B4B4B4", inactiveborder: "F4F7FC",
  appworkspace: "ABABAB", threeddarkshadow: "696969", threedlightshadow: "E3E3E3",
};

/** أسماءُ ألوان السمة في VML (‏scheme.* والمفهرسة scheme(N)).
 *  ‏VmlColorResolver.dart:60-71,141-184 */
export const VML_SCHEME: Record<string, string> = {
  "scheme.background": "lt1", "scheme.fill": "lt1", "scheme.text": "dk1",
  "scheme.shadow": "dk1", "scheme.title": "dk1", "scheme.accent": "accent1",
  "scheme.hyperlink": "hlink", "scheme.followed": "folHlink",
};

export const VML_SCHEME_IDX = ["lt1", "dk1", "dk1", "dk1", "lt1", "accent1", "hlink", "folHlink"];

/** يحلّ رمزَ لونٍ في VML (‏fillcolor/strokecolor/v:fill@color2/v:shadow@color).
 *  **الأهمّ**: Word يخزّن فهرسَ Office بعد اللون (`white [3212]`) فيجب قشرُه
 *  أوّلًا، وإلّا سقط كلُّ لونٍ كهذا. ‏VmlColorResolver.dart:5-125 */
export function vmlColor(raw: string | undefined, theme: Map<string, string>): string | null {
  if (!raw) return null;
  // قشرُ لاحقة فهرس Office في آخر السلسلة: `#f2f2f2 [3041]`
  let t = raw.trim().toLowerCase().replace(/\s+\[[^\]]*\]$/, "").trim();
  if (!t || t === "none" || t === "auto") return null;
  if (VML_NAMED[t]) return VML_NAMED[t]!;
  if (VML_SYS[t]) return VML_SYS[t]!;
  if (VML_SCHEME[t]) return theme.get(VML_SCHEME[t]!)?.toUpperCase() ?? null;
  const idx = t.match(/^scheme\s*\(\s*(\d+)\s*\)$/);
  if (idx) {
    const nm = VML_SCHEME_IDX[Number(idx[1])];
    return nm ? (theme.get(nm)?.toUpperCase() ?? null) : null;
  }
  const rgbFn = t.match(/^rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (rgbFn) {
    const cl = (v: string) => Math.max(0, Math.min(255, Number(v))).toString(16).padStart(2, "0");
    return (cl(rgbFn[1]!) + cl(rgbFn[2]!) + cl(rgbFn[3]!)).toUpperCase();
  }
  if (t.startsWith("#")) t = t.slice(1);
  if (/^[0-9a-f]{3}$/.test(t)) return t.split("").map((c) => c + c).join("").toUpperCase();
  if (/^[0-9a-f]{6}$/.test(t)) return t.toUpperCase();
  return null;
}

/** ‏arcsize بثلاث صيغ: لاحقة `f` كسرٌ ثابتٌ ١٦٫١٦ (÷65536) · `%` ÷100 ·
 *  ومجرَّدٌ كسرٌ مباشر · والافتراضيّ ٠٫٢. ‏VmlShapeDataParser.dart:26-31,81-95 */
export function vmlArcSize(raw: string | undefined): number {
  if (!raw) return 0.2;
  const t = raw.trim().toLowerCase();
  const n = parseFloat(t);
  if (!isFinite(n)) return 0.2;
  if (t.endsWith("f")) return n / 65536;
  if (t.endsWith("%")) return n / 100;
  return n;
}

export function vmlRoundRectRadius(w: number,h: number,raw?: string): number {
  return Math.round(Math.min(w,h)*Math.max(0,Math.min(0.5,vmlArcSize(raw))));
}

/** نمطُ التشريط: صيغةٌ رقميّةٌ (مضاعفاتُ سُمك الخطّ) أو اسمٌ معروف.
 *  ‏VmlDashPatternResolver.dart:41-83 */
export function vmlDash(style: string | undefined, w: number): number[] | null {
  if (!style) return null;
  const t = style.trim().toLowerCase();
  const u = w > 0 ? w : 1;
  if (/^[\d.\s]+$/.test(t)) {
    const nums = t.split(/\s+/).map(Number).filter((n) => isFinite(n) && n > 0);
    return nums.length ? nums.map((n) => n * u) : null;
  }
  switch (t) {
    case "dash": case "shortdash": case "longdash": return [3 * u, 2 * u];
    case "dot": case "shortdot": return [u, 1.5 * u];
    case "dashdot": case "shortdashdot": case "longdashdot": return [3 * u, 1.5 * u, u, 1.5 * u];
    case "dashdotdot": case "shortdashdotdot": case "longdashdotdot":
      return [3 * u, 1.5 * u, u, 1.5 * u, u, 1.5 * u];
    default: return null;                            // مجهولٌ ⟵ مصمت
  }
}

/** عناصرُ VML التي تُعَدّ أشكالًا. ‏ImageParser.dart:634-644 */
export const VML_SHAPE_TAGS = ["v:shape", "v:rect", "v:roundrect", "v:oval", "v:line",
  "v:polyline", "v:curve", "v:arc", "v:image"];

/** ‏o:spt ⟵ نوعُ الشكل (يُقرأ بالاسم المحلّيّ). ‏VmlShapeTypeResolver.dart:32-48 */
export const VML_SPT: Record<string, string> = { "110": "diamond", "202": "rect",
  "75": "picture", "20": "line", "32": "line", "9": "hexagon" };
