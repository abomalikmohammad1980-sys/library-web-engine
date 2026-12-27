import { type DocumentModelV0 } from './index_document_types.js'
import { openDocx } from './index_package.js'
import { documentPartContext } from './index_part_context.js'
import { parseTheme } from './index_theme.js'
import { parseStyles } from './index_styles.js'
import { parseNumbering } from './index_numbering.js'
import { parseDocument } from './index_document.js'
import { compatibilityMode, defaultTabStop } from './index_settings.js'
import { parseNotes, notePreferences, parseHeaderFooterPart } from './index_notes.js'

export function extractFromDocx(bytes: Uint8Array): DocumentModelV0 {
  const { documentXml, stylesXml, settingsXml, numberingXml, footnotesXml, endnotesXml,
    headerFooterParts, documentRels, themeXml, partRels, diagramDrawings, chartParts,
    mediaFiles, embeddedFonts } = openDocx(bytes);
  documentPartContext.partRelsRef = partRels; documentPartContext.diagramsRef = diagramDrawings; documentPartContext.chartsRef = chartParts;
  documentPartContext.partNameRef = "document.xml";
  const theme = parseTheme(themeXml);
  const styles = parseStyles(stylesXml, theme);
  const numbering = parseNumbering(numberingXml);
  const model = parseDocument(documentXml, styles, numbering, theme, documentRels);
  // sectPr يحمل r:id، بينما headerFooters مفهرسة باسم الجزء. إبقاء rId كان
  // يجعل scene لا يجد أي رأس/تذييل حقيقي رغم نجاح استخراجه.
  const resolveMarginRef = (rid: string): string => {
    const target = documentRels.get(rid) ?? rid;
    return target.replace(/^\.\.\//, "").replace(/^word\//, "");
  };
  for (const section of model.sections) {
    if (section.headerRefs) section.headerRefs = Object.fromEntries(
      Object.entries(section.headerRefs).map(([kind, rid]) => [kind, resolveMarginRef(rid)]));
    if (section.footerRefs) section.footerRefs = Object.fromEntries(
      Object.entries(section.footerRefs).map(([kind, rid]) => [kind, resolveMarginRef(rid)]));
  }
  model.compatibilityMode = compatibilityMode(settingsXml);
  model.defaultTabStop = defaultTabStop(settingsXml);
  // Print-layout pages must not show a stored document background unless
  // settings explicitly enables it (ISO 29500 displayBackgroundShape).
  const backgroundSetting = (settingsXml ?? "").match(/<w:displayBackgroundShape\b([^>]*)>/)?.[1];
  const backgroundEnabled = backgroundSetting !== undefined
    && !/\bw:val\s*=\s*["'](?:0|false|off)["']/i.test(backgroundSetting);
  if (!backgroundEnabled) delete model.pageBackground;
  model.numbering = numbering;
  // نصوصُ الحواشي/التعليقات — تُرصَّف أسفل الصفحة التي فيها مرجعُها
  model.footnotes = parseNotes(footnotesXml, documentXml, styles, numbering, "w:footnote", theme);
  model.endnotes = parseNotes(endnotesXml, documentXml, styles, numbering, "w:endnote", theme);
  model.noteSettings = {
    footnote: notePreferences(settingsXml, "footnote"),
    endnote: notePreferences(settingsXml, "endnote"),
  };
  // أرقام المراجع تُحسم بعد معرفة settings.xml: البداية وإعادة البدء لكل صفحة/مقطع.
  const counters = {
    footnote: model.noteSettings.footnote.start - 1,
    endnote: model.noteSettings.endnote.start - 1,
  };
  let previousSection = -1;
  for (let pi = 0; pi < model.paragraphs.length; pi++) {
    const paragraph = model.paragraphs[pi]!;
    const sectionChanged = previousSection >= 0 && paragraph.sectionIndex !== previousSection;
    previousSection = paragraph.sectionIndex;
    for (const kind of ["footnote", "endnote"] as const) {
      const local = model.sections[paragraph.sectionIndex]?.[`${kind}Pr`];
      const pref = { ...model.noteSettings[kind], ...local };
      if ((pref.restart === "eachPage" && paragraph.pageBreakBefore && pi > 0)
          || (sectionChanged && (pref.restart === "eachSect" || local?.start != null)))
        counters[kind] = pref.start - 1;
    }
    for (const run of paragraph.runs) {
      const ref = run.noteRef;
      if (!ref) continue;
      const kind = ref.kind === "endnote" ? "endnote" : "footnote";
      const local = model.sections[paragraph.sectionIndex]?.[`${kind}Pr`];
      const pref = { ...model.noteSettings[kind], ...local };
      if (!ref.custom) ref.num = ++counters[kind];
      ref.fmt = pref.fmt;
    }
  }
  // الترويسات/التذييلات: كلُّ جزءٍ يُحلَّل فقراتٍ، وrId يُربَط باسم جزئه
  model.relTargets = documentRels;
  model.partRels = partRels;
  model.mediaFiles = mediaFiles;
  model.embeddedFonts = embeddedFonts;
  const evenOdd = (settingsXml ?? "").match(/<w:evenAndOddHeaders\b([^>]*)\/?\s*>/);
  const evenOddVal = evenOdd?.[1]?.match(/w:val="([^"]+)"/)?.[1];
  model.evenAndOddHeaders = Boolean(evenOdd)
    && !["0", "false", "off"].includes(evenOddVal ?? "");
  for (const [name, xml] of headerFooterParts)
    model.headerFooters.set(name, parseHeaderFooterPart(xml, documentXml, styles, numbering, theme, name));
  return model;
}

export {normalizeWordPageText,matchesWordPageParagraph,alignWordParagraphIndices,wordComparableSymbolText,wordInlineSourceOffsets} from './word_page_alignment.js'
export { type EffectiveRun, type PageFieldKind, pageFieldKind, styleRefField } from './index_run_types.js'
export { type MathNode, type BodyParagraph } from './index_paragraph_types.js'
export { type TableCellCtx, type BorderSide, type Borders4, parseBorders, type TabStop, type TocRow } from './index_table_types.js'
export { type FloatAnchor } from './index_anchor_types.js'
export { type NativeWordTableRow, type SectionGeometry, type NotePreferences, type DocumentModelV0, type EmbeddedFontFace } from './index_document_types.js'
export { relativeSize } from './index_sizes.js'
export { canonicalizeOoxmlPrefixes, type XNode } from './index_xml.js'
export { parseMathNodes, mathPlainText } from './index_math.js'
export { deobfuscateEmbeddedFont } from './index_embedded_fonts.js'
export { openDocx } from './index_package.js'
export { type NumLevelProps, type NumberingTable, parseNumbering } from './index_numbering.js'
export { compatibilityMode, defaultTabStop } from './index_settings.js'
export { type StyleProps, type StyleTable, type TableStyleRegion, type TableStyleProps } from './index_style_types.js'
export { type SpacingProps } from './index_paragraph_properties.js'
export { parseTheme } from './index_theme.js'
export { type RunLook, rPrLook } from './index_run_look.js'
export { parseStyles } from './index_styles.js'
export { parseChart } from './index_charts.js'
export { parseDocument } from './index_document.js'
export { parseNotes, parseHeaderFooterPart } from './index_notes.js'

