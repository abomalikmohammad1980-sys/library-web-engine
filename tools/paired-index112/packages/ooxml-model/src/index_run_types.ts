import { type MathNode } from './index_paragraph_types.js'
import { type StyleTable } from './index_style_types.js'

// ---------- الأنواع
export interface EffectiveRun {
  /** Authored run/style typography, excluding formatting of the paragraph mark. */
  nativeWordRunBold?: boolean;
  nativeWordTypography?: boolean;
  nativeWordRunItalic?: boolean;
  /** Optional PDF-proven numeric overlay; authored family/text remain unchanged. */
  nativeDigitFamily?: string;
  /** Native layout resolves script size against the authored run, never the CSS container. */
  nativeScriptSizeTwips?: number;
  /** Retained ASCII/hAnsi font; selected only by source-bound native layout. */
  nativeLatinFamily?: string | undefined;
  nativeCsFamily?:string|undefined;
  nativeCsSizeTwips?:number|undefined;
  /** Original authored font retained before native font aliasing, for verified COM symbol matching only. */
  nativeSourceFamily?: string | undefined;
  /** Text content used by native STYLEREF; source w:sym contributes no w:t text. */
  nativeStyleRefText?: string;
  /** Authored w:sym positions; literal w:t private-use characters are excluded. */
  nativeWordSymbolOffsets?: Array<{at:number;length:number}>;
  nativeWordSourceRunIndex?:number;
  /** Source-derived note body marker; display only, never replaces authored text. */
  nativeNoteDisplayNumber?:string;
  text: string;
  /** نص Word الخام للمطابقة مع Document.Range.Text. يختلف عن نص العرض فقط
   * للخطوط الرمزية القديمة: Word COM يعيد بايت الرمز بينما الرسم يحتاج PUA. */
  sourceText?: string;
  /** معادلة Word ‏(OMML) محفوظة كبنية دلالية؛ text هو تمثيلها الخطي للبحث. */
  math?: MathNode | null;
  /** اتجاهٌ صريح على مستوى الرنّ من w:rtl/w:ltr؛ null/غياب = يرث الفقرة. */
  direction?: "rtl" | "ltr" | null;
  /** مرجعُ حاشية/تعليقٍ ختاميّ في هذا الرنّ (رقمُه التسلسليّ ومعرّفه) — أو null */
  noteRef?: { id: string | null; num: number; kind: string; fmt?: string;
    /** w:customMarkFollows: Word uses the following run text as the mark and
     * does not substitute an automatic sequence number. */
    custom?: boolean; customMark?: string } | null;
  /** موضع w:footnoteRef/w:endnoteRef داخل قصة الحاشية، وليس مرجعًا جديدًا. */
  noteBodyRef?: "footnote" | "endnote" | null;
  /** ‏w:vertAlign=superscript — علامةُ الحاشية تُرفَع وتُصغَّر (تدخل صندوق السطر) */
  superscript?: boolean;
  /** رابط تشعبي (من w:hyperlink) — يُفتَح عند النقر */
  href?: string | null;
  /** ‏w:b أو w:bCs — عريض (يرفع ارتفاع السطر: آليّة الصندوق) */
  bold?: boolean;
  /** رنُّ **نتيجةِ حقل صفحة** — يُستبدَل نصُّه وقت الترصيف. */
  fieldResult?: string | null;
  family: string | null;
  /** حجم الخط بالـ twips ‏(w:sz أنصاف نقاط × 10) — شبكة ADR-0004 */
  emTwips: number | null;
  /** ‏w:vanish — نص مخفي لا يعرضه Word (تستخدمه علامات {{PG:N}} في خط التحضير) */
  hidden: boolean;
  /** لونُ النصّ RRGGBB (‏w:color أو themeColor محلولًا) — null يعني «يقرّره Word» */
  color?: string | null;
  /** ‏w:highlight — اسمُ لونِ التظليل (yellow/cyan…) كما يسمّيه OOXML */
  highlight?: string | null;
  /** ‏w:u@val — نوعُ التسطير (single/double/…)، وnone/غياب = بلا تسطير */
  underline?: string | null;
  /** Hyperlink character-style underline, absent direct underline formatting. */
  inheritedHyperlinkUnderline?: boolean;
  /** لونُ التسطير إن خالف لونَ النصّ */
  underlineColor?: string | null;
  /** ‏w:strike / w:dstrike — شطبٌ مفردٌ أو مزدوج */
  strike?: boolean;
  doubleStrike?: boolean;
  /** ‏w:caps / w:smallCaps — تكبيرُ الحروف (لا أثرَ في العربيّة، وله في اللاتينيّة) */
  caps?: boolean;
  smallCaps?: boolean;
  /** ‏w:i / w:iCs — مائل */
  italic?: boolean;
  /** ‏w:vertAlign=subscript */
  subscript?: boolean;
  /** ‏w:spacing@val — تباعدُ المحارف بالـtwips (موجبٌ يوسّع، سالبٌ يضيّق) */
  charSpacing?: number;
  /** ‏w:position@val — رفعُ/خفضُ خطّ الأساس (أنصافُ نقاط ⟵ twips ×١٠) */
  position?: number;
  /** ‏w:kern@val — أدنى حجمٍ يُفعَّل عنده التقنين (أنصافُ نقاط) */
  kern?: number;
  /** ‏w:w@val — مقياس عرض المحارف نسبةً مئويةً (100 = بلا تغيير). */
  charScale?: number;
  /** ‏w14:textFill/w14:gradFill — تدرج حشو الغليفات، لا خلفية الرن. */
  textGradient?: { angle: number; stops: { pos: number; color: string }[] };
  /** ‏w14:textOutline — حد الغليف بعرض twips ولون محلول. */
  textOutline?: { widthTwips: number; color: string };
  /** ‏w14:shadow — ظل الغليف: إزاحة وتمويه بالـtwips ولون/عتامة محلولان. */
  textShadow?: { xTwips: number; yTwips: number; blurTwips: number; color: string; opacity: number };
  /** ‏w14:reflection — نسخة غليف مستقلة لا تدخل قياس السطر أو التفافه. */
  textReflection?: { xTwips: number; yTwips: number; blurTwips: number;
    scaleX: number; scaleY: number; startOpacity: number; endOpacity: number;
    startPosition: number; endPosition: number; fadeAngle: number };
  /** ‏w14:ligatures — مجموعة ميزات ligature المطلوبة صراحة. */
  ligatures?: string;
  /** ‏w:lang — لغات النص اللاتيني/ثنائي الاتجاه/شرق آسيا بعد سلسلة الأنماط. */
  language?: string;
  bidiLanguage?: string;
  eastAsiaLanguage?: string;
}

export type PageFieldKind = "PAGE" | "NUMPAGES" | "SECTIONPAGES";

/** اسم الحقل هو أول token في تعليمة Word؛ PAGEREF حقل مستقل وليس PAGE. */
export function pageFieldKind(instruction: string): PageFieldKind | null {
  const name = instruction.trim().match(/^([A-Za-z]+)/)?.[1]?.toUpperCase();
  return name === "PAGE" || name === "NUMPAGES" || name === "SECTIONPAGES" ? name : null;
}

/** ترميز STYLEREF يحتفظ بمعرّف النمط كي يستطيع الرأس حله لكل صفحة. */
export function styleRefField(instruction: string, styles: StyleTable): string | null {
  const match = instruction.trim().match(/^STYLEREF\s+(?:"([^"]+)"|([^\s\\]+))/i);
  const name = match?.[1] ?? match?.[2];
  if (!name) return null;
  // Built-in heading names are stored in styles.xml in English even when the
  // field instruction uses Word's localized UI name (e.g. «عنوان 2»).
  const heading = name.match(/^(?:ال)?عنوان\s*(\d+)$/);
  const candidates = [name, name.toLowerCase(), ...(heading ? [`heading ${heading[1]}`, `Heading${heading[1]}`] : [])];
  const id = candidates.map(candidate => styles.nameToId.get(candidate)
    ?? styles.nameToId.get(candidate.toLowerCase())
    ?? (styles.byId.has(candidate) ? candidate : null)).find(Boolean) ?? null;
  return id ? `STYLEREF:${id}` : null;
}

