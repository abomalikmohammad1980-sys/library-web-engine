// Generated for indexing only. Source hashes and transformations in patch.cjs.
import { createInlineDrawingParser } from '../packages/ooxml-model/dist/index_inline_drawings.js';
import { wordInlineSourcePositions } from '../packages/ooxml-model/dist/word_inline_source_positions.js';
import { createAnchorDrawingParser } from '../packages/ooxml-model/dist/index_anchor_drawings.js';
import { resolveParagraphTabStops, pPrFlag, indProps, resolveSymChar, sourceSymChar, parseTabStops, spacingProps } from '../packages/ooxml-model/dist/index_paragraph_properties.js';
import { createTableFlattener } from '../packages/ooxml-model/dist/index_tables.js';
import { parseOoxml, first, collectDeep } from '../packages/ooxml-model/dist/index_xml.js';
import { findAttr, drawingRoots } from '../packages/ooxml-model/dist/index_drawing_xml.js';
import { parseBorders } from '../packages/ooxml-model/dist/index_table_types.js';
import { tableStyleRegionForCell, resolveViaStyle, overlaySpacing } from '../packages/ooxml-model/dist/index_style_resolution.js';
import { rPrProps, rPrLook } from '../packages/ooxml-model/dist/index_run_look.js';
import { parseMathNodes, mathPlainText } from '../packages/ooxml-model/dist/index_math.js';
import { pageFieldKind, styleRefField } from '../packages/ooxml-model/dist/index_run_types.js';
import { documentPartContext } from '../packages/ooxml-model/dist/index_part_context.js';
import { parseChart } from '../packages/ooxml-model/dist/index_charts.js';
import { parseTextBox } from '../packages/ooxml-model/dist/index_textbox.js';
import { imageEffectsOf } from '../packages/ooxml-model/dist/index_image_effects.js';
import { parseDiagramDrawing } from '../packages/ooxml-model/dist/index_diagrams.js';
import { parseVmlShapes } from '../packages/ooxml-model/dist/index_vml_shapes.js';
import { relativeSize } from '../packages/ooxml-model/dist/index_sizes.js';
import { drawingGradient, themeGradient, applyTintShade } from '../packages/ooxml-model/dist/index_drawing_color.js';
import { openDocx } from '../packages/ooxml-model/dist/index_package.js';
import { parseTheme } from '../packages/ooxml-model/dist/index_theme.js';
import { parseStyles } from '../packages/ooxml-model/dist/index_styles.js';
import { parseNumbering } from '../packages/ooxml-model/dist/index_numbering.js';
import { compatibilityMode, defaultTabStop } from '../packages/ooxml-model/dist/index_settings.js';
import { parseNotes, notePreferences, parseHeaderFooterPart } from '../packages/ooxml-model/dist/index_notes.js';

// openDocx has already decoded and checked the entire original part. Share only
// identical lists of leaf formatting properties. Never touch text/field runs.
function parseIndex166(xml) {
 if(xml.length<1_000_000 || xml.includes('khIndexFmt166') || xml.includes('<!') ||
    xml.indexOf('<?',5)!==-1 || !xml.includes('<w:document'))return parseOoxml(xml)
 const keys=new Map(),raw=[];let hits=0,bytes=0,abort=false
 const shortened=xml.replace(/<w:rPr>((?:<w:[A-Za-z0-9]+(?:\s[^<>]*)?\/>)+)<\/w:rPr>/g,(literal,inner)=>{
   if(abort||literal.length>3000||inner.includes('xmlns')||inner.includes('&'))return literal
   let n=keys.get(literal)
   if(n===undefined){
    if(raw.length>=1024||(bytes+=literal.length)>1000000){abort=true;return literal}
    n=raw.length;keys.set(literal,n);raw.push(literal)
   }
   hits++
   return '<w:rPr khIndexFmt166="'+n+'"/>'
 })
 if(abort||hits<1000)return parseOoxml(xml)
 const firstPass=parseOoxml('<dictionary>'+raw.join('')+'</dictionary>')[0]?.dictionary
 if(!firstPass||firstPass.length!==raw.length||firstPass.some(e=>!Array.isArray(e['w:rPr'])))return parseOoxml(xml)
 const root=parseOoxml(shortened)
 let restored=0
 function restore(list) {
  for(const obj of list){
   if(obj['w:rPr']&&obj[':@']?.['@khIndexFmt166']!=null){
    const id=Number(obj[':@']['@khIndexFmt166'])
    if(!Number.isSafeInteger(id)||id<0||id>=raw.length)throw Error('word_format_reference')
    obj['w:rPr']=firstPass[id]['w:rPr'];delete obj[':@'];restored++
   }else for(const key in obj)if(Array.isArray(obj[key]))restore(obj[key])
  }
 }
 restore(root)
 return restored===hits?root:parseOoxml(xml)
}



const retainedLatinFont = (props) => props.latinFamily;
const csSlot = (props) => (props ?? {});
function createRunParser(context) {
    return () => {
        for (let ri = 0; ri < context.runNodes.length; ri++) {
            const rNode = context.runNodes[ri];
            const math = rNode["__math"] ?? null;
            const currentHref = context.hyperlinkRids[ri]
                ? (context.rels?.get(context.hyperlinkRids[ri]) ?? context.hyperlinkRids[ri]) : null;
            const r = rNode["w:r"];
            const rpr = context.first(r, "w:rPr");
            const own = context.rPrProps(rpr, context.theme);
            const runStyleId = rpr ? (context.findAttr(rpr, "w:rStyle")?.["@w:val"] ?? null) : null;
            // Character styles contribute only their declared/inherited font properties.
            // Document defaults are already below the paragraph style, not above it.
            const runStyle = context.resolveViaStyle(context.styles, runStyleId, true, false);
            const hidden = rpr ? rpr.some((n) => "w:vanish" in n) : false;
            let text = "";
            const sourceSymbols = [];
            const styleRefSymbolOffsets = [];
            let symFont = null; // خطُّ رمزٍ w:sym (يتقدّم على خطّ الرن)
            let noteRef = null;
            let noteBodyRef = null;
            let customMarkStart = null;
            for (const t of r) {
                if ("w:t" in t) {
                    const parts = t["w:t"];
                    for (const seg of parts)
                        if ("#text" in seg)
                            text += String(seg["#text"]);
                    if (text.trim() && !hidden) {
                        context.sawText = true;
                        context.lastPageBreakKind = null;
                    }
                }
                // ‏w:br: كسرُ صفحةٍ (type=page) ليس فاصل سطر — يُرصَد ولا يدخل النصّ؛
                // غيره (الافتراضي/textWrapping/column) فاصل سطرٍ يدويّ يُمثَّل بـ\n.
                // w:cr is an authored manual line break, equivalent to textWrapping.
                // Preserve it in source text instead of joining the adjacent words.
                if ("w:cr" in t)
                    text += "\n";
                if ("w:br" in t) {
                    const brType = t[":@"]?.["@w:type"];
                    if (brType === "page") {
                        if (context.sawText)
                            context.trailingPageBreaks++;
                        else
                            context.recordLeadingPageBreak();
                        context.lastPageBreakKind = "explicit";
                    }
                    else if (brType === "column") {
                        context.columnBreak = true;
                        context.columnBreakPositions.push(context.paraTextLen + text.length);
                        text += "\n";
                    }
                    else
                        text += "\n";
                }
                // ‏w:lastRenderedPageBreak: علامةُ كسرِ الصفحة التي رصّفها Word فعلًا
                // (تظهر داخل w:r كمكوّنٍ واحدٍ بلا نصّ). هي المرجعُ لتقسيم كتب «الشاملة»
                // غير المعالَجة بعلامات {{PG:N}} — تُعامَل ككسرِ صفحةٍ قبل/بعد نصّ الرنّ.
                if ("w:lastRenderedPageBreak" in t) {
                    // Word often serializes the rendered marker beside the explicit
                    // break, separated only by hidden {{PG:n}} metadata. They describe
                    // one boundary; consecutive markers of the same kind remain distinct.
                    if (context.lastPageBreakKind !== "explicit") {
                        if (context.sawText)
                            context.trailingPageBreaks++;
                        else
                            context.recordLeadingPageBreak();
                    }
                    context.lastPageBreakKind = "rendered";
                }
                // ‏w:sym: حرفٌ بخطٍّ رمزيّ (ﷺ/زخارف AGA) — يُحلّ لمحرفٍ فعليّ (إزاحة PUA)
                // ويُضاف للنصّ بخطّه الرمزيّ (لا يُقصى بعد اليوم؛ حصاد «الشاملة الذهبية»).
                // الخطّ الرمزيّ متوفّرٌ في subset-metrics فيُشكَّل بعرضه الصحيح.
                // ‏w:noBreakHyphen: شرطةٌ لا يُكسَر عندها السطر ⟵ شرطةٌ غيرُ فاصلة (U+2011)
                if ("w:noBreakHyphen" in t) {
                    text += "\u2011";
                    if (!hidden) {
                        context.sawText = true;
                        context.lastPageBreakKind = null;
                    }
                }
                // Preserve the discretionary break and its one-character COM story slot.
                if ("w:softHyphen" in t) {
                    sourceSymbols.push({ at: text.length, raw: "\u001f" });
                    text += "\u00ad";
                }
                if ("w:sym" in t) {
                    const a = t[":@"] ?? {};
                    const ch = context.resolveSymChar(a["@w:font"], a["@w:char"]);
                    if (ch) {
                        const raw = context.sourceSymChar(a["@w:font"], a["@w:char"]);
                        if (raw)
                            sourceSymbols.push({ at: text.length, raw });
                        styleRefSymbolOffsets.push({ at: text.length, length: ch.length });
                        text += ch;
                        symFont = a["@w:font"] ?? null;
                        if (!hidden) {
                            context.sawText = true;
                            context.lastPageBreakKind = null;
                        }
                    }
                }
                // مرجعُ حاشية/تعليقٍ ختاميّ: Word يرسم **رقمًا تسلسليًّا** بترتيب الظهور (لا w:id).
                // نحقنه نصًّا فيلتحم بقوسَي «(» و«)» المجاورتين طبيعيًّا فيصير «(N)» كما يعرضه Word.
                if ("w:footnoteReference" in t || "w:endnoteReference" in t) {
                    const a = t[":@"] ?? {};
                    const isEnd = "w:endnoteReference" in t;
                    const refId = a["@w:id"] ?? null;
                    const custom = ["1", "true"].includes(a["@w:customMarkFollows"] ?? "");
                    const seq = isEnd ? context.endnoteSeq : context.footnoteSeq;
                    const num = custom ? seq.n : ++seq.n;
                    noteRef = { id: refId, num, kind: isEnd ? "endnote" : "footnote", custom };
                    if (custom)
                        customMarkStart = text.length;
                    else {
                        text += String(num);
                        if (!hidden) {
                            context.sawText = true;
                            context.lastPageBreakKind = null;
                        }
                    }
                }
                if ("w:footnoteRef" in t)
                    noteBodyRef = "footnote";
                if ("w:endnoteRef" in t)
                    noteBodyRef = "endnote";
                // ‏w:tab: نسجّل موضعه في النصّ (لتقسيم صفّ TOC لاحقًا). الإقصاء يُحسَم بعد
                // الحلقة: صفوف الفهرس تُرصَّف، وبقيّة w:tab تُقصى (excluded=tab) مؤقّتًا.
                // الجدولةُ تفصل الكلمات: نُدخلها محرفَ جدولةٍ فعليًّا في نصّ الرنّ كي يبقى
                // نصُّ الفقرة ومقاطعُها متوافقَين، ولئلّا تلتحم الكلمتان حولها
                // (كانت «بابٌ الأولى» + «ألف» تصير كلمةً واحدة).
                if ("w:tab" in t) {
                    context.tabTextPositions.push(context.paraTextLen + text.length);
                    text += "\t";
                }
                // ‏w:ptab: تقفز إلى موضعٍ مطلقٍ من المرجع لا إلى التوقّف التالي
                if ("w:ptab" in t) {
                    const a = t[":@"] ?? {};
                    context.ptabPositions.push({ at: context.paraTextLen + text.length,
                        relativeTo: a["@w:relativeTo"] ?? "margin",
                        alignment: a["@w:alignment"] ?? "left",
                        leader: (a["@w:leader"] && a["@w:leader"] !== "none") ? a["@w:leader"] : null });
                    text += "\t";
                }
                // الرسمُ قد يسكن داخل mc:AlternateContent أو w:object فالفحصُ السطحيّ
                // يُخطئه (‏ImageParser.dart:1664-1669).
                if ("w:drawing" in t || "w:pict" in t || "mc:AlternateContent" in t
                    || "w:object" in t)
                    context.hasDrawing = true;
                // صورةٌ سطريّة (wp:inline): تحجز صندوقَ سطرٍ بارتفاعها — نلتقط أطولها.
                if (context.drawingRoots(t).length) {
                const sourceAnchorCount = context.anchors.length;
                createInlineDrawingParser({
                    get drawingRoots() { return context.drawingRoots; },
                    get t() { return t; },
                    get collectDeep() { return context.collectDeep; },
                    get inlineImageHTwips() { return context.inlineImageHTwips; }, set inlineImageHTwips(value) { context.inlineImageHTwips = value; },
                    get partRelsRef() { return context.partRelsRef; },
                    get partNameRef() { return context.partNameRef; },
                    get chartsRef() { return context.chartsRef; },
                    get anchors() { return context.anchors; },
                    get parseChart() { return context.parseChart; },
                    get theme() { return context.theme; },
                    get parseTextBox() { return context.parseTextBox; },
                    get styles() { return context.styles; },
                    get numbering() { return context.numbering; },
                    get imageEffectsOf() { return context.imageEffectsOf; },
                    get diagramsRef() { return context.diagramsRef; },
                    get parseDiagramDrawing() { return context.parseDiagramDrawing; },
                })();
                // مسارُ VML (‏w:pict): هندستُه من سمة style لا من wp:extent/wp:posOffset
                if ("w:pict" in t) {
                    for (const va of context.parseVmlShapes(t["w:pict"], context.styles, context.numbering, context.theme)) {
                        context.anchors.push(va);
                    }
                }
                // العائمات: هندسة wp:anchor (الامتداد والموضع والالتفاف) بالـ twips
                createAnchorDrawingParser({
                    get drawingRoots() { return context.drawingRoots; },
                    get t() { return t; },
                    get collectDeep() { return context.collectDeep; },
                    get imageEffectsOf() { return context.imageEffectsOf; },
                    get theme() { return context.theme; },
                    get anchors() { return context.anchors; },
                    get relativeSize() { return context.relativeSize; },
                    get partRelsRef() { return context.partRelsRef; },
                    get partNameRef() { return context.partNameRef; },
                    get chartsRef() { return context.chartsRef; },
                    get parseChart() { return context.parseChart; },
                    get diagramsRef() { return context.diagramsRef; },
                    get parseDiagramDrawing() { return context.parseDiagramDrawing; },
                    get drawingGradient() { return context.drawingGradient; },
                    get themeGradient() { return context.themeGradient; },
                    get parseTextBox() { return context.parseTextBox; },
                    get styles() { return context.styles; },
                    get numbering() { return context.numbering; },
                })();
                for (const anchor of context.anchors.slice(sourceAnchorCount)) {
                    if (anchor.inlineFlow && !hidden)
                        wordInlineSourcePositions.set(anchor, context.paraTextLen + text.length);
                }
                }
                // آلةُ حالة الحقول (حصاد «الشاملة الذهبية»): begin → instrText → separate → **النتيجة** → end.
                // نعلّم رنَّ النتيجة بنوع حقله ليستبدله المُركِّب (رقمُ الصفحة مثلًا).
                if ("w:fldChar" in t) {
                    const ft = t[":@"]?.["@w:fldCharType"];
                    if (ft === "begin") {
                        context.fldDepth++;
                        context.fldKind = null;
                        context.fldInstruction = "";
                        context.fldInResult = false;
                        context.fldResultMarked = false;
                    }
                    else if (ft === "separate") {
                        context.fldKind = context.pageFieldKind(context.fldInstruction) ?? context.styleRefField(context.fldInstruction, context.styles);
                        context.fldInResult = true;
                        context.fldResultMarked = false;
                    }
                    else if (ft === "end") {
                        context.fldDepth = Math.max(0, context.fldDepth - 1);
                        context.fldInResult = false;
                        if (!context.fldDepth) {
                            context.fldKind = null;
                            context.fldInstruction = "";
                        }
                    }
                    context.excluded = context.excluded || "field";
                }
                if ("w:instrText" in t) {
                    const parts = t["w:instrText"];
                    let instr = "";
                    for (const seg of parts)
                        if ("#text" in seg)
                            instr += String(seg["#text"]);
                    context.fldInstruction += instr;
                    context.excluded = context.excluded || "field";
                }
            }
            if (noteRef?.custom && customMarkStart != null) {
                noteRef.customMark = text.slice(customMarkStart);
                if (noteRef.customMark && !hidden) {
                    context.sawText = true;
                    context.lastPageBreakKind = null;
                }
            }
            if (!hidden)
                context.paraTextLen += text.length; // يوافق نصّ الفقرة (المرئيّ) لموضع w:tab
            // علامة رقم الحاشية داخل قصتها رنّ دلالي بلا w:t؛ إبقاؤه ضروري كي
            // يضع العارض الرقم في موضعه المؤلف (مثل القوسين) بدل عمود منفصل.
            if (!text && !noteBodyRef)
                continue;
            const dynamicField = context.simpleFieldKinds[ri]
                ?? (context.fldInResult && context.fldKind ? (context.fldResultMarked ? "" : context.fldKind) : null);
            if (dynamicField)
                context.fldResultMarked = true;
            let sourceText = text;
            let nativeStyleRefText = text;
            for (const symbol of [...sourceSymbols].reverse())
                sourceText = sourceText.slice(0, symbol.at) + symbol.raw + sourceText.slice(symbol.at + 1);
            for (const symbol of [...styleRefSymbolOffsets].reverse())
                nativeStyleRefText = nativeStyleRefText.slice(0, symbol.at) + nativeStyleRefText.slice(symbol.at + symbol.length);
            context.runs.push({
                text,
                ...(styleRefSymbolOffsets.length ? { nativeStyleRefText } : {}),
                ...(styleRefSymbolOffsets.length ? { nativeWordSymbolOffsets: styleRefSymbolOffsets.map(o => ({ ...o })) } : {}),
                ...(sourceText !== text ? { sourceText } : {}),
                noteRef, noteBodyRef,
                family: symFont ?? own.family ?? context.pPrRPr.family ?? runStyle.family ?? context.conditionalStyle?.family ?? context.styleProps.family,
                nativeCsFamily: symFont ? undefined : csSlot(own).csFamily ?? csSlot(runStyle).csFamily ?? csSlot(context.conditionalStyle).csFamily ?? csSlot(context.styleProps).csFamily,
                hidden,
            });
        }
    };
}



function createParagraphParser(context) {
    const levelLinks = new Map();
    for (const [key, props] of context.numbering)
        if (props.paragraphStyleId) {
            const [num, level] = key.split("/");
            const link = `${num}/${props.paragraphStyleId}`;
            if (!levelLinks.has(link))
                levelLinks.set(link, level);
        }
    return () => {
        for (const child of context.flattenBlocks(context.body)) {
            const tableCell = child.cell;
            const p = child.node["w:p"];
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
            const linkedStyles = new Set();
            let linkedStyle = styleId ?? context.styles.defaultParagraphStyleId;
            while (linkedStyle && !linkedStyles.has(linkedStyle) && linkedStyles.size < 12) {
                linkedStyles.add(linkedStyle);
                linkedStyle = context.styles.byId.get(linkedStyle)?.basedOn ?? null;
            }
            let linkedLevel;
            for (const candidateStyle of linkedStyles) {
                linkedLevel = levelLinks.get(`${numId}/${candidateStyle}`);
                if (linkedLevel != null)
                    break;
            }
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
            const markLook = { ...styleProps.look, ...conditionalStyle?.look, ...context.rPrLook(pPrRPrNode, context.theme) };
            const paragraphMark = {
                family: pPrRPr.family ?? conditionalStyle?.family ?? styleProps.family,
                emTwips: markEmTwips, bold: Boolean(markLook.bold), italic: Boolean(markLook.italic),
            };
            let excluded = false;
            const runs = [];
            const anchors = [];
            // كسرُ الصفحة الصريح (w:br type=page): قبل نصّ الفقرة = هي على صفحةٍ جديدة؛
            // بعد نصّها (أو فقرة فارغة) = التالية على صفحةٍ جديدة. sawText يفرّق الحالتين.
            let sawText = false, leadingPageBreaks = 0, trailingPageBreaks = 0;
            let lastPageBreakKind = null;
            let columnBreak = false;
            const columnBreakPositions = [];
            const tabTextPositions = []; // مواضع w:tab في نصّ الفقرة (لتقسيم TOC)
            const ptabPositions = []; // مواضعُ w:ptab المطلقة
            let paraTextLen = 0; // طول نصّ الفقرة المتراكم عبر الرنّات (لموضع w:tab الصحيح)
            let inlineImageHTwips = 0; // أطول صورةٍ سطريّة (تحجز صندوق سطر)
            let hasDrawing = false; // صورة/شكل — يُقصى فقط إن كانت الفقرة صورةً خالصةً بلا نصّ
            const recordLeadingPageBreak = () => {
                leadingPageBreaks++;
                // كل مرساة قُرئت قبل الحد تبقى في الورقة السابقة؛ المراسي اللاحقة
                // تنتمي إلى صفحة النص الجديدة. التكرار يحفظ أكثر من صفحة فارغة.
                for (const anchor of anchors)
                    anchor.pageOffset = (anchor.pageOffset ?? 0) - 1;
            };
            let fldDepth = 0, fldInResult = false, fldResultMarked = false;
            let fldKind = null, fldInstruction = "";
            // نُسطِّح الرنّات: المستوى الأعلى + رنّات داخل w:hyperlink (فهارس TOC تلفّ رقم
            // الصفحة بـPAGEREF في hyperlink) + رنّات fldSimple. هكذا يكتمل نصّ صفّ الفهرس.
            const runNodes = [];
            const hyperlinkRids = []; // rId الرابط لكل runNode
            const simpleFieldKinds = [];
            const collectInlineNodes = (nodes, inheritedHref = null, inheritedField = null) => {
                for (const rNode of nodes) {
                    if ("w:r" in rNode) {
                        runNodes.push(rNode);
                        hyperlinkRids.push(inheritedHref);
                        simpleFieldKinds.push(inheritedField);
                    }
                    else if ("m:oMath" in rNode) {
                        const math = context.parseMathNodes(rNode["m:oMath"]);
                        runNodes.push({ "w:r": [{ "w:t": [{ "#text": context.mathPlainText(math) }] }], "__math": math });
                        hyperlinkRids.push(inheritedHref);
                        simpleFieldKinds.push(inheritedField);
                    }
                    else if ("m:oMathPara" in rNode) {
                        for (const equation of rNode["m:oMathPara"])
                            if ("m:oMath" in equation) {
                                const math = context.parseMathNodes(equation["m:oMath"]);
                                runNodes.push({ "w:r": [{ "w:t": [{ "#text": context.mathPlainText(math) }] }], "__math": math });
                                hyperlinkRids.push(inheritedHref);
                                simpleFieldKinds.push(inheritedField);
                            }
                    }
                    else if ("w:hyperlink" in rNode) {
                        const hyperlink = rNode["w:hyperlink"];
                        const attrs = rNode[":@"];
                        const hid = attrs?.["@r:id"] ?? attrs?.["@w:anchor"] ?? inheritedHref;
                        collectInlineNodes(hyperlink, hid, inheritedField);
                    }
                    else if ("w:fldSimple" in rNode) {
                        const attrs = rNode[":@"] ?? {};
                        const instruction = attrs["@w:instr"] ?? "";
                        const kind = context.pageFieldKind(instruction) ?? context.styleRefField(instruction, context.styles);
                        collectInlineNodes(rNode["w:fldSimple"], inheritedHref, kind);
                        excluded = excluded || "field";
                    }
                    else if ("w:smartTag" in rNode) {
                        // Legacy semantic annotations wrap ordinary visible runs, including
                        // nested smart tags. Their properties are metadata, not displayed text.
                        collectInlineNodes(rNode["w:smartTag"], inheritedHref, inheritedField);
                    }
                    else if ("w:sdt" in rNode) {
                        // Inline content controls are transparent too (date/property controls,
                        // author metadata, and fields embedded in a paragraph).
                        const content = context.first(rNode["w:sdt"], "w:sdtContent");
                        if (content)
                            collectInlineNodes(content, inheritedHref, inheritedField);
                    }
                }
            };
            collectInlineNodes(p);
            createRunParser({
                get runNodes() { return runNodes; },
                get hyperlinkRids() { return hyperlinkRids; },
                get rels() { return context.rels; },
                get first() { return context.first; },
                get rPrProps() { return context.rPrProps; },
                get theme() { return context.theme; },
                get findAttr() { return context.findAttr; },
                get resolveViaStyle() { return context.resolveViaStyle; },
                get styles() { return context.styles; },
                get sawText() { return sawText; }, set sawText(value) { sawText = value; },
                get lastPageBreakKind() { return lastPageBreakKind; }, set lastPageBreakKind(value) { lastPageBreakKind = value; },
                get trailingPageBreaks() { return trailingPageBreaks; }, set trailingPageBreaks(value) { trailingPageBreaks = value; },
                get recordLeadingPageBreak() { return recordLeadingPageBreak; },
                get columnBreak() { return columnBreak; }, set columnBreak(value) { columnBreak = value; },
                get columnBreakPositions() { return columnBreakPositions; },
                get paraTextLen() { return paraTextLen; }, set paraTextLen(value) { paraTextLen = value; },
                get resolveSymChar() { return context.resolveSymChar; },
                get sourceSymChar() { return context.sourceSymChar; },
                get endnoteSeq() { return context.endnoteSeq; },
                get footnoteSeq() { return context.footnoteSeq; },
                get tabTextPositions() { return tabTextPositions; },
                get ptabPositions() { return ptabPositions; },
                get hasDrawing() { return hasDrawing; }, set hasDrawing(value) { hasDrawing = value; },
                get drawingRoots() { return context.drawingRoots; },
                get collectDeep() { return context.collectDeep; },
                get inlineImageHTwips() { return inlineImageHTwips; }, set inlineImageHTwips(value) { inlineImageHTwips = value; },
                get partRelsRef() { return context.partRelsRef; },
                get partNameRef() { return context.partNameRef; },
                get chartsRef() { return context.chartsRef; },
                get anchors() { return anchors; },
                get parseChart() { return context.parseChart; },
                get parseTextBox() { return context.parseTextBox; },
                get numbering() { return context.numbering; },
                get imageEffectsOf() { return context.imageEffectsOf; },
                get diagramsRef() { return context.diagramsRef; },
                get parseDiagramDrawing() { return context.parseDiagramDrawing; },
                get parseVmlShapes() { return context.parseVmlShapes; },
                get relativeSize() { return context.relativeSize; },
                get drawingGradient() { return context.drawingGradient; },
                get themeGradient() { return context.themeGradient; },
                get fldDepth() { return fldDepth; }, set fldDepth(value) { fldDepth = value; },
                get fldKind() { return fldKind; }, set fldKind(value) { fldKind = value; },
                get fldInstruction() { return fldInstruction; }, set fldInstruction(value) { fldInstruction = value; },
                get fldInResult() { return fldInResult; }, set fldInResult(value) { fldInResult = value; },
                get fldResultMarked() { return fldResultMarked; }, set fldResultMarked(value) { fldResultMarked = value; },
                get pageFieldKind() { return context.pageFieldKind; },
                get styleRefField() { return context.styleRefField; },
                get excluded() { return excluded; }, set excluded(value) { excluded = value; },
                get styleProps() { return styleProps; },
                get conditionalStyle() { return conditionalStyle; },
                get rPrLook() { return context.rPrLook; },
                get pPrRPrNode() { return pPrRPrNode; },
                get pPrRPr() { return pPrRPr; },
                get simpleFieldKinds() { return simpleFieldKinds; },
                get runs() { return runs; },
            })();
            // paragraph.text هو نص المصدر الذي تعيده Word automation ويُستخدم لربط
            // خريطة الصفحات؛ run.text يبقى نص العرض الصحيح للخط الرمزي.
            const text = runs.filter((r) => !r.hidden).map((r) => r.sourceText ?? r.text).join("");
            // fldChar/instrText metadata is not display text, but the runs between
            // separate/end are Word's cached visible result. Unknown fields such as
            // GREETINGLINE must keep that result instead of losing the whole paragraph.
            if (excluded === "field" && text.trim())
                excluded = false;
            if (!text.trim())
                excluded = excluded || "empty";
            // صفّ TOC (حصاد «الشاملة الذهبية»): توقّفٌ يمينيٌّ ذو leader (أو نمط toc) مع w:tab
            // فعليّ في رنّ. التقسيم: **آخر** w:tab يفصل المدخل عن رقم الصفحة (الأسبق داخليّة).
            // ‏w:pBdr — حدودُ الفقرة (سُمكٌ + فراغٌ يزيدان ارتفاعَها)
            const pBdrNode = pPr ? context.first(pPr, "w:pBdr") : null;
            const pBdr = pBdrNode ? context.parseBorders(pBdrNode) : null;
            // تظليلُ الفقرة: w:fill مباشرًا أو themeFill محلولًا بالسمة (بأولويّة السمة)
            const pShdAttrs = pPr ? context.findAttr(pPr, "w:shd") : null;
            let pShd = null;
            if (pShdAttrs) {
                const tf = pShdAttrs["@w:themeFill"];
                const base = tf ? context.theme.get(tf) : undefined;
                pShd = base
                    ? context.applyTintShade(base, pShdAttrs["@w:themeFillTint"], pShdAttrs["@w:themeFillShade"])
                    : ((pShdAttrs["@w:fill"] && !["auto", "FFFFFF", "ffffff"].includes(pShdAttrs["@w:fill"]))
                        ? pShdAttrs["@w:fill"].toUpperCase() : null);
            }
            const tabStops = resolveParagraphTabStops(context.styles, styleId, pPr);
            const rightLeaderTab = tabStops.find((t) => (t.val === "right" || t.val === "end") && t.leader && t.leader !== "none");
            const isTocStyle = /^toc/i.test(styleId ?? "");
            let toc = null;
            // صفُّ الفهرس = مدخلٌ + جدولةٌ واحدة + رقمُ صفحة. أكثرُ من جدولةٍ يعني جدولًا
            // نصّيًّا بأعمدةٍ متعدّدة فيمرّ على المسار العامّ (قياسٌ: صفوفُ masjid الـ٦٦
            // كلُّها جدولةٌ واحدة، وgap-tabs أربع).
            if (tabTextPositions.length && (tabTextPositions.length === 1 || isTocStyle)
                && (rightLeaderTab || isTocStyle) && text.trim()) {
                const split = tabTextPositions[tabTextPositions.length - 1];
                const entry = text.slice(0, split).trim();
                const pageNum = text.slice(split).trim();
                const rightTab = rightLeaderTab ?? tabStops.find((t) => t.val === "right" || t.val === "end");
                if (entry && pageNum) {
                    toc = { entry, pageNum, leader: rightLeaderTab?.leader ?? "dot", rightTabTwips: rightTab?.posTwips ?? 0 };
                }
            }
            // صفّ الفهرس يُرصَّف (يُلغى إقصاء field/hyperlink عنه — نصٌّ خالص)
            if (toc) {
                if (excluded === "field")
                    excluded = false;
                for (const run of runs)
                    if (run.href && !/^[a-z]+:/i.test(run.href) && run.inheritedHyperlinkUnderline)
                        run.underline = null;
            }
            // بقيّةُ w:tab (لا فهرس): كانت الفقرةُ **تُقصى بأكملها** فيضيع نصّها (masjid ٣ فقرات،
            // dawra ١). لا نُسقِط نصًّا: تتدفّق الفقرة، ويُصدَّر موضعُ كلّ w:tab في نصّها ليصنع
            // المُركِّبُ قفزةَ الجدولة. الجدولةُ نفسها فاصلٌ كالفراغ في كسر السطر.
            // الصور/الأشكال: تُقصى الفقرةُ فقط إن كانت **صورةً خالصةً بلا نصّ** (طبقةُ overlay).
            // فقرةٌ فيها صورةٌ عائمة (wrapNone) **مع نصّ** يتدفّق نصّها (الصورة طبقةٌ منفصلة)؛ وصورةٌ
            // سطريّة تحجز صندوقَ سطرٍ. حصاد «الشاملة الذهبية» (tadris 8 فقرات نصّ كانت تُسقَط).
            if (hasDrawing && !text.trim() && inlineImageHTwips === 0)
                excluded = excluded || "drawing";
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
            }
            else {
                pageBreaksBefore = Math.max(context.pendingBreaks, ppPageBreak ? 1 : 0, leadingPageBreaks);
                context.pendingBreaks = trailingPageBreaks;
            }
            // ‏w:spacing: وراثة سمّية — سمات المباشر تتقدم وتُكمَّل من السلسلة
            const ownSp = context.spacingProps(pPr);
            const chain = conditionalStyle?.spacing?.present
                ? context.overlaySpacing(context.overlaySpacing(context.styles.defaults.spacing, conditionalStyle.spacing), context.resolveViaStyle(context.styles, styleId ?? context.styles.defaultParagraphStyleId, false).spacing)
                : styleProps.spacing;
            const beforeAuto = ownSp.beforeAuto ?? chain.beforeAuto;
            const afterAuto = ownSp.afterAuto ?? chain.afterAuto;
            const spacing = {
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
                .map(x => x.attrs?.["@w:name"]).filter((x) => Boolean(x));
            const frameAttrs = pPr ? context.findAttr(pPr, "w:framePr") : null;
            const frameNum = (name) => frameAttrs?.[name] != null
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
            if (libraryPageMarkers > 1)
                context.pendingBreaks += libraryPageMarkers - 1;
            // ‏sectPr داخل pPr يختم مقطعًا: هندسته تسري على هذه الفقرة وما سبقها
            const pSect = pPr ? context.first(pPr, "w:sectPr") : null;
            if (pSect) {
                context.sections.push(context.geomFrom(pSect));
                for (let k = context.pendingFrom; k < context.paragraphs.length; k++)
                    context.paragraphs[k].sectionIndex = context.sections.length - 1;
                context.pendingFrom = context.paragraphs.length;
                // نوع بدء المقطع التالي يسكن sectPr **التالي** لا هذا الذي أنهى السابق؛
                // لذلك يؤجل قرار الحد إلى ما بعد جمع sections كلها.
            }
        }
    };
}



















function parseDocument(documentXml, styles, numbering = new Map(), theme = new Map(), rels) {
    const root = parseIndex166(documentXml);
    const doc = first(root, "w:document");
    const body = doc ? first(doc, "w:body") : null;
    if (!body)
        throw new Error("w:body غير موجود");
    const DEFAULT_GEO = {
        pageWTwips: 11906, pageHTwips: 16838, marLeftTwips: 1440, marRightTwips: 1440,
        marTopTwips: 1440, marBottomTwips: 1440, columnTwips: 9026,
        colCount: 1, colSpaceTwips: 708, colWidthTwips: 9026,
        pgNumFmt: null, pgNumStart: null, sectStart: "nextPage",
        docGridLinePitch: null, docGridType: null,
    };
    function geomFrom(sectPr) {
        if (!sectPr)
            return DEFAULT_GEO;
        const pgSz = findAttr(sectPr, "w:pgSz");
        const pgMar = findAttr(sectPr, "w:pgMar");
        const w = Number(pgSz?.["@w:w"] ?? DEFAULT_GEO.pageWTwips);
        const h = Number(pgSz?.["@w:h"] ?? DEFAULT_GEO.pageHTwips);
        const l = Number(pgMar?.["@w:left"] ?? DEFAULT_GEO.marLeftTwips);
        const r = Number(pgMar?.["@w:right"] ?? DEFAULT_GEO.marRightTwips);
        const t = Number(pgMar?.["@w:top"] ?? DEFAULT_GEO.marTopTwips);
        const b = Number(pgMar?.["@w:bottom"] ?? DEFAULT_GEO.marBottomTwips);
        const headerRefs = {}, footerRefs = {};
        for (const node of sectPr) {
            for (const [key, bag] of [["w:headerReference", headerRefs], ["w:footerReference", footerRefs]]) {
                if (!(key in node))
                    continue;
                const a = node[":@"] ?? {};
                const ty = a["@w:type"] ?? "default";
                const rid = a["@r:id"];
                if (rid)
                    bag[ty] = rid;
            }
        }
        // ‏w:cols: أعمدة متساوية أو قائمة w:col صريحة عندما equalWidth="0".
        const colsAttr = findAttr(sectPr, "w:cols");
        const colsNode = first(sectPr, "w:cols");
        const explicitColumns = (colsNode ?? []).flatMap(node => {
            if (!("w:col" in node))
                return [];
            const attrs = node[":@"] ?? {};
            const widthTwips = Number(attrs["@w:w"]);
            if (!Number.isFinite(widthTwips) || widthTwips <= 0)
                return [];
            const spaceAfterTwips = Number(attrs["@w:space"] ?? colsAttr?.["@w:space"] ?? 0);
            return [{ widthTwips, spaceAfterTwips: Number.isFinite(spaceAfterTwips) ? spaceAfterTwips : 0 }];
        });
        const colCount = Math.max(1, explicitColumns.length || Number(colsAttr?.["@w:num"] ?? 1) || 1);
        const colSpaceTwips = Number(colsAttr?.["@w:space"] ?? 708);
        const usable = w - l - r;
        const colWidthTwips = explicitColumns[0]?.widthTwips ?? (colCount > 1
            ? Math.floor((usable - colSpaceTwips * (colCount - 1)) / colCount) : usable);
        const notePr = (kind) => {
            const host = first(sectPr, `w:${kind}Pr`);
            if (!host)
                return undefined;
            const val = (tag) => findAttr(host, `w:${tag}`)?.["@w:val"];
            const out = {};
            const start = val("numStart");
            if (start != null && Number.isFinite(Number(start)))
                out.start = Number(start);
            const restart = val("numRestart");
            if (restart)
                out.restart = restart;
            const fmt = val("numFmt");
            if (fmt)
                out.fmt = fmt;
            const position = val("pos");
            if (position)
                out.position = position;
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
                ? Number(findAttr(sectPr, "w:pgNumType")["@w:start"]) : null,
            sectStart: findAttr(sectPr, "w:type")?.["@w:val"] ?? "nextPage",
            docGridLinePitch: findAttr(sectPr, "w:docGrid")?.["@w:linePitch"] != null
                ? Number(findAttr(sectPr, "w:docGrid")["@w:linePitch"]) : null,
            docGridType: findAttr(sectPr, "w:docGrid")?.["@w:type"] ?? null,
            headerDistTwips: Number(pgMar?.["@w:header"] ?? 720),
            footerDistTwips: Number(pgMar?.["@w:footer"] ?? 720),
            titlePg: first(sectPr, "w:titlePg") !== null,
            ...(footnotePr ? { footnotePr } : {}),
            ...(endnotePr ? { endnotePr } : {}),
            ...(() => {
                const pgBorders = collectDeep(sectPr, "w:pgBorders")[0];
                if (!pgBorders)
                    return { pageBorders: null };
                return {
                    pageBorders: parseBorders(pgBorders.node),
                    pageBorderOffsetFrom: (pgBorders.attrs["@w:offsetFrom"] === "text" ? "text" : "page"),
                    pageBorderDisplay: (pgBorders.attrs["@w:display"] ?? "allPages"),
                    pageBorderZOrder: (pgBorders.attrs["@w:zOrder"] === "back" ? "back" : "front"),
                };
            })() };
    }
    const sections = [];
    let pendingFrom = 0; // أول فقرة لم يُسند مقطعها بعد
    const paragraphs = [];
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
        get first() { return first; },
        get flattenBlocks() { return flattenBlocks; },
        get MAX_TABLE_NESTING() { return MAX_TABLE_NESTING; },
        get findAttr() { return findAttr; },
        get styles() { return styles; },
        get parseBorders() { return parseBorders; },
        get collectDeep() { return collectDeep; },
        get tableCounter() { return tableCounter; }, set tableCounter(value) { tableCounter = value; },
        get tableStyleRegionForCell() { return tableStyleRegionForCell; },
    });
    createParagraphParser({
        get flattenBlocks() { return flattenBlocks; },
        get body() { return body; },
        get idx() { return idx; }, set idx(value) { idx = value; },
        get first() { return first; },
        get findAttr() { return findAttr; },
        get resolveViaStyle() { return resolveViaStyle; },
        get styles() { return styles; },
        get pPrFlag() { return pPrFlag; },
        get numbering() { return numbering; },
        get indProps() { return indProps; },
        get rPrProps() { return rPrProps; },
        get theme() { return theme; },
        get rPrLook() { return rPrLook; },
        get parseMathNodes() { return parseMathNodes; },
        get mathPlainText() { return mathPlainText; },
        get pageFieldKind() { return pageFieldKind; },
        get styleRefField() { return styleRefField; },
        get rels() { return rels; },
        get resolveSymChar() { return resolveSymChar; },
        get sourceSymChar() { return sourceSymChar; },
        get endnoteSeq() { return endnoteSeq; },
        get footnoteSeq() { return footnoteSeq; },
        get drawingRoots() { return drawingRoots; },
        get collectDeep() { return collectDeep; },
        get partRelsRef() { return documentPartContext.partRelsRef; },
        get partNameRef() { return documentPartContext.partNameRef; },
        get chartsRef() { return documentPartContext.chartsRef; },
        get parseChart() { return parseChart; },
        get parseTextBox() { return parseTextBox; },
        get imageEffectsOf() { return imageEffectsOf; },
        get diagramsRef() { return documentPartContext.diagramsRef; },
        get parseDiagramDrawing() { return parseDiagramDrawing; },
        get parseVmlShapes() { return parseVmlShapes; },
        get relativeSize() { return relativeSize; },
        get drawingGradient() { return drawingGradient; },
        get themeGradient() { return themeGradient; },
        get parseBorders() { return parseBorders; },
        get applyTintShade() { return applyTintShade; },
        get parseTabStops() { return parseTabStops; },
        get pendingBreaks() { return pendingBreaks; }, set pendingBreaks(value) { pendingBreaks = value; },
        get spacingProps() { return spacingProps; },
        get overlaySpacing() { return overlaySpacing; },
        get paragraphs() { return paragraphs; },
        get sections() { return sections; },
        get geomFrom() { return geomFrom; },
        get pendingFrom() { return pendingFrom; }, set pendingFrom(value) { pendingFrom = value; },
    })();
    // ‏sectPr الـbody يختم المقطع الأخير (البقية كلها له)
    sections.push(geomFrom(first(body, "w:sectPr")));
    for (let k = pendingFrom; k < paragraphs.length; k++)
        paragraphs[k].sectionIndex = sections.length - 1;
    // غيابُ header/footerReference في مقطع Word يعني «Link to Previous»، لا
    // غيابَ الرأس أو التذييل. نورّث كل نوع على حدة، مع إبقاء المرجع المحلي مقدّمًا.
    for (let i = 1; i < sections.length; i++) {
        const prev = sections[i - 1];
        const cur = sections[i];
        cur.headerRefs = { ...(prev.headerRefs ?? {}), ...(cur.headerRefs ?? {}) };
        cur.footerRefs = { ...(prev.footerRefs ?? {}), ...(cur.footerRefs ?? {}) };
    }
    // ‏w:type يصف كيف يبدأ المقطع المالك له. أول فقرة ذات sectionIndex=i هي
    // موضع الحد مع السابق؛ continuous يبقى في الورقة نفسها، والبقية حد صفحة.
    for (let i = 1; i < sections.length; i++) {
        if (sections[i].sectStart === "continuous")
            continue;
        const firstParagraph = paragraphs.find(paragraph => paragraph.sectionIndex === i);
        if (!firstParagraph)
            continue;
        firstParagraph.pageBreaksBefore = (firstParagraph.pageBreaksBefore ?? 0) + 1;
        firstParagraph.pageBreakBefore = true;
    }
    // الفهارس اليدوية قد تكون سلسلة صفوف tab+رقم بلا TOC style ولا leader
    // مباشر (التوقف موروث/افتراضي). لا نرقّي سطرًا منفردًا؛ السلسلة الطويلة
    // وحدها دلالة جدول محتويات يدوي، ونستعير موضع التوقف من أي صف TOC صريح فيها.
    for (let start = 0; start < paragraphs.length;) {
        const candidate = (paragraph) => !paragraph.tableCell
            && paragraph.tabAt.length === 1
            && /^.+\t\s*[0-9٠-٩]+\s*$/u.test(paragraph.text.trim());
        if (!candidate(paragraphs[start])) {
            start++;
            continue;
        }
        let end = start + 1;
        while (end < paragraphs.length && candidate(paragraphs[end]))
            end++;
        if (end - start >= 3) {
            const explicit = paragraphs.slice(start, end).find(paragraph => paragraph.toc);
            const rightTabTwips = explicit?.toc?.rightTabTwips ?? 0;
            for (let i = start; i < end; i++)
                if (!paragraphs[i].toc) {
                    const paragraph = paragraphs[i];
                    const split = paragraph.text.lastIndexOf("\t");
                    paragraph.toc = { entry: paragraph.text.slice(0, split).trim(),
                        pageNum: paragraph.text.slice(split + 1).trim(), leader: "dot", rightTabTwips };
                }
        }
        start = end;
    }
    const section = sections[sections.length - 1];
    const pageBackground = documentXml.match(/<w:background\b[^>]*\bw:color="([0-9A-Fa-f]{6})"/)?.[1]
        ?.toUpperCase();
    return { section, sections, paragraphs, compatibilityMode: 11, defaultTabStop: 720,
        ...(pageBackground ? { pageBackground } : {}),
        footnotes: new Map(), endnotes: new Map(), numbering,
        headerFooters: new Map(), relTargets: new Map(),
        evenAndOddHeaders: false, partRels: new Map(), mediaFiles: new Map(), embeddedFonts: new Map() };
}

export function indexBody166(bytes) {
    const { documentXml, stylesXml, settingsXml, numberingXml, footnotesXml, endnotesXml, headerFooterParts, documentRels, themeXml, partRels, diagramDrawings, chartParts, mediaFiles, embeddedFonts } = openDocx(bytes);
    documentPartContext.partRelsRef = partRels;
    documentPartContext.diagramsRef = diagramDrawings;
    documentPartContext.chartsRef = chartParts;
    documentPartContext.partNameRef = "document.xml";
    const theme = parseTheme(themeXml);
    const styles = parseStyles(stylesXml, theme);
    const numbering = parseNumbering(numberingXml);
    const model = parseDocument(documentXml, styles, numbering, theme, documentRels);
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
        const paragraph = model.paragraphs[pi];
        const sectionChanged = previousSection >= 0 && paragraph.sectionIndex !== previousSection;
        previousSection = paragraph.sectionIndex;
        for (const kind of ["footnote", "endnote"]) {
            const local = model.sections[paragraph.sectionIndex]?.[`${kind}Pr`];
            const pref = { ...model.noteSettings[kind], ...local };
            if ((pref.restart === "eachPage" && paragraph.pageBreakBefore && pi > 0)
                || (sectionChanged && (pref.restart === "eachSect" || local?.start != null)))
                counters[kind] = pref.start - 1;
        }
        for (const run of paragraph.runs) {
            const ref = run.noteRef;
            if (!ref)
                continue;
            const kind = ref.kind === "endnote" ? "endnote" : "footnote";
            const local = model.sections[paragraph.sectionIndex]?.[`${kind}Pr`];
            const pref = { ...model.noteSettings[kind], ...local };
            if (!ref.custom)
                ref.num = ++counters[kind];
            ref.fmt = pref.fmt;
        }
    }
    return {paragraphs:model.paragraphs};
}
