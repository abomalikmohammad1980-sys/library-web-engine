import { unzipDocxBounded } from './index_package_safety.js';
import { decodeOoxmlXml } from './index_xml_safety.js';
import { type EmbeddedFontFace } from './index_document_types.js'
import { deobfuscateEmbeddedFont } from './index_embedded_fonts.js'

export function openDocx(bytes: Uint8Array): {
  documentXml: string; stylesXml: string | null; settingsXml: string | null;
  numberingXml: string | null; footnotesXml: string | null; endnotesXml: string | null;
  /** أجزاءُ الترويسة/التذييل: اسمُ الجزء (مثل "header1.xml") → محتواه */
  headerFooterParts: Map<string, string>;
  /** علاقاتُ المستند: rId → هدفُه (لحلّ headerReference/footerReference) */
  documentRels: Map<string, string>;
  /** ‏word/theme/theme1.xml — لحلّ w:themeColor */
  themeXml: string | null;
  /** أجزاءُ رسوم SmartArt المرسومة: "diagrams/drawing1.xml" → محتواه */
  diagramDrawings: Map<string, string>;
  /** أجزاء الرسوم البيانية: "charts/chart1.xml" → محتواها. */
  chartParts: Map<string, string>;
  /** علاقاتُ **كلّ جزء**: اسمُ الجزء ("document.xml"/"header1.xml") → (rId → هدف).
   *  لازمٌ لأنّ rId محلّيٌّ لجزئه: rId1 في ترويسة masjid صورةٌ، وفي المستند
   *  عنصرُ customXml — فحلُّه من ملفٍّ واحدٍ يعطي هدفًا خاطئًا. */
  partRels: Map<string, Map<string, string>>;
  /** ملفاتُ وسائط (صور، إلخ): اسمُ الملف (مثل "media/image1.png") → بايتاته */
  mediaFiles: Map<string, Uint8Array>;
  /** الخطوط المضمّنة: اسم الخط → بايتات الملف (TTF/OTF) */
  embeddedFonts: Map<string, EmbeddedFontFace>;
} {
  const files = unzipDocxBounded(bytes);
  const dec = { decode: decodeOoxmlXml };
  const doc = files["word/document.xml"];
  if (!doc) throw new Error("word/document.xml غير موجود");
  const get = (n: string) => (files[n] ? dec.decode(files[n]!) : null);
  const headerFooterParts = new Map<string, string>();
  for (const name of Object.keys(files)) {
    const b = name.match(/^word\/((?:header|footer)\d+\.xml)$/);
    if (b && b[1]) headerFooterParts.set(b[1], dec.decode(files[name]!));
  }
  // علاقاتُ **كلّ جزء** على حدة: rId محلّيٌّ لجزئه. (‏rId1 في ترويسة masjid
  // صورةٌ، وفي المستند عنصرُ customXml — فحلُّه من ملفٍّ واحدٍ يعطي هدفًا خاطئًا.)
  const partRels = new Map<string, Map<string, string>>();
  const readRels = (relsPath: string): Map<string, string> => {
    const out = new Map<string, string>();
    const xml = get(relsPath);
    if (!xml) return out;
    // أدوات التعقيم قد تعيد تسمية namespace الافتراضي إلى ns0 وتستعمل اقتباسًا
    // مفردًا؛ اسم البادئة والاقتباس ليسا جزءًا من دلالة OPC Relationship.
    for (const m of xml.match(/<(?:[\w.-]+:)?Relationship\b[^>]*\/?\s*>/g) ?? []) {
      const id = m.match(/\bId=(['"])(.*?)\1/); const tgt = m.match(/\bTarget=(['"])(.*?)\1/);
      if (id?.[2] && tgt?.[2]) out.set(id[2], tgt[2].replace(/^\/?word\//, "").replace(/^\.\.\//, ""));
    }
    return out;
  };
  for (const name of Object.keys(files)) {
    const m = name.match(/^word\/_rels\/(.+)\.rels$/);
    if (m?.[1]) partRels.set(m[1], readRels(name));
  }
  const documentRels = partRels.get("document.xml") ?? new Map<string, string>();
  // رسومُ SmartArt: الجزءُ المرسوم يحمل الأشكالَ بمواضعها ونصوصِها جاهزةً
  const diagramDrawings = new Map<string, string>();
  for (const name of Object.keys(files)) {
    const m = name.match(/^word\/(diagrams\/drawing\d+\.xml)$/);
    if (m?.[1]) diagramDrawings.set(m[1], dec.decode(files[name]!));
  }
  const chartParts = new Map<string, string>();
  for (const name of Object.keys(files)) {
    const m = name.match(/^word\/(charts\/chart\d+\.xml)$/);
    if (m?.[1]) chartParts.set(m[1], dec.decode(files[name]!));
  }
  // ملفاتُ الوسائط: بايتات الصور/الأصوات الخام — لحلّ a:blip r:embed
  const mediaFiles = new Map<string, Uint8Array>();
  for (const name of Object.keys(files)) {
    const m = name.match(/^word\/media\/(.+)$/);
    if (m?.[1]) mediaFiles.set(m[1], files[name]!);
  }
  // الخطوط المضمّنة: بايتات ملفات TTF/OTF من word/fonts/
  const embeddedFonts = new Map<string, EmbeddedFontFace>();
  const fontFaces = new Map<string, { key: string; family: string | null; style: EmbeddedFontFace["style"]; weight: EmbeddedFontFace["weight"] }>();
  const fontTable = get("word/fontTable.xml");
  const fontRels = partRels.get("fontTable.xml") ?? new Map<string, string>();
  for (const font of fontTable?.matchAll(/<w:font\b([^>]*)>([\s\S]*?)<\/w:font>/g) ?? []) {
    const family = font[1]!.match(/w:name="([^"]+)"/)?.[1] ?? null;
    for (const m of font[2]!.matchAll(/<w:embed(?:Regular|Bold|Italic|BoldItalic)\b([^>]*)>/g)) {
      const relId = m[1]!.match(/r:id="([^"]+)"/)?.[1];
      const key = m[1]!.match(/w:fontKey="([^"]+)"/)?.[1];
      const target = relId ? fontRels.get(relId) : undefined;
      const kind = m[0]!.match(/<w:embed(Regular|Bold|Italic|BoldItalic)/)?.[1] ?? "Regular";
      if (target && key) fontFaces.set(target.replace(/^\.\//, ""), {
        key, family, style: kind.includes("Italic") ? "italic" : "normal",
        weight: kind.includes("Bold") ? "700" : "normal",
      });
    }
  }
  for (const name of Object.keys(files)) {
    const m = name.match(/^word\/fonts\/(.+\.(ttf|otf|ttc|odttf))$/i);
    if (m?.[1]) {
      const target = `fonts/${m[1]}`;
      const face = fontFaces.get(target) ?? { key: "", family: null, style: "normal" as const, weight: "normal" as const };
      embeddedFonts.set(m[1], {
        data: face.key ? deobfuscateEmbeddedFont(files[name]!, face.key) : files[name]!,
        family: face.family, style: face.style, weight: face.weight,
      });
    }
  }
  return {
    documentXml: dec.decode(doc),
    stylesXml: get("word/styles.xml"),
    settingsXml: get("word/settings.xml"),
    themeXml: get("word/theme/theme1.xml"),
    numberingXml: get("word/numbering.xml"),
    footnotesXml: get("word/footnotes.xml"),
    endnotesXml: get("word/endnotes.xml"),
    headerFooterParts, documentRels, partRels, diagramDrawings, chartParts, mediaFiles, embeddedFonts,
  };
}

