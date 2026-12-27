import { type Borders4 } from './index_table_types.js'
import { type BodyParagraph } from './index_paragraph_types.js'
import { type NumberingTable } from './index_numbering.js'

export interface SectionGeometry {
  pageWTwips: number;
  pageHTwips: number;
  marLeftTwips: number;
  marRightTwips: number;
  /** الهامش العلوي — بداية الصفحة الرأسية (القاعدة 8) */
  marTopTwips: number;
  marBottomTwips: number;
  /** عرض عمود المتن = العرض − الهامشان */
  columnTwips: number;
  /** مراجعُ الترويسة/التذييل لهذا المقطع: النوع (default/even/first) → rId */
  headerRefs?: Record<string, string>;
  footerRefs?: Record<string, string>;
  /** مسافةُ الترويسة/التذييل عن حافّة الصفحة (w:pgMar@header/@footer) بالـtwips */
  headerDistTwips?: number;
  footerDistTwips?: number;
  /** ‏w:titlePg — صفحةٌ أولى بترويسةٍ/تذييلٍ مختلفَين */
  titlePg?: boolean;
  /** ‏w:cols — عددُ الأعمدة (١ افتراضًا) والمسافةُ بينها وعرضُ العمود الواحد بالـtwips.
   *  متساويةٌ ما لم يُصرَّح بغير ذلك؛ في RTL العمودُ الأوّل على اليمين. */
  colCount: number;
  colSpaceTwips: number;
  colWidthTwips: number;
  /** ‏w:cols@equalWidth="0" — هندسة الأعمدة الصريحة بالترتيب المنطقي. */
  explicitColumns?: { widthTwips: number; spaceAfterTwips: number }[];
  /** ‏w:pgNumType — تنسيقُ رقم الصفحة (decimal/arabicAbjad/…) وبدايةُ الترقيم.
   *  ‏start موجودةٌ ⟵ الترقيمُ يُستأنَف من هذا الرقم في أوّل صفحةٍ من المقطع. */
  pgNumFmt: string | null;
  pgNumStart: number | null;
  /** ‏w:type — كيف يبدأ المقطع: nextPage (افتراضيّ) / continuous / evenPage / oddPage */
  sectStart: string;
  /** ‏w:docGrid — شبكةُ المستند: linePitch أرضيّةٌ لارتفاع السطر (كلُّ كتبنا ٣٦٠tw)،
   *  وtype (‏none/lines/linesAndChars/snapToChars) يحدّد هل تُطبَّق. */
  docGridLinePitch: number | null;
  docGridType: string | null;
  /** ‏w:pgBorders — إطار الصفحة بأضلاعه ومسافاتِه عن الحافة. */
  pageBorders?: Borders4 | null;
  pageBorderOffsetFrom?: "page" | "text";
  pageBorderDisplay?: "allPages" | "firstPage" | "notFirstPage";
  pageBorderZOrder?: "front" | "back";
  /** تجاوزات الحواشي المحلية في sectPr؛ غير المذكور يرث settings.xml. */
  footnotePr?: Partial<NotePreferences>;
  endnotePr?: Partial<NotePreferences>;
}

export interface NotePreferences {
  start: number;
  restart: string;
  fmt: string;
  position: string;
}

export interface NativeWordTableRow {
 physicalPage:number;story:'body';tableId:number;rowIndex:number;
 paragraphIndices:number[];sourceTexts:string[];
 topTwips:number;heightTwips:number;leftTwips:number;widthTwips:number;
}
export interface DocumentModelV0 {
  /** Validated native physical Word table rows; legacy models omit them. */
  nativeWordTableRows?: NativeWordTableRow[];
  /** Source-bound native Word note ownership. Legacy documents omit this capability. */
  nativeWordNotePages?: Array<Array<{id:string;num:number;continuesBefore:boolean;paragraphs:BodyParagraph[];separatorGeometry?:{kind:'separator'|'continuationSeparator';leftTwips:number;topTwips:number;widthTwips:number;heightTwips:number}}>>;
  /** Source-bound preceding STYLEREF values for random-access native pages. */
  nativePrecedingStyleRefs?: Record<string,string>;
  /** ‏w:document/w:background@color — لون ورقة المستند العام (RGB). */
  pageBackground?: string;
  /** ‏w:defaultTabStop — فاصل التوقفات التلقائية بالـ twips (افتراضي 720) */
  defaultTabStop: number;
  /** هندسة المقطع الأخير — توافق خلفي؛ المعتمد: sections[sectionIndex] */
  section: SectionGeometry;
  /** كل مقاطع المستند بترتيبها (sectPr داخل pPr يختم مقطعًا، وsectPr
   *  الـbody يختم الأخير) — درس sample-muqtarah: مقطع عمودي ثم عرضي،
   *  واعتماد الأخير وحده أعطى عمودًا 14299 لفقرات عمودها 8722. */
  sections: SectionGeometry[];
  paragraphs: BodyParagraph[];
  /** من settings.xml؛ ‏11 عند الغياب (ما قبل 2010) — مفتاح القاعدة 16 */
  compatibilityMode: number;
  /** الحواشي: معرّفُ الحاشية → فقراتُها (من footnotes.xml). فارغةٌ إن لا حواشي. */
  footnotes: Map<string, BodyParagraph[]>;
  /** التعليقات الختاميّة: معرّف → فقرات (من endnotes.xml) */
  endnotes: Map<string, BodyParagraph[]>;
  noteSettings?: {
    footnote: NotePreferences;
    endnote: NotePreferences;
  };
  /** الترقيم: "numId/ilvl" → خصائصُ المستوى (بادئات المسافات + تنسيق/قالب/بداية العلامة) */
  numbering: NumberingTable;
  /** الترويسات/التذييلات: اسمُ الجزء (header1.xml…) → فقراتُه */
  headerFooters: Map<string, BodyParagraph[]>;
  /** rId → اسمُ الجزء (لحلّ مراجع المقطع) */
  relTargets: Map<string, string>;
  /** علاقاتُ كلّ جزء: اسمُ الجزء → (rId → هدف). الصورةُ في ترويسةٍ تُحلّ من جزئها. */
  partRels: Map<string, Map<string, string>>;
  /** w:evenAndOddHeaders — ترويسة/تذييل مختلفٌ للصفحات الزوجيّة */
  evenAndOddHeaders: boolean;
  /** ملفاتُ الوسائط: اسمُ الملف ("image1.png") → بايتات الخام (لرسم الصور) */
  mediaFiles: Map<string, Uint8Array>;
  /** الخطوط المضمّنة من word/fonts مع وجه FontFace المطابق لعقدة embed. */
  embeddedFonts: Map<string, EmbeddedFontFace>;
}

export interface EmbeddedFontFace {
  /** Source-proven numeric face; absent codepoints must fall through to the original face. */
  unicodeRange?: string;
  /** Original SFNT metric tables for a source-bound lossless WOFF2 face. */
  nativeMetrics?: string;
  data: Uint8Array;
  /** الاسم المعلن في fontTable؛ أدق من name table في خطوط subset. */
  family: string | null;
  style: "normal" | "italic";
  weight: "normal" | "700";
}

