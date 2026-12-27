import { type XNode, first } from './index_xml.js'
import { findAttr } from './index_drawing_xml.js'
import { type TabStop } from './index_table_types.js'

export function indProps(pPr: XNode[] | null): { indLeft: number | null; indRight: number | null; indFirstLine: number | null } {
  const ind = pPr ? findAttr(pPr, "w:ind") : null;
  if (!ind) return { indLeft: null, indRight: null, indFirstLine: null };
  const fl = ind["@w:firstLine"] != null || ind["@w:hanging"] != null
    ? Number(ind["@w:firstLine"] ?? 0) - Number(ind["@w:hanging"] ?? 0)
    : null;
  return {
    indLeft: ind["@w:left"] != null ? Number(ind["@w:left"]) : null,
    indRight: ind["@w:right"] != null ? Number(ind["@w:right"]) : null,
    indFirstLine: fl,
  };
}

/** حلّ رمز w:sym (حصاد «الشاملة الذهبية»): (خطٌّ رمزيّ + كودٌ ستّ-عشريّ) → محرفٌ فعليّ.
 *  إزاحة المنطقة الخاصّة PUA: خطوط AGA/Wingdings ترمّز عند 0x20-0xFF بينما الغليفات
 *  عند U+F020-F0FF؛ فإن كان الكود < 0xF000 نضيف 0xF000. لا يُفسَّر الكود كـUnicode عاديّ. */
export function resolveSymChar(font: string | undefined, charHex: string | undefined): string | null {
  if (!charHex) return null;
  const cp = parseInt(charHex, 16);
  if (!Number.isFinite(cp)) return null;
  const isSym = /aga|arabesque|wingding|webding|symbol|marlett/i.test(font ?? "");
  const resolved = isSym && cp < 0xf000 ? 0xf000 + cp : cp;
  return String.fromCodePoint(resolved);
}

/** النص الذي تعيده Word automation لرموز الخطوط القديمة قد يختلف عن PUA
 * المخزن في OOXML. ثبت بالمقارنة المباشرة أن AGA Arabesque/F072 (غليف ﷺ)
 * يعيده Document.Range.Text كـ"("؛ يبقى U+F072 في run.text للرسم. */
export function sourceSymChar(font: string | undefined, charHex: string | undefined): string | null {
  const cp = parseInt(charHex ?? "", 16);
  if (/^AGA Arabesque$/i.test((font ?? "").trim()) && cp === 0xf072) return "(";
  return null;
}

/** توقّفات الجدولة من w:pPr/w:tabs (حصاد «الشاملة الذهبية»): val/pos/leader. */
export function parseTabStops(pPr: XNode[] | null, retainClears = false): TabStop[] {
  const tabsEl = pPr ? first(pPr, "w:tabs") : null;
  if (!tabsEl) return [];
  const out: TabStop[] = [];
  for (const n of tabsEl) {
    if (!("w:tab" in n)) continue;
    const a = (n[":@"] as Record<string, string>) ?? {};
    const val = a["@w:val"] ?? "left";
    if (val === "clear" && !retainClears) continue;
    out.push({ val, posTwips: Number(a["@w:pos"] ?? 0), leader: a["@w:leader"] ?? null });
  }
  return out;
}

/** OOXML tabs inherit through paragraph styles and merge at their exact twip position. */
export function resolveParagraphTabStops(styles:import('./index_style_types.js').StyleTable,styleId:string|null,pPr:XNode[]|null):TabStop[]{
 const chain:NonNullable<import('./index_style_types.js').StyleProps['tabStops']>[]=[];
 const visited=new Set<string>();let current=styleId??styles.defaultParagraphStyleId;
 while(current&&!visited.has(current)&&visited.size<64){visited.add(current);const style=styles.byId.get(current);if(!style)break;chain.unshift(style.tabStops??[]);current=style.basedOn;}
 const stops=new Map<number,TabStop>();
 for(const tabs of [...chain,parseTabStops(pPr,true)])for(const tab of tabs){if(tab.val==='clear')stops.delete(tab.posTwips);else stops.set(tab.posTwips,{...tab});}
 return [...stops.values()].sort((a,b)=>a.posTwips-b.posTwips);
}

/** ‏w:spacing من pPr — مدخل الترصيف الرأسي (line بوحدة 240 لكل سطر مفرد،
 *  ‏lineRule: ‏auto (مضاعف) / exact / atLeast (twips)؛ ‏before/after بالـ twips) */
export interface SpacingProps {
  /** وجود عنصر w:spacing نفسه — الوراثة **عنصرية** لا سمّية: العنصر المباشر
   *  (ولو بسمة واحدة) يلغي عنصر النمط كليًا (درس masjid الرأسي: فقرات
   *  ‏after مباشر فقط تُرصف بالمفرد رغم line=276 في النمط) */
  present: boolean;
  line: number | null;
  lineRule: "auto" | "exact" | "atLeast" | null;
  before: number | null;
  after: number | null;
  /** ‏before/afterAutospacing بعد الوراثة. قياس Word OM للحالات الفعلية في
   * corpus أعاد 5pt ثابتة، أي 100twips، مستقلًا عن حجم الخط. */
  beforeAuto?: boolean | null;
  afterAuto?: boolean | null;
  /** ‏line جاء من pPr المباشر (القاعدة الرأسية 9) */
  lineDirect?: boolean;
  /** مصدر line بدقة: ‏pPr مباشر / نمط مسمى / docDefaults — القاعدة 9
   *  (+1 نقطة 600dpi لكل فقرة) تنطبق على docDefaults حصرًا: تعميمها على
   *  وراثة النمط كسر masjid ‏92.7→75.6 وmuqtarah ‏97.9→66.7 (محاكمة 2026-07-14) */
  lineSource?: "ppr" | "style" | "docDefaults" | null;
}

export function spacingProps(pPr: XNode[] | null): SpacingProps {
  const el = pPr ? pPr.find((n) => "w:spacing" in n) : null;
  const sp = el ? ((el[":@"] as Record<string, string>) ?? {}) : null;
  if (!sp) return { present: false, line: null, lineRule: null, before: null, after: null,
    beforeAuto: null, afterAuto: null };
  const auto = (name: string): boolean | null => sp[`@w:${name}`] == null ? null
    : !["0", "false", "off"].includes(sp[`@w:${name}`]!);
  return {
    present: true,
    line: sp["@w:line"] != null ? Number(sp["@w:line"]) : null,
    lineRule: (sp["@w:lineRule"] as SpacingProps["lineRule"]) ?? (sp["@w:line"] != null ? "auto" : null),
    before: sp["@w:before"] != null ? Number(sp["@w:before"]) : null,
    after: sp["@w:after"] != null ? Number(sp["@w:after"]) : null,
    beforeAuto: auto("beforeAutospacing"),
    afterAuto: auto("afterAutospacing"),
  };
}

/** قيمة خاصية on/off في pPr؛ null يعني غيابها واستمرار الوراثة. */
export function pPrFlag(pPr: XNode[] | null, name: string): boolean | null {
  if (!pPr || first(pPr, name) === null) return null;
  const value = findAttr(pPr, name)?.["@w:val"];
  return !["0", "false", "off"].includes(value ?? "");
}
