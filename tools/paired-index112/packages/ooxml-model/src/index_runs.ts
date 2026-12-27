import { createInlineDrawingParser } from './index_inline_drawings.js'
import {wordInlineSourcePositions} from './word_inline_source_positions.js'
import { createAnchorDrawingParser } from './index_anchor_drawings.js'
import type { EffectiveRun, PageFieldKind, MathNode, BodyParagraph, TableCellCtx, BorderSide, Borders4, TabStop, TocRow, FloatAnchor, SectionGeometry, NotePreferences, DocumentModelV0, EmbeddedFontFace, XNode, NumLevelProps, NumberingTable, StyleProps, StyleTable, TableStyleRegion, TableStyleProps, SpacingProps, RunLook } from './index.js'
const retainedLatinFont = (props: {family: string|null}): string|undefined => (props as {latinFamily?:string}).latinFamily;
const csSlot=(props:object|undefined):{csFamily?:string;csSz?:number}=>(props??{}) as {csFamily?:string;csSz?:number};

export function createRunParser(context: {
  readonly runNodes: XNode[]
  readonly hyperlinkRids: (string | null)[]
  readonly rels: Map<string, string> | undefined
  readonly first: (node: XNode[], name: string) => XNode[] | null
  readonly rPrProps: (rpr: XNode[] | null, theme?: Map<string, string>) => { sz: number | null; family: string | null; }
  readonly theme: Map<string, string>
  readonly findAttr: (parent: XNode[], name: string) => Record<string, string> | null
  readonly resolveViaStyle: (table: StyleTable, styleId: string | null, includeDefaults?: boolean, includeFontDefaults?: boolean) => { sz: number | null; family: string | null; jc: string | null; bidi: boolean | null; suppressAutoHyphens: boolean | null; outlineLevel: number | null; keepNext: boolean | null; keepLines: boolean | null; contextualSpacing: boolean | null; widowControl: boolean | null; snapToGrid: boolean | null; indLeft: number; indRight: number; indFirstLine: number; spacing: SpacingProps; look: RunLook; }
  readonly styles: StyleTable
  sawText: boolean
  lastPageBreakKind: "explicit" | "rendered" | null
  trailingPageBreaks: number
  readonly recordLeadingPageBreak: () => void
  columnBreak: boolean
  readonly columnBreakPositions: number[]
  paraTextLen: number
  readonly resolveSymChar: (font: string | undefined, charHex: string | undefined) => string | null
  readonly sourceSymChar: (font: string | undefined, charHex: string | undefined) => string | null
  readonly endnoteSeq: { n: number; }
  readonly footnoteSeq: { n: number; }
  readonly tabTextPositions: number[]
  readonly ptabPositions: { at: number; relativeTo: string; alignment: string; leader: string | null; }[]
  hasDrawing: boolean
  readonly drawingRoots: (t: XNode) => XNode[][]
  readonly collectDeep: (nodes: XNode[], name: string) => { node: XNode[]; attrs: Record<string, string>; }[]
  inlineImageHTwips: number
  readonly partRelsRef: Map<string, Map<string, string>>
  readonly partNameRef: string | null
  readonly chartsRef: Map<string, string>
  readonly anchors: FloatAnchor[]
  readonly parseChart: (xml: string, theme: Map<string, string>) => NonNullable<FloatAnchor["chart"]>
  readonly parseTextBox: (shape: XNode[], styles: StyleTable, numbering: NumberingTable, theme?: Map<string, string>) => BodyParagraph[] | undefined
  readonly numbering: NumberingTable
  readonly imageEffectsOf: (node: XNode[], theme: Map<string, string>) => FloatAnchor["imageEffects"] | undefined
  readonly diagramsRef: Map<string, string>
  readonly parseDiagramDrawing: (xml: string, theme: Map<string, string>, scale: number) => NonNullable<FloatAnchor["diagram"]>
  readonly parseVmlShapes: (pict: XNode[], styles: StyleTable, numbering: NumberingTable, theme: Map<string, string>) => FloatAnchor[]
  readonly relativeSize: (from: string | undefined, rawPct: unknown) => { from: string; pct: number; } | undefined
  readonly drawingGradient: (node: XNode[] | undefined, theme: Map<string, string>) => { angle: number; stops: { pos: number; color: string; }[]; } | undefined
  readonly themeGradient: (theme: Map<string, string>, idx: string | undefined, placeholder: string | null) => { angle: number; stops: { pos: number; color: string; }[]; } | undefined
  fldDepth: number
  fldKind: string | null
  fldInstruction: string
  fldInResult: boolean
  fldResultMarked: boolean
  readonly pageFieldKind: (instruction: string) => PageFieldKind | null
  readonly styleRefField: (instruction: string, styles: StyleTable) => string | null
  excluded: false | "table" | "drawing" | "field" | "tab" | "sym" | "empty"
  readonly styleProps: { sz: number | null; family: string | null; jc: string | null; bidi: boolean | null; suppressAutoHyphens: boolean | null; outlineLevel: number | null; keepNext: boolean | null; keepLines: boolean | null; contextualSpacing: boolean | null; widowControl: boolean | null; snapToGrid: boolean | null; indLeft: number; indRight: number; indFirstLine: number; spacing: SpacingProps; look: RunLook; }
  readonly conditionalStyle: { sz: number | null; family: string | null; jc: string | null; bidi: boolean | null; look: RunLook; spacing?: SpacingProps; } | undefined
  readonly rPrLook: (rpr: XNode[] | null, theme: Map<string, string>) => RunLook
  readonly pPrRPrNode: XNode[] | null
  readonly pPrRPr: { sz: number | null; family: string | null; }
  readonly simpleFieldKinds: (string | null)[]
  readonly runs: EffectiveRun[]
}) {
  return () => {
for (let ri = 0; ri < context.runNodes.length; ri++) {
      const rNode = context.runNodes[ri]!;
      const math = (rNode["__math"] as MathNode | undefined) ?? null;
      const currentHref = context.hyperlinkRids[ri]
        ? (context.rels?.get(context.hyperlinkRids[ri]!) ?? context.hyperlinkRids[ri]) : null;
      const r = rNode["w:r"] as XNode[];
      const rpr = context.first(r, "w:rPr");
      const own = context.rPrProps(rpr, context.theme);
      const runStyleId = rpr ? (context.findAttr(rpr, "w:rStyle")?.["@w:val"] ?? null) : null;
      // Character styles contribute only their declared/inherited font properties.
      // Document defaults are already below the paragraph style, not above it.
      const runStyle = context.resolveViaStyle(context.styles, runStyleId, true, false);
      const hidden = rpr ? rpr.some((n) => "w:vanish" in n) : false;
      let text = "";
      const sourceSymbols: { at: number; raw: string }[] = [];
      const styleRefSymbolOffsets: {at:number;length:number}[] = [];
      let symFont: string | null = null; // خطُّ رمزٍ w:sym (يتقدّم على خطّ الرن)
      let noteRef: EffectiveRun["noteRef"] = null;
      let noteBodyRef: EffectiveRun["noteBodyRef"] = null;
      let customMarkStart: number | null = null;
      for (const t of r) {
        if ("w:t" in t) {
          const parts = t["w:t"] as XNode[];
          for (const seg of parts) if ("#text" in seg) text += String(seg["#text"]);
          if (text.trim() && !hidden) { context.sawText = true; context.lastPageBreakKind = null; }
        }
        // ‏w:br: كسرُ صفحةٍ (type=page) ليس فاصل سطر — يُرصَد ولا يدخل النصّ؛
        // غيره (الافتراضي/textWrapping/column) فاصل سطرٍ يدويّ يُمثَّل بـ\n.
        // w:cr is an authored manual line break, equivalent to textWrapping.
        // Preserve it in source text instead of joining the adjacent words.
        if ("w:cr" in t) text += "\n";
        if ("w:br" in t) {
          const brType = (t[":@"] as Record<string, string> | undefined)?.["@w:type"];
          if (brType === "page") {
            if (context.sawText) context.trailingPageBreaks++; else context.recordLeadingPageBreak();
            context.lastPageBreakKind = "explicit";
          }
          else if (brType === "column") {
            context.columnBreak = true;
            context.columnBreakPositions.push(context.paraTextLen + text.length);
            text += "\n";
          }
          else text += "\n";
        }
        // ‏w:lastRenderedPageBreak: علامةُ كسرِ الصفحة التي رصّفها Word فعلًا
        // (تظهر داخل w:r كمكوّنٍ واحدٍ بلا نصّ). هي المرجعُ لتقسيم كتب «الشاملة»
        // غير المعالَجة بعلامات {{PG:N}} — تُعامَل ككسرِ صفحةٍ قبل/بعد نصّ الرنّ.
        if ("w:lastRenderedPageBreak" in t) {
          // Word often serializes the rendered marker beside the explicit
          // break, separated only by hidden {{PG:n}} metadata. They describe
          // one boundary; consecutive markers of the same kind remain distinct.
          if (context.lastPageBreakKind !== "explicit") {
            if (context.sawText) context.trailingPageBreaks++; else context.recordLeadingPageBreak();
          }
          context.lastPageBreakKind = "rendered";
        }
        // ‏w:sym: حرفٌ بخطٍّ رمزيّ (ﷺ/زخارف AGA) — يُحلّ لمحرفٍ فعليّ (إزاحة PUA)
        // ويُضاف للنصّ بخطّه الرمزيّ (لا يُقصى بعد اليوم؛ حصاد «الشاملة الذهبية»).
        // الخطّ الرمزيّ متوفّرٌ في subset-metrics فيُشكَّل بعرضه الصحيح.
        // ‏w:noBreakHyphen: شرطةٌ لا يُكسَر عندها السطر ⟵ شرطةٌ غيرُ فاصلة (U+2011)
        if ("w:noBreakHyphen" in t) { text += "\u2011"; if (!hidden) { context.sawText = true; context.lastPageBreakKind = null; } }
        // Preserve the discretionary break and its one-character COM story slot.
        if ("w:softHyphen" in t) {
          sourceSymbols.push({ at: text.length, raw: "\u001f" });
          text += "\u00ad";
        }
        if ("w:sym" in t) {
          const a = (t[":@"] as Record<string, string> | undefined) ?? {};
          const ch = context.resolveSymChar(a["@w:font"], a["@w:char"]);
          if (ch) {
            const raw = context.sourceSymChar(a["@w:font"], a["@w:char"]);
            if (raw) sourceSymbols.push({ at: text.length, raw });
            styleRefSymbolOffsets.push({at:text.length,length:ch.length});
            text += ch; symFont = a["@w:font"] ?? null;
            if (!hidden) { context.sawText = true; context.lastPageBreakKind = null; }
          }
        }
        // مرجعُ حاشية/تعليقٍ ختاميّ: Word يرسم **رقمًا تسلسليًّا** بترتيب الظهور (لا w:id).
        // نحقنه نصًّا فيلتحم بقوسَي «(» و«)» المجاورتين طبيعيًّا فيصير «(N)» كما يعرضه Word.
        if ("w:footnoteReference" in t || "w:endnoteReference" in t) {
          const a = (t[":@"] as Record<string, string> | undefined) ?? {};
          const isEnd = "w:endnoteReference" in t;
          const refId = a["@w:id"] ?? null;
          const custom = ["1", "true"].includes(a["@w:customMarkFollows"] ?? "");
          const seq = isEnd ? context.endnoteSeq : context.footnoteSeq;
          const num = custom ? seq.n : ++seq.n;
          noteRef = { id: refId, num, kind: isEnd ? "endnote" : "footnote", custom };
          if (custom) customMarkStart = text.length;
          else { text += String(num); if (!hidden) { context.sawText = true; context.lastPageBreakKind = null; } }
        }
        if ("w:footnoteRef" in t) noteBodyRef = "footnote";
        if ("w:endnoteRef" in t) noteBodyRef = "endnote";
        // ‏w:tab: نسجّل موضعه في النصّ (لتقسيم صفّ TOC لاحقًا). الإقصاء يُحسَم بعد
        // الحلقة: صفوف الفهرس تُرصَّف، وبقيّة w:tab تُقصى (excluded=tab) مؤقّتًا.
        // الجدولةُ تفصل الكلمات: نُدخلها محرفَ جدولةٍ فعليًّا في نصّ الرنّ كي يبقى
        // نصُّ الفقرة ومقاطعُها متوافقَين، ولئلّا تلتحم الكلمتان حولها
        // (كانت «بابٌ الأولى» + «ألف» تصير كلمةً واحدة).
        if ("w:tab" in t) { context.tabTextPositions.push(context.paraTextLen + text.length); text += "\t"; }
        // ‏w:ptab: تقفز إلى موضعٍ مطلقٍ من المرجع لا إلى التوقّف التالي
        if ("w:ptab" in t) {
          const a = (t[":@"] as Record<string, string> | undefined) ?? {};
          context.ptabPositions.push({ at: context.paraTextLen + text.length,
            relativeTo: a["@w:relativeTo"] ?? "margin",
            alignment: a["@w:alignment"] ?? "left",
            leader: (a["@w:leader"] && a["@w:leader"] !== "none") ? a["@w:leader"] : null });
          text += "\t";
        }
        // الرسمُ قد يسكن داخل mc:AlternateContent أو w:object فالفحصُ السطحيّ
        // يُخطئه (‏ImageParser.dart:1664-1669).
        if ("w:drawing" in t || "w:pict" in t || "mc:AlternateContent" in t
            || "w:object" in t) context.hasDrawing = true;
        // صورةٌ سطريّة (wp:inline): تحجز صندوقَ سطرٍ بارتفاعها — نلتقط أطولها.
        const sourceAnchorCount = context.anchors.length;
        createInlineDrawingParser({
    get drawingRoots(){return context.drawingRoots},
    get t(){return t},
    get collectDeep(){return context.collectDeep},
    get inlineImageHTwips(){return context.inlineImageHTwips}, set inlineImageHTwips(value){context.inlineImageHTwips=value},
    get partRelsRef(){return context.partRelsRef},
    get partNameRef(){return context.partNameRef},
    get chartsRef(){return context.chartsRef},
    get anchors(){return context.anchors},
    get parseChart(){return context.parseChart},
    get theme(){return context.theme},
    get parseTextBox(){return context.parseTextBox},
    get styles(){return context.styles},
    get numbering(){return context.numbering},
    get imageEffectsOf(){return context.imageEffectsOf},
    get diagramsRef(){return context.diagramsRef},
    get parseDiagramDrawing(){return context.parseDiagramDrawing},
  })()
        // مسارُ VML (‏w:pict): هندستُه من سمة style لا من wp:extent/wp:posOffset
        if ("w:pict" in t) {
          for (const va of context.parseVmlShapes(t["w:pict"] as XNode[], context.styles, context.numbering, context.theme)) {
            context.anchors.push(va);
          }
        }
        // العائمات: هندسة wp:anchor (الامتداد والموضع والالتفاف) بالـ twips
        createAnchorDrawingParser({
    get drawingRoots(){return context.drawingRoots},
    get t(){return t},
    get collectDeep(){return context.collectDeep},
    get imageEffectsOf(){return context.imageEffectsOf},
    get theme(){return context.theme},
    get anchors(){return context.anchors},
    get relativeSize(){return context.relativeSize},
    get partRelsRef(){return context.partRelsRef},
    get partNameRef(){return context.partNameRef},
    get chartsRef(){return context.chartsRef},
    get parseChart(){return context.parseChart},
    get diagramsRef(){return context.diagramsRef},
    get parseDiagramDrawing(){return context.parseDiagramDrawing},
    get drawingGradient(){return context.drawingGradient},
    get themeGradient(){return context.themeGradient},
    get parseTextBox(){return context.parseTextBox},
    get styles(){return context.styles},
    get numbering(){return context.numbering},
  })()
        for (const anchor of context.anchors.slice(sourceAnchorCount)) {
          if (anchor.inlineFlow && !hidden)
            wordInlineSourcePositions.set(anchor, context.paraTextLen + text.length);
        }
        // آلةُ حالة الحقول (حصاد «الشاملة الذهبية»): begin → instrText → separate → **النتيجة** → end.
        // نعلّم رنَّ النتيجة بنوع حقله ليستبدله المُركِّب (رقمُ الصفحة مثلًا).
        if ("w:fldChar" in t) {
          const ft = (t[":@"] as Record<string, string> | undefined)?.["@w:fldCharType"];
          if (ft === "begin") { context.fldDepth++; context.fldKind = null; context.fldInstruction = ""; context.fldInResult = false; context.fldResultMarked = false; }
          else if (ft === "separate") {
            context.fldKind = context.pageFieldKind(context.fldInstruction) ?? context.styleRefField(context.fldInstruction, context.styles);
            context.fldInResult = true; context.fldResultMarked = false;
          }
          else if (ft === "end") { context.fldDepth = Math.max(0, context.fldDepth - 1); context.fldInResult = false;
            if (!context.fldDepth) { context.fldKind = null; context.fldInstruction = ""; } }
          context.excluded = context.excluded || "field";
        }
        if ("w:instrText" in t) {
          const parts = t["w:instrText"] as XNode[];
          let instr = "";
          for (const seg of parts) if ("#text" in seg) instr += String(seg["#text"]);
          context.fldInstruction += instr;
          context.excluded = context.excluded || "field";
        }
      }
      if (noteRef?.custom && customMarkStart != null) {
        noteRef.customMark = text.slice(customMarkStart);
        if (noteRef.customMark && !hidden) { context.sawText = true; context.lastPageBreakKind = null; }
      }
      if (!hidden) context.paraTextLen += text.length; // يوافق نصّ الفقرة (المرئيّ) لموضع w:tab
      // علامة رقم الحاشية داخل قصتها رنّ دلالي بلا w:t؛ إبقاؤه ضروري كي
      // يضع العارض الرقم في موضعه المؤلف (مثل القوسين) بدل عمود منفصل.
      if (!text && !noteBodyRef) continue;
      const vAlign = rpr ? (context.findAttr(rpr, "w:vertAlign")?.["@w:val"] ?? null) : null;
      const toggleOn = (nm: string): boolean | null => {
        if (!rpr || context.first(rpr, nm) === null) return null;
        const v = context.findAttr(rpr, nm)?.["@w:val"];
        return !["0", "false", "off"].includes(v ?? "");
      };
      const rtl = toggleOn("w:rtl");
      const ltr = toggleOn("w:ltr");
      const direction: EffectiveRun["direction"] = rtl !== null
        ? (rtl ? "rtl" : "ltr")
        : ltr !== null ? (ltr ? "ltr" : "rtl") : null;
      // المظهر: المباشرُ يتقدّم، ثمّ rPr الفقرة، ثمّ سلسلةُ النمط
      const look: RunLook = { ...context.styleProps.look, ...context.conditionalStyle?.look, ...runStyle.look,
        ...context.rPrLook(context.pPrRPrNode, context.theme), ...context.rPrLook(rpr, context.theme) };
      // pPr/rPr formats the paragraph mark, not the already authored run text.
      const nativeRunLook: RunLook = {...context.styleProps.look,...context.conditionalStyle?.look,...runStyle.look,...context.rPrLook(rpr,context.theme)};
      const effectiveEmTwips = (own.sz ?? context.pPrRPr.sz ?? runStyle.sz ?? context.conditionalStyle?.sz ?? context.styleProps.sz) != null
        ? (own.sz ?? context.pPrRPr.sz ?? runStyle.sz ?? context.conditionalStyle?.sz ?? context.styleProps.sz)! * 10
        : null;
      const { legacyShadow, superscript: styledSuperscript, subscript: styledSubscript, ...resolvedLook } = look;
      if (legacyShadow && resolvedLook.textShadow == null && effectiveEmTwips != null) {
        const offset = effectiveEmTwips / 24;
        resolvedLook.textShadow = { xTwips: offset, yTwips: offset,
          blurTwips: 0, color: "C0C0C0", opacity: 1 };
      }
      const directBold = toggleOn("w:b") ?? toggleOn("w:bCs");
      const dynamicField = context.simpleFieldKinds[ri]
        ?? (context.fldInResult && context.fldKind ? (context.fldResultMarked ? "" : context.fldKind) : null);
      if (dynamicField) context.fldResultMarked = true;
      let sourceText = text;
      let nativeStyleRefText = text;
      for (const symbol of [...sourceSymbols].reverse())
        sourceText = sourceText.slice(0, symbol.at) + symbol.raw + sourceText.slice(symbol.at + 1);
      for (const symbol of [...styleRefSymbolOffsets].reverse())
        nativeStyleRefText = nativeStyleRefText.slice(0, symbol.at) + nativeStyleRefText.slice(symbol.at + symbol.length);
      context.runs.push({
        text,
        ...(styleRefSymbolOffsets.length ? {nativeStyleRefText} : {}),
        ...(styleRefSymbolOffsets.length ? {nativeWordSymbolOffsets:styleRefSymbolOffsets.map(o=>({...o}))} : {}),
        ...(sourceText !== text ? { sourceText } : {}),
        ...(math ? { math } : {}),
        direction,
        ...resolvedLook,
        fieldResult: dynamicField,
        noteRef,
        noteBodyRef,
        href: currentHref ?? null,
        inheritedHyperlinkUnderline: Boolean(currentHref && runStyle.look.underline &&
          (runStyleId?.toLowerCase()==='hyperlink' || [...context.styles.nameToId].some(([name,id])=>id===runStyleId&&name.toLowerCase()==='hyperlink')) &&
          !rpr?.some(n=>'w:u' in n) && !context.pPrRPrNode?.some(n=>'w:u' in n) && !context.styleProps.look.underline),
        superscript: vAlign ? vAlign === "superscript" : (styledSuperscript ?? false),
        subscript: vAlign ? vAlign === "subscript" : (styledSubscript ?? false),
        bold: directBold ?? resolvedLook.bold ?? false,
        nativeWordRunBold: directBold ?? nativeRunLook.bold ?? false,
        nativeWordRunItalic: toggleOn('w:i') ?? toggleOn('w:iCs') ?? nativeRunLook.italic ?? false,
        family: symFont ?? own.family ?? context.pPrRPr.family ?? runStyle.family ?? context.conditionalStyle?.family ?? context.styleProps.family,
        nativeLatinFamily: symFont ?? retainedLatinFont(own) ?? retainedLatinFont(context.pPrRPr) ?? retainedLatinFont(runStyle) ?? retainedLatinFont(context.styleProps),
        nativeCsFamily:symFont?undefined:csSlot(own).csFamily??csSlot(runStyle).csFamily??csSlot(context.conditionalStyle).csFamily??csSlot(context.styleProps).csFamily,
        nativeCsSizeTwips:symFont?undefined:(csSlot(own).csSz??csSlot(runStyle).csSz??csSlot(context.conditionalStyle).csSz??csSlot(context.styleProps).csSz)!=null?(csSlot(own).csSz??csSlot(runStyle).csSz??csSlot(context.conditionalStyle).csSz??csSlot(context.styleProps).csSz)!*10:undefined,
        emTwips: effectiveEmTwips,
        hidden,
      });
    }
}
}
