import { type StyleTable } from './index_style_types.js'
import { type NumberingTable } from './index_numbering.js'
import { type BodyParagraph } from './index_paragraph_types.js'
import { parseDocument } from './index_document.js'

/** يحلّل word/footnotes.xml (أو endnotes) إلى: معرّف الحاشية → فقراتُها.
 *  يُعيد استعمال parseDocument كاملًا (الخطوط/التباعد/الأنماط) بلفّ فقرات كلّ حاشيةٍ في
 *  body مؤقّت — فتُعامَل الحاشيةُ كنصٍّ كامل الحقوق لا كنصٍّ خام. حصاد «الشاملة الذهبية».
 *  الفواصل (separator/continuationSeparator) تُتجاهَل: لا تُربَط بمرجعٍ في المتن. */
export function parseNotes(
  notesXml: string | null, documentXml: string, styles: StyleTable,
  numbering: NumberingTable = new Map(), tag = "w:footnote",
  theme: Map<string, string> = new Map(),
): Map<string, BodyParagraph[]> {
  const out = new Map<string, BodyParagraph[]>();
  if (!notesXml) return out;
  // نلتقط تصريحات النطاقات من جذر المستند ليُحلَّل XML الحاشية بنفس البادئات
  const nsMatch = documentXml.match(/<w:document([^>]*)>/);
  const ns = nsMatch ? nsMatch[1] : ' xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  // مسحٌ نصّيٌّ بحدود وسمٍ حقيقيّة: «<w:footnote » أو «<w:footnote>» فقط — لا الجذر
  // «<w:footnotes>» ولا «<w:footnoteRef/>» الواقع **داخل** الحاشية (وهو ما يكسر أيّ split).
  const open = "<" + tag, close = "</" + tag + ">";
  let pos = 0;
  for (;;) {
    const i = notesXml.indexOf(open, pos);
    if (i < 0) break;
    const after = notesXml[i + open.length];
    if (after !== " " && after !== ">") { pos = i + open.length; continue; }
    const e = notesXml.indexOf(close, i);
    if (e < 0) break;
    const m = notesXml.slice(i, e + close.length);
    pos = e + close.length;
    const openingTag = m.slice(0, m.indexOf(">") + 1);
    const idM = openingTag.match(/w:id="(-?\d+)"/);
    if (!idM) continue;
    // الفاصلان الخاصان (-1/0 غالبًا) يُحفظان أيضًا؛ العارض يستخدم محتواهما
    // إن كان مخصصًا، وإلا يرسم فاصل Word الافتراضي.
    // نزعُ وسمِ الحاشية بلا regex (أسلمُ من الهروب داخل RegExp)
    const inner = m.slice(m.indexOf(">") + 1, m.lastIndexOf("</"));
    const id = idM[1];
    if (!id) continue;
    try {
      const wrapped = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document${ns}><w:body>${inner}</w:body></w:document>`;
      const notePs = parseDocument(wrapped, styles, numbering, theme).paragraphs;
      // نفسُ قاعدة الترويسة: rId داخل حاشيةٍ يُحلّ من footnotes.xml.rels لا من المستند
      const notePart = tag === "w:endnote" ? "endnotes.xml" : "footnotes.xml";
      for (const q of notePs) for (const a of q.anchors ?? []) a.part = notePart;
      out.set(id, notePs);
      // نوعا الفصل دلالةٌ مستقلة عن المعرّف العددي. تستخدم ملفات Word الشائعة
      // -1/0، لكن العقد يعرّف w:type بوصفه المصدر الحقيقي؛ نوفر المفتاحين
      // القياسيين للعارض حتى مع ملفات منتجة بمعرّفات مختلفة.
      const noteType = openingTag.match(/w:type="(separator|continuationSeparator)"/)?.[1];
      if (noteType === "separator") out.set("-1", notePs);
      else if (noteType === "continuationSeparator") out.set("0", notePs);
    } catch { /* حاشيةٌ لا تُحلَّل: تُتجاهَل بدل إسقاط المستند */ }
  }
  return out;
}

/** يحلّل جزءَ ترويسةٍ/تذييل (جذرُه w:hdr أو w:ftr) إلى فقرات، بإعادة استعمال
 *  parseDocument كاملًا (لفُّ محتواه في body مؤقّت). حصاد «الشاملة الذهبية». */
export function parseHeaderFooterPart(
  partXml: string, documentXml: string, styles: StyleTable, numbering: NumberingTable = new Map(),
  theme: Map<string, string> = new Map(), partName: string | null = null,
): BodyParagraph[] {
  const nsMatch = documentXml.match(/<w:document([^>]*)>/);
  const ns = nsMatch ? nsMatch[1] : ' xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const openAt = partXml.indexOf("<w:hdr") >= 0 ? partXml.indexOf("<w:hdr") : partXml.indexOf("<w:ftr");
  if (openAt < 0) return [];
  const gt = partXml.indexOf(">", openAt);
  const closeAt = partXml.lastIndexOf("</");
  if (gt < 0 || closeAt < 0) return [];
  const inner = partXml.slice(gt + 1, closeAt);
  try {
    const wrapped = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document${ns}><w:body>${inner}</w:body></w:document>`;
    const ps = parseDocument(wrapped, styles, numbering, theme).paragraphs;
    // ختمُ الجزء المالك على مراسيه: rId يُحلّ من علاقات هذا الجزء لا المستند
    if (partName) for (const q of ps) for (const a of q.anchors ?? []) a.part = partName;
    return ps;
  } catch { return []; }
}

export function notePreferences(settingsXml: string | null, kind: "footnote" | "endnote") {
  const defaults = kind === "footnote"
    ? { start: 1, restart: "continuous", fmt: "decimal", position: "pageBottom" }
    : { start: 1, restart: "continuous", fmt: "decimal", position: "docEnd" };
  if (!settingsXml) return defaults;
  const block = settingsXml.match(new RegExp(`<w:${kind}Pr\\b[\\s\\S]*?</w:${kind}Pr>`))?.[0];
  if (!block) return defaults;
  const val = (tag: string) => block.match(new RegExp(`<w:${tag}\\b[^>]*w:val="([^"]+)"`))?.[1];
  return {
    start: Number(val("numStart") ?? defaults.start) || defaults.start,
    restart: val("numRestart") ?? defaults.restart,
    fmt: val("numFmt") ?? defaults.fmt,
    position: val("pos") ?? defaults.position,
  };
}

