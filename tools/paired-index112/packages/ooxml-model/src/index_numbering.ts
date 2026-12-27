import { parseOoxml, first, type XNode } from './index_xml.js'
import { findAttr } from './index_drawing_xml.js'
import { rPrProps, onFlag } from './index_run_look.js'

// ---------- الترقيم: numId+ilvl ← تقدمات المستوى (numbering.xml)
// درس sample-dawra: فقرات التعداد بلا w:ind مباشر وتقدماتها في lvl
// ‏(left=720/hanging=360) — تجاهلها ⇒ عمود أعرض بـ720 لكل أسطرها.
export interface NumLevelProps {
  /** w:lvl/w:pStyle selects a level for paragraph-style numbering. */
  paragraphStyleId?:string|null;
  indLeft: number | null; indRight: number | null;
  /** التعليق بإشارة firstLine السالبة (نفس تمثيل الفقرات) */
  indFirstLine: number | null;
  /** حجم علامة القائمة (lvl/rPr sz بأنصاف النقاط) — يشارك في ارتفاع السطر */
  sz: number | null;
  /** خط شريحة ASCII لعلامة القائمة من lvl/rPr/rFonts. */
  markerFamily: string | null;
  markerBold: boolean;
  markerUnderline: string | null;
  markerColor: string | null;
  /** تنسيقُ العلامة (w:numFmt@w:val): decimal/upperRoman/bullet/none… — null=غير مصرّح */
  fmt: string | null;
  /** قالبُ العلامة (w:lvlText@w:val) مثل "%1." أو "•" أو "(%1)"; ‏%n = قيمة المستوى n */
  lvlText: string | null;
  /** بدايةُ العدّ (w:start@w:val) — 1 افتراضيًا */
  start: number | null;
  /** ‏w:lvlJc — محاذاة علامة القائمة داخل عرض التعليق. */
  jc: string | null;
}

export type NumberingTable = Map<string, NumLevelProps>;

// "numId/ilvl"
export function parseNumbering(numberingXml: string | null): NumberingTable {
  const table: NumberingTable = new Map();
  if (!numberingXml) return table;
  const root = parseOoxml(numberingXml);
  const numbering = first(root, "w:numbering");
  if (!numbering) return table;
  // ‏abstractNumId ← مستوياته
  const absLvls = new Map<string, Map<string, NumLevelProps>>();
  for (const node of numbering) {
    if ("w:abstractNum" in node) {
      const abs = node["w:abstractNum"] as XNode[];
      const absId = (node[":@"] as Record<string, string> | undefined)?.["@w:abstractNumId"];
      if (absId == null) continue;
      const lvls = new Map<string, NumLevelProps>();
      for (const l of abs) {
        if (!("w:lvl" in l)) continue;
        const lvl = l["w:lvl"] as XNode[];
        const ilvl = (l[":@"] as Record<string, string> | undefined)?.["@w:ilvl"];
        const pPr = first(lvl, "w:pPr");
        const ind = pPr ? findAttr(pPr, "w:ind") : null;
        if (ilvl == null) continue;
        const sz = rPrProps(first(lvl, "w:rPr")).sz;
        const markerFonts = findAttr(first(lvl, "w:rPr") ?? [], "w:rFonts");
        const markerFamily = markerFonts?.["@w:ascii"] ?? markerFonts?.["@w:hAnsi"]
          ?? markerFonts?.["@w:cs"] ?? markerFonts?.["@w:eastAsia"] ?? null;
        const markerRPr = first(lvl, "w:rPr");
        const markerBold = markerRPr ? (onFlag(markerRPr, "w:b") ?? onFlag(markerRPr, "w:bCs") ?? false) : false;
        const markerUnderline = markerRPr ? (findAttr(markerRPr, "w:u")?.["@w:val"] ?? null) : null;
        const rawMarkerColor = markerRPr ? findAttr(markerRPr, "w:color")?.["@w:val"] : null;
        const markerColor = rawMarkerColor && /^[0-9A-Fa-f]{6}$/.test(rawMarkerColor)
          ? rawMarkerColor.toUpperCase() : null;
        if (!ind && sz == null && !first(lvl, "w:numFmt") && !first(lvl, "w:lvlText") && !first(lvl, "w:lvlJc")) continue;
        const left = ind?.["@w:left"] != null ? Number(ind["@w:left"]) : null;
        const right = ind?.["@w:right"] != null ? Number(ind["@w:right"]) : null;
        const hanging = ind?.["@w:hanging"] != null ? Number(ind["@w:hanging"]) : null;
        const firstLine = ind?.["@w:firstLine"] != null ? Number(ind["@w:firstLine"]) : null;
        const fmt = findAttr(lvl, "w:numFmt")?.["@w:val"] ?? null;
        const lvlText = findAttr(lvl, "w:lvlText")?.["@w:val"] ?? null;
        const start = findAttr(lvl, "w:start")?.["@w:val"] != null
          ? Number(findAttr(lvl, "w:start")?.["@w:val"]) : null;
        const jc = findAttr(lvl, "w:lvlJc")?.["@w:val"] ?? null;
        lvls.set(ilvl, {
          indLeft: left, indRight: right,
          indFirstLine: hanging != null ? -hanging : firstLine,
          sz, markerFamily, markerBold, markerUnderline, markerColor, fmt, lvlText, start, jc,
          paragraphStyleId:findAttr(lvl, "w:pStyle")?.["@w:val"] ?? null,
        });
      }
      absLvls.set(absId, lvls);
    }
  }
  // ‏num ← abstractNum
  for (const node of numbering) {
    if (!("w:num" in node)) continue;
    const num = node["w:num"] as XNode[];
    const numId = (node[":@"] as Record<string, string> | undefined)?.["@w:numId"];
    const absRef = findAttr(num, "w:abstractNumId")?.["@w:val"];
    if (numId == null || absRef == null) continue;
    const lvls = absLvls.get(String(absRef));
    if (!lvls) continue;
    const startOverrides = new Map<string, number>();
    for (const child of num) {
      if (!("w:lvlOverride" in child)) continue;
      const ilvl = (child[":@"] as Record<string, string> | undefined)?.["@w:ilvl"];
      const body = child["w:lvlOverride"] as XNode[];
      const raw = findAttr(body, "w:startOverride")?.["@w:val"];
      if (ilvl != null && raw != null && Number.isFinite(Number(raw))) startOverrides.set(ilvl, Number(raw));
    }
    for (const [ilvl, props] of lvls) table.set(`${numId}/${ilvl}`, {
      ...props, start: startOverrides.get(ilvl) ?? props.start,
    });
  }
  return table;
}

