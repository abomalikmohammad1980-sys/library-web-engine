import { createTableFlattener } from './index_tables.js'
import { createParagraphParser } from './index_paragraphs.js'
import { type StyleTable } from './index_style_types.js'
import { type NumberingTable } from './index_numbering.js'
import { type DocumentModelV0, type SectionGeometry, type NotePreferences } from './index_document_types.js'
import { parseOoxml, first, type XNode, collectDeep } from './index_xml.js'
import { findAttr, drawingRoots } from './index_drawing_xml.js'
import { parseBorders } from './index_table_types.js'
import { type BodyParagraph } from './index_paragraph_types.js'
import { tableStyleRegionForCell, resolveViaStyle, overlaySpacing } from './index_style_resolution.js'
import { pPrFlag, indProps, resolveSymChar, sourceSymChar, parseTabStops, spacingProps } from './index_paragraph_properties.js'
import { rPrProps, rPrLook } from './index_run_look.js'
import { parseMathNodes, mathPlainText } from './index_math.js'
import { pageFieldKind, styleRefField } from './index_run_types.js'
import { documentPartContext } from './index_part_context.js'
import { parseChart } from './index_charts.js'
import { parseTextBox } from './index_textbox.js'
import { imageEffectsOf } from './index_image_effects.js'
import { parseDiagramDrawing } from './index_diagrams.js'
import { parseVmlShapes } from './index_vml_shapes.js'
import { relativeSize } from './index_sizes.js'
import { drawingGradient, themeGradient, applyTintShade } from './index_drawing_color.js'

export function parseDocument(
  documentXml: string, styles: StyleTable,
  numbering: NumberingTable = new Map(),
  theme: Map<string, string> = new Map(),
  rels?: Map<string, string>,
): DocumentModelV0 {
  const root = parseOoxml(documentXml);
  const doc = first(root, "w:document");
  const body = doc ? first(doc, "w:body") : null;
  if (!body) throw new Error("w:body غير موجود");

  const DEFAULT_GEO: SectionGeometry = {
    pageWTwips: 11906, pageHTwips: 16838, marLeftTwips: 1440, marRightTwips: 1440,
    marTopTwips: 1440, marBottomTwips: 1440, columnTwips: 9026,
    colCount: 1, colSpaceTwips: 708, colWidthTwips: 9026,
    pgNumFmt: null, pgNumStart: null, sectStart: "nextPage",
    docGridLinePitch: null, docGridType: null,
  };
  function geomFrom(sectPr: XNode[] | null): SectionGeometry {
    if (!sectPr) return DEFAULT_GEO;
    const pgSz = findAttr(sectPr, "w:pgSz");
    const pgMar = findAttr(sectPr, "w:pgMar");
    const w = Number(pgSz?.["@w:w"] ?? DEFAULT_GEO.pageWTwips);
    const h = Number(pgSz?.["@w:h"] ?? DEFAULT_GEO.pageHTwips);
    const l = Number(pgMar?.["@w:left"] ?? DEFAULT_GEO.marLeftTwips);
    const r = Number(pgMar?.["@w:right"] ?? DEFAULT_GEO.marRightTwips);
    const t = Number(pgMar?.["@w:top"] ?? DEFAULT_GEO.marTopTwips);
    const b = Number(pgMar?.["@w:bottom"] ?? DEFAULT_GEO.marBottomTwips);
    const headerRefs: Record<string, string> = {}, footerRefs: Record<string, string> = {};
    for (const node of sectPr) {
      for (const [key, bag] of [["w:headerReference", headerRefs], ["w:footerReference", footerRefs]] as const) {
        if (!(key in node)) continue;
        const a = (node[":@"] as Record<string, string>) ?? {};
        const ty = a["@w:type"] ?? "default";
        const rid = a["@r:id"];
        if (rid) (bag as Record<string, string>)[ty] = rid;
      }
    }
    // ‏w:cols: أعمدة متساوية أو قائمة w:col صريحة عندما equalWidth="0".
    const colsAttr = findAttr(sectPr, "w:cols");
    const colsNode = first(sectPr, "w:cols");
    const explicitColumns = (colsNode ?? []).flatMap(node => {
      if (!("w:col" in node)) return [];
      const attrs = (node[":@"] as Record<string, string>) ?? {};
      const widthTwips = Number(attrs["@w:w"]);
      if (!Number.isFinite(widthTwips) || widthTwips <= 0) return [];
      const spaceAfterTwips = Number(attrs["@w:space"] ?? colsAttr?.["@w:space"] ?? 0);
      return [{ widthTwips, spaceAfterTwips: Number.isFinite(spaceAfterTwips) ? spaceAfterTwips : 0 }];
    });
    const colCount = Math.max(1, explicitColumns.length || Number(colsAttr?.["@w:num"] ?? 1) || 1);
    const colSpaceTwips = Number(colsAttr?.["@w:space"] ?? 708);
    const usable = w - l - r;
    const colWidthTwips = explicitColumns[0]?.widthTwips ?? (colCount > 1
      ? Math.floor((usable - colSpaceTwips * (colCount - 1)) / colCount) : usable);
    const notePr = (kind: "footnote" | "endnote"): Partial<NotePreferences> | undefined => {
      const host = first(sectPr, `w:${kind}Pr`);
      if (!host) return undefined;
      const val = (tag: string) => findAttr(host, `w:${tag}`)?.["@w:val"];
      const out: Partial<NotePreferences> = {};
      const start = val("numStart");
      if (start != null && Number.isFinite(Number(start))) out.start = Number(start);
      const restart = val("numRestart"); if (restart) out.restart = restart;
      const fmt = val("numFmt"); if (fmt) out.fmt = fmt;
      const position = val("pos"); if (position) out.position = position;
      return Object.keys(out).length ? out : undefined;
    };
    const footnotePr = notePr("footnote");
    const endnotePr = notePr("endnote");
    return { pageWTwips: w, pageHTwips: h, marLeftTwips: l, marRightTwips: r,
      marTopTwips: t, marBottomTwips: b, columnTwips: colWidthTwips,
      colCount, colSpaceTwips, colWidthTwips,
      ...(explicitColumns.length ? { explicitColumns } : {}),
      headerRefs, footerRefs,
      pgNumFmt: findAttr(sectPr, "w:pgNumType")?.["@w:fmt"] ?? null,
      pgNumStart: findAttr(sectPr, "w:pgNumType")?.["@w:start"] != null
        ? Number(findAttr(sectPr, "w:pgNumType")!["@w:start"]) : null,
      sectStart: findAttr(sectPr, "w:type")?.["@w:val"] ?? "nextPage",
      docGridLinePitch: findAttr(sectPr, "w:docGrid")?.["@w:linePitch"] != null
        ? Number(findAttr(sectPr, "w:docGrid")!["@w:linePitch"]) : null,
      docGridType: findAttr(sectPr, "w:docGrid")?.["@w:type"] ?? null,
      headerDistTwips: Number(pgMar?.["@w:header"] ?? 720),
      footerDistTwips: Number(pgMar?.["@w:footer"] ?? 720),
      titlePg: first(sectPr, "w:titlePg") !== null,
      ...(footnotePr ? { footnotePr } : {}),
      ...(endnotePr ? { endnotePr } : {}),
      ...(() => {
        const pgBorders = collectDeep(sectPr, "w:pgBorders")[0];
        if (!pgBorders) return { pageBorders: null };
        return {
          pageBorders: parseBorders(pgBorders.node),
          pageBorderOffsetFrom: (pgBorders.attrs["@w:offsetFrom"] === "text" ? "text" : "page") as "page" | "text",
          pageBorderDisplay: (pgBorders.attrs["@w:display"] ?? "allPages") as "allPages" | "firstPage" | "notFirstPage",
          pageBorderZOrder: (pgBorders.attrs["@w:zOrder"] === "back" ? "back" : "front") as "front" | "back",
        };
      })() };
  }
  const sections: SectionGeometry[] = [];
  let pendingFrom = 0; // أول فقرة لم يُسند مقطعها بعد

  const paragraphs: BodyParagraph[] = [];
  let idx = 0;
  // كسرُ الصفحة المعلَّق: يُنقَل من فقرةٍ حاملةٍ للكسر (أو حدِّ مقطع) إلى الفقرة
  // المرصَّفة التالية. الفقرات غير المرصَّفة (فارغة/صور) لا تستهلكه بل تُمرِّره. generic.
  let pendingBreaks = 0;
  // عدّادا الحواشي/التعليقات: **تسلسليّان بترتيب الظهور** في المتن (لا بـw:id)
  const footnoteSeq = { n: 0 }, endnoteSeq = { n: 0 };
  // تسطيح الكتل: فقرات المستوى الأعلى + فقرات خلايا الجداول (w:tbl>w:tr>w:tc>w:p) بترتيب
  // المستند — لإدراج محتوى الجداول في التدفّق (حصاد «الشاملة الذهبية»؛ التخطيط الشبكيّ
  // الكامل لاحقًا، لكنّ المحتوى يحضر ويُقاس). التداخل يُعالَج تكراريًّا.
  let tableCounter = 0;
  const MAX_TABLE_NESTING = 16;
  const flattenBlocks = createTableFlattener({
    get first(){return first},
    get flattenBlocks(){return flattenBlocks},
    get MAX_TABLE_NESTING(){return MAX_TABLE_NESTING},
    get findAttr(){return findAttr},
    get styles(){return styles},
    get parseBorders(){return parseBorders},
    get collectDeep(){return collectDeep},
    get tableCounter(){return tableCounter}, set tableCounter(value){tableCounter=value},
    get tableStyleRegionForCell(){return tableStyleRegionForCell},
  });
  createParagraphParser({
    get flattenBlocks(){return flattenBlocks},
    get body(){return body!},
    get idx(){return idx}, set idx(value){idx=value},
    get first(){return first},
    get findAttr(){return findAttr},
    get resolveViaStyle(){return resolveViaStyle},
    get styles(){return styles},
    get pPrFlag(){return pPrFlag},
    get numbering(){return numbering},
    get indProps(){return indProps},
    get rPrProps(){return rPrProps},
    get theme(){return theme},
    get rPrLook(){return rPrLook},
    get parseMathNodes(){return parseMathNodes},
    get mathPlainText(){return mathPlainText},
    get pageFieldKind(){return pageFieldKind},
    get styleRefField(){return styleRefField},
    get rels(){return rels},
    get resolveSymChar(){return resolveSymChar},
    get sourceSymChar(){return sourceSymChar},
    get endnoteSeq(){return endnoteSeq},
    get footnoteSeq(){return footnoteSeq},
    get drawingRoots(){return drawingRoots},
    get collectDeep(){return collectDeep},
    get partRelsRef(){return documentPartContext.partRelsRef},
    get partNameRef(){return documentPartContext.partNameRef},
    get chartsRef(){return documentPartContext.chartsRef},
    get parseChart(){return parseChart},
    get parseTextBox(){return parseTextBox},
    get imageEffectsOf(){return imageEffectsOf},
    get diagramsRef(){return documentPartContext.diagramsRef},
    get parseDiagramDrawing(){return parseDiagramDrawing},
    get parseVmlShapes(){return parseVmlShapes},
    get relativeSize(){return relativeSize},
    get drawingGradient(){return drawingGradient},
    get themeGradient(){return themeGradient},
    get parseBorders(){return parseBorders},
    get applyTintShade(){return applyTintShade},
    get parseTabStops(){return parseTabStops},
    get pendingBreaks(){return pendingBreaks}, set pendingBreaks(value){pendingBreaks=value},
    get spacingProps(){return spacingProps},
    get overlaySpacing(){return overlaySpacing},
    get paragraphs(){return paragraphs},
    get sections(){return sections},
    get geomFrom(){return geomFrom},
    get pendingFrom(){return pendingFrom}, set pendingFrom(value){pendingFrom=value},
  })()
  // ‏sectPr الـbody يختم المقطع الأخير (البقية كلها له)
  sections.push(geomFrom(first(body, "w:sectPr")));
  for (let k = pendingFrom; k < paragraphs.length; k++)
    paragraphs[k]!.sectionIndex = sections.length - 1;
  // غيابُ header/footerReference في مقطع Word يعني «Link to Previous»، لا
  // غيابَ الرأس أو التذييل. نورّث كل نوع على حدة، مع إبقاء المرجع المحلي مقدّمًا.
  for (let i = 1; i < sections.length; i++) {
    const prev = sections[i - 1]!;
    const cur = sections[i]!;
    cur.headerRefs = { ...(prev.headerRefs ?? {}), ...(cur.headerRefs ?? {}) };
    cur.footerRefs = { ...(prev.footerRefs ?? {}), ...(cur.footerRefs ?? {}) };
  }
  // ‏w:type يصف كيف يبدأ المقطع المالك له. أول فقرة ذات sectionIndex=i هي
  // موضع الحد مع السابق؛ continuous يبقى في الورقة نفسها، والبقية حد صفحة.
  for (let i = 1; i < sections.length; i++) {
    if (sections[i]!.sectStart === "continuous") continue;
    const firstParagraph = paragraphs.find(paragraph => paragraph.sectionIndex === i);
    if (!firstParagraph) continue;
    firstParagraph.pageBreaksBefore = (firstParagraph.pageBreaksBefore ?? 0) + 1;
    firstParagraph.pageBreakBefore = true;
  }
  // الفهارس اليدوية قد تكون سلسلة صفوف tab+رقم بلا TOC style ولا leader
  // مباشر (التوقف موروث/افتراضي). لا نرقّي سطرًا منفردًا؛ السلسلة الطويلة
  // وحدها دلالة جدول محتويات يدوي، ونستعير موضع التوقف من أي صف TOC صريح فيها.
  for (let start = 0; start < paragraphs.length;) {
    const candidate = (paragraph: BodyParagraph) => !paragraph.tableCell
      && paragraph.tabAt.length === 1
      && /^.+\t\s*[0-9٠-٩]+\s*$/u.test(paragraph.text.trim());
    if (!candidate(paragraphs[start]!)) { start++; continue; }
    let end = start + 1;
    while (end < paragraphs.length && candidate(paragraphs[end]!)) end++;
    if (end - start >= 3) {
      const explicit = paragraphs.slice(start, end).find(paragraph => paragraph.toc);
      const rightTabTwips = explicit?.toc?.rightTabTwips ?? 0;
      for (let i = start; i < end; i++) if (!paragraphs[i]!.toc) {
        const paragraph = paragraphs[i]!;
        const split = paragraph.text.lastIndexOf("\t");
        paragraph.toc = { entry: paragraph.text.slice(0, split).trim(),
          pageNum: paragraph.text.slice(split + 1).trim(), leader: "dot", rightTabTwips };
      }
    }
    start = end;
  }
  const section = sections[sections.length - 1]!;
  const pageBackground = documentXml.match(/<w:background\b[^>]*\bw:color="([0-9A-Fa-f]{6})"/)?.[1]
    ?.toUpperCase();
  return { section, sections, paragraphs, compatibilityMode: 11, defaultTabStop: 720,
    ...(pageBackground ? { pageBackground } : {}),
    footnotes: new Map(), endnotes: new Map(), numbering,
    headerFooters: new Map(), relTargets: new Map(),
    evenAndOddHeaders: false, partRels: new Map(), mediaFiles: new Map(), embeddedFonts: new Map() };
}

