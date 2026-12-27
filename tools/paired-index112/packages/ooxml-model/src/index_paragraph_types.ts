import { type EffectiveRun } from './index_run_types.js'
import { type FloatAnchor } from './index_anchor_types.js'
import { type SpacingProps } from './index_paragraph_properties.js'
import { type BorderSide, type TabStop, type TocRow, type TableCellCtx } from './index_table_types.js'

/** الحد الأدنى الدلالي المشترك بين OMML وMathML، مع إبقاء الفروع غير المعروفة صفوفًا. */
export type MathNode =
  | { kind: "row"; children: MathNode[] }
  | { kind: "text"; text: string }
  | { kind: "fraction"; numerator: MathNode; denominator: MathNode }
  | { kind: "sup" | "sub"; base: MathNode; script: MathNode }
  | { kind: "subsup"; base: MathNode; sub: MathNode; sup: MathNode }
  | { kind: "radical"; degree: MathNode | null; radicand: MathNode }
  | { kind: "delimiter"; begin: string; end: string; content: MathNode }
  | { kind: "matrix"; rows: MathNode[][] }
  | { kind: "nary"; operator: string; base: MathNode; sub: MathNode | null; sup: MathNode | null; limits: boolean }
  | { kind: "accent"; base: MathNode; char: string; position: "top" | "bottom" }
  | { kind: "function"; name: MathNode; argument: MathNode }
  | { kind: "limit"; base: MathNode; limit: MathNode; position: "lower" | "upper" };

export interface BodyParagraph {
  /** Synthetic owner for a measured floating shape; it contributes no text line. */
  nativeAnchorOnly?: boolean;
  nativeStyleRefText?: string;
  /** Source-bound Word layout honors its explicit automatic spacing multiplier. */
  nativeWordSpacing?: boolean;
  /** Verified Word 2003 automatic paragraph spacing, separate from stored numeric spacing. */
  nativeAutoSpacingTwips?: number;
  nativeFirstOnPage?: boolean;
  /** Verified Word source line ownership. Offsets use the visible source run stream, not field expansion. */
  nativeWordLines?:Array<{startOffset:number;endOffset:number;sourceText:string;heightTwips?:number;insertionTopTwips:number;physicalPage:number;sourceRunIndices?:number[]}>;
  nativeWordLinesCompletePage?:boolean;
  /** Source Word visual note fragment rectangle, never an inferred text baseline. */
  nativeWordNoteTopTwips?:number;
  /** Word 2003 compatibility interprets legacy left/right indents in RTL order. */
  nativeLegacyBidiIndents?: boolean;
  index: number;
  /** أسماء w:bookmarkStart الواقعة في الفقرة — أهدافُ الروابط الداخلية والفهرس. */
  bookmarkIds?: string[];
  runs: EffectiveRun[];
  text: string;
  styleId: string | null;
  jc: string | null;
  bidi: boolean;
  /** مسافات بادئة بالـ twips */
  indLeft: number;
  indRight: number;
  indFirstLine: number;
  excluded: false | "table" | "drawing" | "field" | "tab" | "sym" | "empty";
  /** فهرس مقطع الفقرة في DocumentModelV0.sections */
  sectionIndex: number;
  /** فقرة معدودة (w:numPr بـnumId فعّال) — علامتها تُرسم ولا تعيش في النص */
  numbered: boolean;
  /** Source-derived list marker for native page packets; never part of paragraph text. */
  nativeNumberMarker?:string;
  /** معرّف الترقيم (numId) لتجميع الفقرات المعدودة */
  numId: string | null;
  /** مستوى الترقيم (ilvl) للفقرات المعدودة متعددة المستويات */
  ilvl: string | null;
  /** كائنات عائمة مرساة في هذه الفقرة (wp:anchor) — تضيّق أسطر الجوار */
  anchors: FloatAnchor[];
  /** ‏w:spacing محسومًا (مباشر ← سلسلة النمط ← docDefaults) — الترصيف الرأسي */
  spacing: SpacingProps;
  /** حجم «علامة الفقرة» (rPr داخل pPr ← النمط) بالـ twips — يشارك في ارتفاع
   *  السطر ولو غير مرئي (فرضية masjid ‏a4: ‏+19..21 = فرق نصف نقطة) */
  markEmTwips: number | null;
  /** خط علامة الترقيم بشريحة ASCII (rFonts ascii من rPr علامة الفقرة) —
   *  أرقام العلامة «1.» لاتينية فتُرسم به وترفع ascent سطرها (لغز 586) */
  markAsciiFamily: string | null;
  /** Resolved paragraph-mark face; supplies the line box of a textless paragraph. */
  paragraphMark?: { family: string | null; emTwips: number | null; bold: boolean; italic: boolean };
  /** يجب أن تبدأ هذه الفقرة في صفحةٍ جديدة — من w:pageBreakBefore، أو كسرِ
   *  صفحةٍ صريح (w:br type=page) قبلها، أو حدِّ مقطعٍ (sectPr nextPage). generic. */
  pageBreakBefore: boolean;
  /** عدد حدود الصفحات قبل الفقرة. أكبر من 1 يحفظ صفحات فارغة/كسورًا
   * متتالية لا يستطيع boolean تمثيلها. */
  pageBreaksBefore?: number;
  /** ضبط الأرملة/اليتيم (w:widowControl) — افتراضيّ Word مُفعَّل (true)؛ val=0 يعطّله.
   *  مُفعَّلًا: لا يُترَك سطرٌ وحيدٌ للفقرة أعلى صفحةٍ أو أسفلها عند الكسر. */
  widowControl: boolean;
  /** ‏w:suppressAutoHyphens — تعطيل الفصل الآلي للكلمات في هذه الفقرة. */
  suppressAutoHyphens?: boolean;
  /** ‏w:outlineLvl: ‏0..8 عنوان، و9 متن بلا مستوى outline. */
  outlineLevel?: number | null;
  keepNext?: boolean;
  keepLines?: boolean;
  /** ‏w:contextualSpacing — يلغي before/after لهذه الفقرة عند مجاورة فقرة
   * من النمط نفسه؛ يبقى كل جانب مستقلًا حتى لا نسقط مسافة الفقرة الأخرى. */
  contextualSpacing?: boolean;
  /** ‏w:snapToGrid=0 — هذه الفقرةُ لا تتبع شبكةَ المستند */
  snapToGrid?: boolean;
  /** ‏w:framePr — إطار فقرة الرأس/التذييل. الفقرات المتجاورة ذات التوقيع
   * نفسه تنتمي إلى إطار مركب واحد وتعلو فقرة الارتكاز التالية. */
  framePr?: { signature: string; w: number | null; h: number | null;
    x: number | null; y: number | null; hSpace: number; vSpace: number;
    hAnchor: string; vAnchor: string; xAlign: string | null;
    yAlign: string | null; wrap: string } | null;
  /** ‏w:br type="column" في الفقرة — تبدأ التاليةُ عمودًا جديدًا */
  columnBreak?: boolean;
  /** مواضع فواصل الأعمدة داخل نص الفقرة المرئي؛ الموضع يسبق محرف \n التمثيلي. */
  columnBreakAt?: number[];
  /** تظليلُ الفقرة (‏w:pPr/w:shd@w:fill أو themeFill محلولًا) — RRGGBB أو null */
  shd?: string | null;
  /** ‏w:pBdr — حدودُ الفقرة (تزيد ارتفاعها بسُمكها + w:space) */
  pBdr?: { top: BorderSide | null; bottom: BorderSide | null;
    left: BorderSide | null; right: BorderSide | null } | null;
  /** توقّفات الجدولة المخصّصة (w:pPr/w:tabs/w:tab) — بالـtwips. */
  tabStops: TabStop[];
  /** مواضعُ w:tab داخل نصّ الفقرة (فهارس محارف) — للقفز إلى التوقّف التالي. */
  tabAt: number[];
  /** ‏w:ptab — جدولةٌ **مطلقةُ الموضع** لا تتبع شبكةَ التوقّفات: تقفز إلى موضعٍ
   *  محسوبٍ من المرجع (‏margin/indent/leftMargin) بمحاذاةٍ (left/center/right). */
  ptabAt: { at: number; relativeTo: string; alignment: string; leader: string | null }[];
  /** صفُّ جدول محتوياتٍ (TOC): مدخلٌ / قائدٌ يتمدّد / رقمُ صفحة — من حصاد «الشاملة
   *  الذهبية». يُكتشَف بنمطٍ toc أو بتوقّفٍ يمينيٍّ ذي leader مع w:tab فعليّ في رنّ.
   *  حين يوجد، الفقرة **لا تُقصى** بل تُرسَم صفًّا ثلاثيًّا. */
  toc: TocRow | null;
  /** ارتفاع أطولِ صورةٍ سطريّة (wp:inline) في الفقرة بالـtwips — تحجز صندوقَ سطرٍ
   *  بارتفاعها (تؤثّر في التدفّق العموديّ). 0 إن لا صورة سطريّة. حصاد «الشاملة الذهبية». */
  inlineImageHTwips: number;
  /** موضعُ الفقرة في جدولٍ (خليّة) — للتخطيط الشبكيّ في المُركِّب. null لغير الجداول.
   *  حصاد «الشاملة الذهبية»: عرضُ العمود وموضعُه من tblGrid، وحدود الصفّ/الخليّة. */
  tableCell: TableCellCtx | null;
}
