import { type XNode, first, collectDeep } from './index_xml.js'
import { findAttr } from './index_drawing_xml.js'
import { resolveColor, drawingColor } from './index_drawing_color.js'

/** خصائصُ مظهر رنٍّ من rPr — تُدمَج على سلسلة (مباشر ← pPr/rPr ← النمط). */
export interface RunLook {
  color?: string | null; highlight?: string | null;
  bold?: boolean;
  underline?: string | null; underlineColor?: string | null;
  strike?: boolean; doubleStrike?: boolean;
  caps?: boolean; smallCaps?: boolean; italic?: boolean;
  superscript?: boolean; subscript?: boolean;
  charSpacing?: number; position?: number; kern?: number; charScale?: number;
  textGradient?: { angle: number; stops: { pos: number; color: string }[] };
  textOutline?: { widthTwips: number; color: string };
  textShadow?: { xTwips: number; yTwips: number; blurTwips: number; color: string; opacity: number };
  /** ‏w:shadow القديم: إزاحة غليف مقاسة = 1/24 em، رمادي Word الثابت. */
  legacyShadow?: boolean;
  textReflection?: { xTwips: number; yTwips: number; blurTwips: number;
    scaleX: number; scaleY: number; startOpacity: number; endOpacity: number;
    startPosition: number; endPosition: number; fadeAngle: number };
  ligatures?: string;
  language?: string; bidiLanguage?: string; eastAsiaLanguage?: string;
}

/** «مُفعَّل» في OOXML: وجودُ الوسم بلا val، أو val ليست 0/false/off. */
export function onFlag(rpr: XNode[], nm: string): boolean | undefined {
  if (first(rpr, nm) === null) return undefined;
  const v = findAttr(rpr, nm)?.["@w:val"];
  return !["0", "false", "off"].includes(v ?? "");
}

export function rPrLook(rpr: XNode[] | null, theme: Map<string, string>): RunLook {
  if (!rpr) return {};
  const out: RunLook = {};
  const colAttrs = findAttr(rpr, "w:color");
  const col = resolveColor(colAttrs, theme);
  if (col) out.color = col;
  const hl = findAttr(rpr, "w:highlight")?.["@w:val"];
  if (hl && hl !== "none") out.highlight = hl;
  const uAttrs = findAttr(rpr, "w:u");
  if (uAttrs) {
    const uv = uAttrs["@w:val"] ?? "single";
    if (uv !== "none") {
      out.underline = uv;
      const uc = resolveColor(uAttrs, theme);
      if (uc) out.underlineColor = uc;
    }
  }
  const st = onFlag(rpr, "w:strike"); if (st !== undefined) out.strike = st;
  const ds = onFlag(rpr, "w:dstrike"); if (ds !== undefined) out.doubleStrike = ds;
  const cp = onFlag(rpr, "w:caps"); if (cp !== undefined) out.caps = cp;
  const sc = onFlag(rpr, "w:smallCaps"); if (sc !== undefined) out.smallCaps = sc;
  const it = onFlag(rpr, "w:i") ?? onFlag(rpr, "w:iCs"); if (it !== undefined) out.italic = it;
  const bd = onFlag(rpr, "w:b") ?? onFlag(rpr, "w:bCs"); if (bd !== undefined) out.bold = bd;
  const va = findAttr(rpr, "w:vertAlign")?.["@w:val"];
  if (va) { out.superscript = va === "superscript"; out.subscript = va === "subscript"; }
  const legacyShadow = onFlag(rpr, "w:shadow");
  if (legacyShadow !== undefined) out.legacyShadow = legacyShadow;
  // ‏w:spacing داخل rPr تباعدُ محارفَ بالـtwips (غيرُ w:spacing في pPr وهو رأسيّ)
  for (const n of rpr) {
    if (!("w:spacing" in n)) continue;
    const v = (n[":@"] as Record<string, string> | undefined)?.["@w:val"];
    if (v != null && v !== "") out.charSpacing = Number(v);
  }
  const pos = findAttr(rpr, "w:position")?.["@w:val"];
  if (pos != null && pos !== "") out.position = Number(pos) * 10;   // أنصافُ نقاط ⟵ twips
  const kn = findAttr(rpr, "w:kern")?.["@w:val"];
  if (kn != null && kn !== "") out.kern = Number(kn);
  const width = findAttr(rpr, "w:w")?.["@w:val"];
  if (width != null && width !== "") out.charScale = Number(width);
  const ligatures = findAttr(rpr, "w14:ligatures")?.["@w14:val"];
  if (ligatures) out.ligatures = ligatures;
  const lang = findAttr(rpr, "w:lang");
  if (lang?.["@w:val"]) out.language = lang["@w:val"];
  if (lang?.["@w:bidi"]) out.bidiLanguage = lang["@w:bidi"];
  if (lang?.["@w:eastAsia"]) out.eastAsiaLanguage = lang["@w:eastAsia"];
  const textFill = collectDeep(rpr, "w14:textFill")[0]?.node;
  const grad = textFill ? collectDeep(textFill, "w14:gradFill")[0]?.node : undefined;
  if (grad) {
    const stops = collectDeep(grad, "w14:gs").map(gs => {
      const rgb = collectDeep(gs.node, "w14:srgbClr")[0]?.attrs?.["@w14:val"]?.toUpperCase();
      const scheme = collectDeep(gs.node, "w14:schemeClr")[0]?.attrs?.["@w14:val"];
      const base = rgb ?? theme.get(scheme ?? "");
      if (!base) return null;
      const transforms: Record<string, number> = {};
      for (const name of ["tint", "shade", "satMod", "lumMod", "lumOff"])
        for (const hit of collectDeep(gs.node, `w14:${name}`)) transforms[name] = Number(hit.attrs["@w14:val"] ?? 0);
      return { pos: Math.max(0, Math.min(1, Number(gs.attrs["@w14:pos"] ?? 0) / 100000)),
        color: drawingColor(base, transforms) };
    }).filter((stop): stop is { pos: number; color: string } => Boolean(stop));
    const lin = collectDeep(grad, "w14:lin")[0]?.attrs;
    if (stops.length) out.textGradient = {
      angle: ((Number(lin?.["@w14:ang"] ?? 0) / 60000) + 90) % 360, stops,
    };
  }
  const outline = collectDeep(rpr, "w14:textOutline")[0];
  if (outline && !collectDeep(outline.node, "w14:noFill").length) {
    const rgbNode = collectDeep(outline.node, "w14:srgbClr")[0];
    const schemeNode = collectDeep(outline.node, "w14:schemeClr")[0];
    const base = rgbNode?.attrs?.["@w14:val"]?.toUpperCase()
      ?? theme.get(schemeNode?.attrs?.["@w14:val"] ?? "");
    const colorNode = rgbNode?.node ?? schemeNode?.node;
    if (base && colorNode) {
      const transforms: Record<string, number> = {};
      for (const name of ["tint", "shade", "satMod", "lumMod", "lumOff"])
        for (const hit of collectDeep(colorNode, `w14:${name}`)) transforms[name] = Number(hit.attrs["@w14:val"] ?? 0);
      out.textOutline = { widthTwips: Math.max(0, Number(outline.attrs["@w14:w"] ?? 0) / 635),
        color: drawingColor(base, transforms) };
    }
  }
  const shadow = collectDeep(rpr, "w14:shadow")[0];
  if (shadow) {
    const rgbNode = collectDeep(shadow.node, "w14:srgbClr")[0];
    const schemeNode = collectDeep(shadow.node, "w14:schemeClr")[0];
    const base = rgbNode?.attrs?.["@w14:val"]?.toUpperCase()
      ?? theme.get(schemeNode?.attrs?.["@w14:val"] ?? "");
    const colorNode = rgbNode?.node ?? schemeNode?.node;
    if (base && colorNode) {
      const transforms: Record<string, number> = {};
      for (const name of ["tint", "shade", "satMod", "lumMod", "lumOff"])
        for (const hit of collectDeep(colorNode, `w14:${name}`)) transforms[name] = Number(hit.attrs["@w14:val"] ?? 0);
      const alpha = collectDeep(colorNode, "w14:alpha")[0]?.attrs?.["@w14:val"];
      const distanceTwips = Number(shadow.attrs["@w14:dist"] ?? 0) / 635;
      const radians = Number(shadow.attrs["@w14:dir"] ?? 0) / 60000 * Math.PI / 180;
      out.textShadow = {
        xTwips: distanceTwips * Math.cos(radians),
        yTwips: distanceTwips * Math.sin(radians),
        blurTwips: Math.max(0, Number(shadow.attrs["@w14:blurRad"] ?? 0) / 635),
        color: drawingColor(base, transforms),
        opacity: alpha == null ? 1 : Math.max(0, Math.min(1, Number(alpha) / 100000)),
      };
    }
  }
  const reflection = collectDeep(rpr, "w14:reflection")[0]?.attrs;
  if (reflection) {
    const distanceTwips = Number(reflection["@w14:dist"] ?? 0) / 635;
    const radians = Number(reflection["@w14:dir"] ?? 0) / 60000 * Math.PI / 180;
    out.textReflection = {
      xTwips: distanceTwips * Math.cos(radians),
      yTwips: distanceTwips * Math.sin(radians),
      blurTwips: Math.max(0, Number(reflection["@w14:blurRad"] ?? 0) / 635),
      scaleX: Number(reflection["@w14:sx"] ?? 100000) / 100000,
      scaleY: Number(reflection["@w14:sy"] ?? -100000) / 100000,
      startOpacity: Math.max(0, Math.min(1, Number(reflection["@w14:stA"] ?? 100000) / 100000)),
      endOpacity: Math.max(0, Math.min(1, Number(reflection["@w14:endA"] ?? 0) / 100000)),
      startPosition: Math.max(0, Math.min(1, Number(reflection["@w14:stPos"] ?? 0) / 100000)),
      endPosition: Math.max(0, Math.min(1, Number(reflection["@w14:endPos"] ?? 100000) / 100000)),
      fadeAngle: ((Number(reflection["@w14:fadeDir"] ?? 5400000) / 60000) + 90) % 360,
    };
  }
  return out;
}

export function rPrProps(rpr: XNode[] | null, theme: Map<string, string> = new Map()): { sz: number | null; family: string | null; latinFamily?: string; csFamily?:string; csSz?:number } {
  if (!rpr) return { sz: null, family: null };
  let sz: number | null = null;
  let family: string | null = null;
  let latinFamily: string | undefined;
  let csFamily:string|undefined,csSz:number|undefined;
  for (const n of rpr) {
    const a = (n[":@"] as Record<string, string>) ?? {};
    // ‏szCs للنص المركّب (العربية) مقدَّم عند وجوده — سلوك المحرك المرجعي (RPr.dart)
    if ("w:szCs" in n && a["@w:val"]) sz = csSz = Number(a["@w:val"]);
    else if ("w:sz" in n && sz == null && a["@w:val"]) sz = Number(a["@w:val"]);
    if ("w:rFonts" in n) {
      const themed = (token: string | undefined) => token ? theme.get(`__font:${token}`) : undefined;
      csFamily=a["@w:cs"]??themed(a["@w:cstheme"]??a["@w:csTheme"])??csFamily;
      latinFamily = a["@w:ascii"] ?? a["@w:hAnsi"] ?? themed(a["@w:asciiTheme"]) ?? themed(a["@w:hAnsiTheme"]) ?? latinFamily;
      family = a["@w:cs"] ?? a["@w:ascii"] ?? a["@w:hAnsi"] ?? a["@w:eastAsia"]
        ?? themed(a["@w:cstheme"] ?? a["@w:csTheme"])
        ?? themed(a["@w:asciiTheme"]) ?? themed(a["@w:hAnsiTheme"])
        ?? themed(a["@w:eastAsiaTheme"]) ?? family;
    }
  }
  return { sz, family, ...(latinFamily ? { latinFamily } : {}),...(csFamily?{csFamily}:{}),...(csSz!=null?{csSz}:{}) };
}
