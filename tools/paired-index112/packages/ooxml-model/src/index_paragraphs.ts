import { createRunParser } from './index_runs.js'
import {resolveParagraphTabStops} from './index_paragraph_properties.js'
import type { EffectiveRun, PageFieldKind, MathNode, BodyParagraph, TableCellCtx, BorderSide, Borders4, TabStop, TocRow, FloatAnchor, SectionGeometry, NotePreferences, DocumentModelV0, EmbeddedFontFace, XNode, NumLevelProps, NumberingTable, StyleProps, StyleTable, TableStyleRegion, TableStyleProps, SpacingProps, RunLook } from './index.js'

export function createParagraphParser(context: {
  readonly flattenBlocks: (nodes: XNode[], ctx?: TableCellCtx | null, depth?: number, sharedCellBlock?: { value: number; }) => { node: XNode; cell: TableCellCtx | null; }[]
  readonly body: XNode[]
  idx: number
  readonly first: (node: XNode[], name: string) => XNode[] | null
  readonly findAttr: (parent: XNode[], name: string) => Record<string, string> | null
  readonly resolveViaStyle: (table: StyleTable, styleId: string | null, includeDefaults?: boolean, includeFontDefaults?: boolean) => { numId?:string|null; ilvl?:string|null; sz: number | null; family: string | null; jc: string | null; bidi: boolean | null; suppressAutoHyphens: boolean | null; outlineLevel: number | null; keepNext: boolean | null; keepLines: boolean | null; contextualSpacing: boolean | null; widowControl: boolean | null; snapToGrid: boolean | null; indLeft: number; indRight: number; indFirstLine: number; spacing: SpacingProps; look: RunLook; }
  readonly styles: StyleTable
  readonly pPrFlag: (pPr: XNode[] | null, name: string) => boolean | null
  readonly numbering: NumberingTable
  readonly indProps: (pPr: XNode[] | null) => { indLeft: number | null; indRight: number | null; indFirstLine: number | null; }
  readonly rPrProps: (rpr: XNode[] | null, theme?: Map<string, string>) => { sz: number | null; family: string | null; }
  readonly theme: Map<string, string>
  readonly rPrLook: (rpr: XNode[] | null, theme: Map<string, string>) => RunLook
  readonly parseMathNodes: (nodes: XNode[]) => MathNode
  readonly mathPlainText: (node: MathNode) => string
  readonly pageFieldKind: (instruction: string) => PageFieldKind | null
  readonly styleRefField: (instruction: string, styles: StyleTable) => string | null
  readonly rels: Map<string, string> | undefined
  readonly resolveSymChar: (font: string | undefined, charHex: string | undefined) => string | null
  readonly sourceSymChar: (font: string | undefined, charHex: string | undefined) => string | null
  readonly endnoteSeq: { n: number; }
  readonly footnoteSeq: { n: number; }
  readonly drawingRoots: (t: XNode) => XNode[][]
  readonly collectDeep: (nodes: XNode[], name: string) => { node: XNode[]; attrs: Record<string, string>; }[]
  readonly partRelsRef: Map<string, Map<string, string>>
  readonly partNameRef: string | null
  readonly chartsRef: Map<string, string>
  readonly parseChart: (xml: string, theme: Map<string, string>) => NonNullable<FloatAnchor["chart"]>
  readonly parseTextBox: (shape: XNode[], styles: StyleTable, numbering: NumberingTable, theme?: Map<string, string>) => BodyParagraph[] | undefined
  readonly imageEffectsOf: (node: XNode[], theme: Map<string, string>) => FloatAnchor["imageEffects"] | undefined
  readonly diagramsRef: Map<string, string>
  readonly parseDiagramDrawing: (xml: string, theme: Map<string, string>, scale: number) => NonNullable<FloatAnchor["diagram"]>
  readonly parseVmlShapes: (pict: XNode[], styles: StyleTable, numbering: NumberingTable, theme: Map<string, string>) => FloatAnchor[]
  readonly relativeSize: (from: string | undefined, rawPct: unknown) => { from: string; pct: number; } | undefined
  readonly drawingGradient: (node: XNode[] | undefined, theme: Map<string, string>) => { angle: number; stops: { pos: number; color: string; }[]; } | undefined
  readonly themeGradient: (theme: Map<string, string>, idx: string | undefined, placeholder: string | null) => { angle: number; stops: { pos: number; color: string; }[]; } | undefined
  readonly parseBorders: (node: XNode[]) => Borders4
  readonly applyTintShade: (hex: string, tint?: string, shade?: string) => string
  readonly parseTabStops: (pPr: XNode[] | null) => TabStop[]
  pendingBreaks: number
  readonly spacingProps: (pPr: XNode[] | null) => SpacingProps
  readonly overlaySpacing: (base: SpacingProps, higher: SpacingProps) => SpacingProps
  readonly paragraphs: BodyParagraph[]
  readonly sections: SectionGeometry[]
  readonly geomFrom: (sectPr: XNode[] | null) => SectionGeometry
  pendingFrom: number
}) {
  const levelLinks=new Map<string,string>();
  for(const [key,props] of context.numbering)if(props.paragraphStyleId){const [num,level]=key.split("/");const link=`${num}/${props.paragraphStyleId}`;if(!levelLinks.has(link))levelLinks.set(link,level!);}
  return () => {
for (const child of context.flattenBlocks(context.body)) {
    const tableCell = child.cell;
    const p = child.node["w:p"] as XNode[];
    context.idx++;

    const pPr = context.first(p, "w:pPr");
    const styleId = pPr ? (context.findAttr(pPr, "w:pStyle")?.["@w:val"] ?? null) : null;
    // فقرة بلا pStyle ترث نمط الفقرة الافتراضي (Normal) قبل docDefaults
    const styleProps = context.resolveViaStyle(context.styles, styleId ?? context.styles.defaultParagraphStyleId);
    // ‏w:bidi خاصية فقرة موروثة: المباشر يتقدم، ثم سلسلة النمط، ثم docDefaults.
    // غيابها في الجميع فقط يعني LTR.
    const conditionalStyle = tableCell?.conditionalStyle;
    const bidi = context.pPrFlag(pPr, "w:bidi") ?? conditionalStyle?.bidi ?? styleProps.bidi ?? false;
    // ‏w:jc: المباشر يتقدم وإلا فمن سلسلة النمط (درس tadris para87)
    const directJc = pPr ? context.findAttr(pPr, "w:jc")?.["@w:val"] : undefined;
    const jc = directJc ?? conditionalStyle?.jc ?? styleProps.jc;
    // ترقيم الفقرة: تقدمات مستوى الترقيم تتوسط الأسبقية (مباشر > ترقيم > نمط)
    const numPr = pPr ? context.first(pPr, "w:numPr") : null;
    const numId = (numPr ? context.findAttr(numPr, "w:numId")?.["@w:val"] : null) ?? styleProps.numId ?? null;
    const directLevel = numPr ? context.findAttr(numPr, "w:ilvl")?.["@w:val"] : null;
    const linkedStyles=new Set<string>();
    let linkedStyle=styleId ?? context.styles.defaultParagraphStyleId;
    while(linkedStyle && !linkedStyles.has(linkedStyle) && linkedStyles.size<12){linkedStyles.add(linkedStyle);linkedStyle=context.styles.byId.get(linkedStyle)?.basedOn ?? null;}
    let linkedLevel:string|undefined;
    for(const candidateStyle of linkedStyles){linkedLevel=levelLinks.get(`${numId}/${candidateStyle}`);if(linkedLevel!=null)break;}
    const ilvl = directLevel ?? linkedLevel ?? styleProps.ilvl ?? "0";
    const numbered = numId != null && numId !== "0";
    const numProps = numbered ? (context.numbering.get(`${numId}/${ilvl}`) ?? null) : null;
    // ‏w:ind: المباشر على الفقرة يتقدم؛ وإلا فمن الترقيم؛ وإلا فسلسلة النمط
    const own = context.indProps(pPr);
    const indLeft = own.indLeft ?? numProps?.indLeft ?? styleProps.indLeft;
    const indRight = own.indRight ?? numProps?.indRight ?? styleProps.indRight;
    const indFirstLine = own.indFirstLine ?? numProps?.indFirstLine ?? styleProps.indFirstLine;
    const pPrRPrNode = pPr ? context.first(pPr, "w:rPr") : null;
    const pPrRPr = context.rPrProps(pPrRPrNode, context.theme);
    // خط علامة الترقيم بشريحة ASCII (أرقام «1.» لاتينية الشريحة!) — من
    // ‏rFonts ascii في rPr علامة الفقرة (حل لغز 586: ‏asc(Simplified)=1.18em)
    const directMarkAsciiFamily = pPr
      ? context.findAttr(context.first(pPr, "w:rPr") ?? [], "w:rFonts")?.["@w:ascii"]
      : undefined;
    const markAsciiFamily = directMarkAsciiFamily ?? numProps?.markerFamily ?? null;
    const markSz = pPrRPr.sz ?? conditionalStyle?.sz ?? styleProps.sz ?? null;
    // ملحوظة: طيّ lvl/rPr.sz هنا نتيجة سلبية مقيسة (tadris ‏96.1→93.7) —
    // الحقل مكشوف في NumberingTable لمن يحتاجه، بلا مشاركة في ارتفاع السطر.
    const markEmTwips = markSz != null ? markSz * 10 : null;
    const markLook: RunLook = { ...styleProps.look, ...conditionalStyle?.look, ...context.rPrLook(pPrRPrNode, context.theme) };
    const paragraphMark = {
      family: pPrRPr.family ?? conditionalStyle?.family ?? styleProps.family,
      emTwips: markEmTwips, bold: Boolean(markLook.bold), italic: Boolean(markLook.italic),
    };

    let excluded = false as BodyParagraph["excluded"];
    const runs: EffectiveRun[] = [];
    const anchors: FloatAnchor[] = [];
    // كسرُ الصفحة الصريح (w:br type=page): قبل نصّ الفقرة = هي على صفحةٍ جديدة؛
    // بعد نصّها (أو فقرة فارغة) = التالية على صفحةٍ جديدة. sawText يفرّق الحالتين.
    let sawText = false, leadingPageBreaks = 0, trailingPageBreaks = 0;
    let lastPageBreakKind: "explicit" | "rendered" | null = null;
    let columnBreak = false;
    const columnBreakPositions: number[] = [];
    const tabTextPositions: number[] = []; // مواضع w:tab في نصّ الفقرة (لتقسيم TOC)
    const ptabPositions: BodyParagraph["ptabAt"] = []; // مواضعُ w:ptab المطلقة
    let paraTextLen = 0; // طول نصّ الفقرة المتراكم عبر الرنّات (لموضع w:tab الصحيح)
    let inlineImageHTwips = 0; // أطول صورةٍ سطريّة (تحجز صندوق سطر)
    let hasDrawing = false; // صورة/شكل — يُقصى فقط إن كانت الفقرة صورةً خالصةً بلا نصّ
    const recordLeadingPageBreak = () => {
      leadingPageBreaks++;
      // كل مرساة قُرئت قبل الحد تبقى في الورقة السابقة؛ المراسي اللاحقة
      // تنتمي إلى صفحة النص الجديدة. التكرار يحفظ أكثر من صفحة فارغة.
      for (const anchor of anchors) anchor.pageOffset = (anchor.pageOffset ?? 0) - 1;
    };
    let fldDepth = 0, fldInResult = false, fldResultMarked = false;
    let fldKind: string | null = null, fldInstruction = "";
    // نُسطِّح الرنّات: المستوى الأعلى + رنّات داخل w:hyperlink (فهارس TOC تلفّ رقم
    // الصفحة بـPAGEREF في hyperlink) + رنّات fldSimple. هكذا يكتمل نصّ صفّ الفهرس.
    const runNodes: XNode[] = [];
    const hyperlinkRids: (string | null)[] = []; // rId الرابط لكل runNode
    const simpleFieldKinds: (string | null)[] = [];
    const collectInlineNodes = (
      nodes: XNode[], inheritedHref: string | null = null, inheritedField: string | null = null,
    ): void => {
      for (const rNode of nodes) {
      if ("w:r" in rNode) { runNodes.push(rNode); hyperlinkRids.push(inheritedHref); simpleFieldKinds.push(inheritedField); }
      else if ("m:oMath" in rNode) {
        const math = context.parseMathNodes(rNode["m:oMath"] as XNode[]);
        runNodes.push({ "w:r": [{ "w:t": [{ "#text": context.mathPlainText(math) }] }], "__math": math });
        hyperlinkRids.push(inheritedHref); simpleFieldKinds.push(inheritedField);
      } else if ("m:oMathPara" in rNode) {
        for (const equation of rNode["m:oMathPara"] as XNode[]) if ("m:oMath" in equation) {
          const math = context.parseMathNodes(equation["m:oMath"] as XNode[]);
          runNodes.push({ "w:r": [{ "w:t": [{ "#text": context.mathPlainText(math) }] }], "__math": math });
          hyperlinkRids.push(inheritedHref); simpleFieldKinds.push(inheritedField);
        }
      }
      else if ("w:hyperlink" in rNode) {
        const hyperlink = rNode["w:hyperlink"] as XNode[];
        const attrs = rNode[":@"] as Record<string, string> | undefined;
        const hid = attrs?.["@r:id"] ?? attrs?.["@w:anchor"] ?? inheritedHref;
        collectInlineNodes(hyperlink, hid, inheritedField);
      } else if ("w:fldSimple" in rNode) {
        const attrs = (rNode[":@"] as Record<string, string> | undefined) ?? {};
        const instruction = attrs["@w:instr"] ?? "";
        const kind = context.pageFieldKind(instruction) ?? context.styleRefField(instruction, context.styles);
        collectInlineNodes(rNode["w:fldSimple"] as XNode[], inheritedHref, kind);
        excluded = excluded || "field";
      } else if ("w:smartTag" in rNode) {
        // Legacy semantic annotations wrap ordinary visible runs, including
        // nested smart tags. Their properties are metadata, not displayed text.
        collectInlineNodes(rNode["w:smartTag"] as XNode[], inheritedHref, inheritedField);
      } else if ("w:sdt" in rNode) {
        // Inline content controls are transparent too (date/property controls,
        // author metadata, and fields embedded in a paragraph).
        const content = context.first(rNode["w:sdt"] as XNode[], "w:sdtContent");
        if (content) collectInlineNodes(content, inheritedHref, inheritedField);
      }
      }
    }
    collectInlineNodes(p);
    createRunParser({
    get runNodes(){return runNodes},
    get hyperlinkRids(){return hyperlinkRids},
    get rels(){return context.rels},
    get first(){return context.first},
    get rPrProps(){return context.rPrProps},
    get theme(){return context.theme},
    get findAttr(){return context.findAttr},
    get resolveViaStyle(){return context.resolveViaStyle},
    get styles(){return context.styles},
    get sawText(){return sawText}, set sawText(value){sawText=value},
    get lastPageBreakKind(){return lastPageBreakKind}, set lastPageBreakKind(value){lastPageBreakKind=value},
    get trailingPageBreaks(){return trailingPageBreaks}, set trailingPageBreaks(value){trailingPageBreaks=value},
    get recordLeadingPageBreak(){return recordLeadingPageBreak},
    get columnBreak(){return columnBreak}, set columnBreak(value){columnBreak=value},
    get columnBreakPositions(){return columnBreakPositions},
    get paraTextLen(){return paraTextLen}, set paraTextLen(value){paraTextLen=value},
    get resolveSymChar(){return context.resolveSymChar},
    get sourceSymChar(){return context.sourceSymChar},
    get endnoteSeq(){return context.endnoteSeq},
    get footnoteSeq(){return context.footnoteSeq},
    get tabTextPositions(){return tabTextPositions},
    get ptabPositions(){return ptabPositions},
    get hasDrawing(){return hasDrawing}, set hasDrawing(value){hasDrawing=value},
    get drawingRoots(){return context.drawingRoots},
    get collectDeep(){return context.collectDeep},
    get inlineImageHTwips(){return inlineImageHTwips}, set inlineImageHTwips(value){inlineImageHTwips=value},
    get partRelsRef(){return context.partRelsRef},
    get partNameRef(){return context.partNameRef},
    get chartsRef(){return context.chartsRef},
    get anchors(){return anchors},
    get parseChart(){return context.parseChart},
    get parseTextBox(){return context.parseTextBox},
    get numbering(){return context.numbering},
    get imageEffectsOf(){return context.imageEffectsOf},
    get diagramsRef(){return context.diagramsRef},
    get parseDiagramDrawing(){return context.parseDiagramDrawing},
    get parseVmlShapes(){return context.parseVmlShapes},
    get relativeSize(){return context.relativeSize},
    get drawingGradient(){return context.drawingGradient},
    get themeGradient(){return context.themeGradient},
    get fldDepth(){return fldDepth}, set fldDepth(value){fldDepth=value},
    get fldKind(){return fldKind}, set fldKind(value){fldKind=value},
    get fldInstruction(){return fldInstruction}, set fldInstruction(value){fldInstruction=value},
    get fldInResult(){return fldInResult}, set fldInResult(value){fldInResult=value},
    get fldResultMarked(){return fldResultMarked}, set fldResultMarked(value){fldResultMarked=value},
    get pageFieldKind(){return context.pageFieldKind},
    get styleRefField(){return context.styleRefField},
    get excluded(){return excluded}, set excluded(value){excluded=value},
    get styleProps(){return styleProps},
    get conditionalStyle(){return conditionalStyle},
    get rPrLook(){return context.rPrLook},
    get pPrRPrNode(){return pPrRPrNode},
    get pPrRPr(){return pPrRPr},
    get simpleFieldKinds(){return simpleFieldKinds},
    get runs(){return runs},
  })()
    // paragraph.text هو نص المصدر الذي تعيده Word automation ويُستخدم لربط
    // خريطة الصفحات؛ run.text يبقى نص العرض الصحيح للخط الرمزي.
    const text = runs.filter((r) => !r.hidden).map((r) => r.sourceText ?? r.text).join("");
    // fldChar/instrText metadata is not display text, but the runs between
    // separate/end are Word's cached visible result. Unknown fields such as
    // GREETINGLINE must keep that result instead of losing the whole paragraph.
    if (excluded === "field" && text.trim()) excluded = false;
    if (!text.trim()) excluded = excluded || "empty";
    // صفّ TOC (حصاد «الشاملة الذهبية»): توقّفٌ يمينيٌّ ذو leader (أو نمط toc) مع w:tab
    // فعليّ في رنّ. التقسيم: **آخر** w:tab يفصل المدخل عن رقم الصفحة (الأسبق داخليّة).
    // ‏w:pBdr — حدودُ الفقرة (سُمكٌ + فراغٌ يزيدان ارتفاعَها)
    const pBdrNode = pPr ? context.first(pPr, "w:pBdr") : null;
    const pBdr = pBdrNode ? context.parseBorders(pBdrNode) : null;
    // تظليلُ الفقرة: w:fill مباشرًا أو themeFill محلولًا بالسمة (بأولويّة السمة)
    const pShdAttrs = pPr ? context.findAttr(pPr, "w:shd") : null;
    let pShd: string | null = null;
    if (pShdAttrs) {
      const tf = pShdAttrs["@w:themeFill"];
      const base = tf ? context.theme.get(tf) : undefined;
      pShd = base
        ? context.applyTintShade(base, pShdAttrs["@w:themeFillTint"], pShdAttrs["@w:themeFillShade"])
        : ((pShdAttrs["@w:fill"] && !["auto", "FFFFFF", "ffffff"].includes(pShdAttrs["@w:fill"]))
          ? pShdAttrs["@w:fill"].toUpperCase() : null);
    }
    const tabStops = resolveParagraphTabStops(context.styles,styleId,pPr);
    const rightLeaderTab = tabStops.find(
      (t) => (t.val === "right" || t.val === "end") && t.leader && t.leader !== "none");
    const isTocStyle = /^toc/i.test(styleId ?? "");
    let toc: TocRow | null = null;
    // صفُّ الفهرس = مدخلٌ + جدولةٌ واحدة + رقمُ صفحة. أكثرُ من جدولةٍ يعني جدولًا
    // نصّيًّا بأعمدةٍ متعدّدة فيمرّ على المسار العامّ (قياسٌ: صفوفُ masjid الـ٦٦
    // كلُّها جدولةٌ واحدة، وgap-tabs أربع).
    if (tabTextPositions.length && (tabTextPositions.length === 1 || isTocStyle)
        && (rightLeaderTab || isTocStyle) && text.trim()) {
      const split = tabTextPositions[tabTextPositions.length - 1]!;
      const entry = text.slice(0, split).trim();
      const pageNum = text.slice(split).trim();
      const rightTab = rightLeaderTab ?? tabStops.find((t) => t.val === "right" || t.val === "end");
      if (entry && pageNum) {
        toc = { entry, pageNum, leader: rightLeaderTab?.leader ?? "dot", rightTabTwips: rightTab?.posTwips ?? 0 };
      }
    }
    // صفّ الفهرس يُرصَّف (يُلغى إقصاء field/hyperlink عنه — نصٌّ خالص)
    if (toc) { if (excluded === "field") excluded = false;
      for(const run of runs) if(run.href&&!/^[a-z]+:/i.test(run.href)&&run.inheritedHyperlinkUnderline)run.underline=null;
    }
    // بقيّةُ w:tab (لا فهرس): كانت الفقرةُ **تُقصى بأكملها** فيضيع نصّها (masjid ٣ فقرات،
    // dawra ١). لا نُسقِط نصًّا: تتدفّق الفقرة، ويُصدَّر موضعُ كلّ w:tab في نصّها ليصنع
    // المُركِّبُ قفزةَ الجدولة. الجدولةُ نفسها فاصلٌ كالفراغ في كسر السطر.
    // الصور/الأشكال: تُقصى الفقرةُ فقط إن كانت **صورةً خالصةً بلا نصّ** (طبقةُ overlay).
    // فقرةٌ فيها صورةٌ عائمة (wrapNone) **مع نصّ** يتدفّق نصّها (الصورة طبقةٌ منفصلة)؛ وصورةٌ
    // سطريّة تحجز صندوقَ سطرٍ. حصاد «الشاملة الذهبية» (tadris 8 فقرات نصّ كانت تُسقَط).
    if (hasDrawing && !text.trim() && inlineImageHTwips === 0) excluded = excluded || "drawing";
    // ‏w:pageBreakBefore في pPr — كسرٌ صريحٌ قبل الفقرة (val=0/false/off يُبطله)
    const pbbVal = pPr ? context.findAttr(pPr, "w:pageBreakBefore")?.["@w:val"] : undefined;
    const pbbEl = pPr ? context.first(pPr, "w:pageBreakBefore") !== null : false;
    const ppPageBreak = pbbEl && !["0", "false", "off"].includes(pbbVal ?? "");
    // ‏w:widowControl: مُفعَّلٌ افتراضًا (Word)؛ حضورُه بـval=0/false/off يعطّله
    const widowControl = context.pPrFlag(pPr, "w:widowControl") ?? styleProps.widowControl ?? true;
    const suppressAutoHyphens = context.pPrFlag(pPr, "w:suppressAutoHyphens")
      ?? styleProps.suppressAutoHyphens ?? false;
    const ownOutline = pPr ? context.findAttr(pPr, "w:outlineLvl")?.["@w:val"] : undefined;
    const outlineLevel = ownOutline != null ? Number(ownOutline) : styleProps.outlineLevel;
    const keepNext = context.pPrFlag(pPr, "w:keepNext") ?? styleProps.keepNext ?? false;
    const keepLines = context.pPrFlag(pPr, "w:keepLines") ?? styleProps.keepLines ?? false;
    const contextualSpacing = context.pPrFlag(pPr, "w:contextualSpacing")
      ?? styleProps.contextualSpacing ?? false;
    // حسم كسرِ الصفحة: الفقرة المرصَّفة تستهلك المعلَّق (وتبدأ صفحةً)؛ غير المرصَّفة
    // تُمرِّره. كسرٌ لاحقٌ لنصّها (أو فارغة حاملة) يدفع التالية.
    let pageBreaksBefore = 0;
    // الفقرةُ الفارغة **تُرصَّف** (سطرٌ فارغ) فتستهلك كسرَها بنفسها ولا تُمرِّره — وإلّا
    // تنهار الكسراتُ المتتالية في واحدة (masjid: ٨٧ كسرًا كانت تُنتج ٢٦ فقط).
    if (excluded && excluded !== "empty") {
      context.pendingBreaks += Math.max(ppPageBreak ? 1 : 0, leadingPageBreaks + trailingPageBreaks);
    } else {
      pageBreaksBefore = Math.max(context.pendingBreaks, ppPageBreak ? 1 : 0, leadingPageBreaks);
      context.pendingBreaks = trailingPageBreaks;
    }
    // ‏w:spacing: وراثة سمّية — سمات المباشر تتقدم وتُكمَّل من السلسلة
    const ownSp = context.spacingProps(pPr);
    const chain = conditionalStyle?.spacing?.present
      ? context.overlaySpacing(context.overlaySpacing(context.styles.defaults.spacing, conditionalStyle.spacing),
        context.resolveViaStyle(context.styles, styleId ?? context.styles.defaultParagraphStyleId, false).spacing)
      : styleProps.spacing;
    const beforeAuto = ownSp.beforeAuto ?? chain.beforeAuto;
    const afterAuto = ownSp.afterAuto ?? chain.afterAuto;
    const spacing: SpacingProps = {
      present: ownSp.present || chain.present,
      line: ownSp.line ?? chain.line,
      lineRule: ownSp.line != null ? ownSp.lineRule : chain.lineRule,
      before: beforeAuto ? 100 : (ownSp.before ?? chain.before),
      after: afterAuto ? 100 : (ownSp.after ?? chain.after),
      beforeAuto: beforeAuto ?? null,
      afterAuto: afterAuto ?? null,
      lineDirect: ownSp.line != null,
      lineSource: ownSp.line != null ? "ppr" : (chain.lineSource ?? null),
    };
    const bookmarkIds = context.collectDeep(p, "w:bookmarkStart")
      .map(x => x.attrs?.["@w:name"]).filter((x): x is string => Boolean(x));
    const frameAttrs = pPr ? context.findAttr(pPr, "w:framePr") : null;
    const frameNum = (name: string): number | null => frameAttrs?.[name] != null
      ? Number(frameAttrs[name]) : null;
    const framePr = frameAttrs ? {
      signature: JSON.stringify(Object.entries(frameAttrs).sort(([a], [b]) => a.localeCompare(b))),
      w: frameNum("@w:w"), h: frameNum("@w:h"), x: frameNum("@w:x"), y: frameNum("@w:y"),
      hSpace: frameNum("@w:hSpace") ?? 0, vSpace: frameNum("@w:vSpace") ?? 0,
      hAnchor: frameAttrs["@w:hAnchor"] ?? "text", vAnchor: frameAttrs["@w:vAnchor"] ?? "text",
      xAlign: frameAttrs["@w:xAlign"] ?? null, yAlign: frameAttrs["@w:yAlign"] ?? null,
      wrap: frameAttrs["@w:wrap"] ?? "around",
    } : null;
    context.paragraphs.push({
      index: context.idx, bookmarkIds, runs, text, styleId, jc, bidi,
      indLeft, indRight, indFirstLine, excluded, sectionIndex: -1, numbered, numId, ilvl, anchors,
      spacing, markEmTwips, markAsciiFamily, paragraphMark, pageBreakBefore: pageBreaksBefore > 0,
      pageBreaksBefore, widowControl, suppressAutoHyphens, outlineLevel, keepNext, keepLines,
      contextualSpacing,
      tabStops, toc, inlineImageHTwips, tableCell,
      tabAt: tabTextPositions, ptabAt: ptabPositions, columnBreak,
      columnBreakAt: columnBreakPositions, pBdr, shd: pShd,
      snapToGrid: context.pPrFlag(pPr, "w:snapToGrid") ?? styleProps.snapToGrid ?? true,
      framePr,
    });
    // أداة ترقيم المكتبة قد تحفظ صفحتين خاليتين داخل فقرة خفية واحدة
    // (TheLibraryPage_1 + _2). كل اسم إضافي حد صفحة مستقل قبل الفقرة التالية.
    const libraryPageMarkers = bookmarkIds.filter(name => /^TheLibraryPage_\d+$/.test(name)).length;
    if (libraryPageMarkers > 1) context.pendingBreaks += libraryPageMarkers - 1;
    // ‏sectPr داخل pPr يختم مقطعًا: هندسته تسري على هذه الفقرة وما سبقها
    const pSect = pPr ? context.first(pPr, "w:sectPr") : null;
    if (pSect) {
      context.sections.push(context.geomFrom(pSect));
      for (let k = context.pendingFrom; k < context.paragraphs.length; k++)
        context.paragraphs[k]!.sectionIndex = context.sections.length - 1;
      context.pendingFrom = context.paragraphs.length;
      // نوع بدء المقطع التالي يسكن sectPr **التالي** لا هذا الذي أنهى السابق؛
      // لذلك يؤجل قرار الحد إلى ما بعد جمع sections كلها.
    }
  }
}
}
