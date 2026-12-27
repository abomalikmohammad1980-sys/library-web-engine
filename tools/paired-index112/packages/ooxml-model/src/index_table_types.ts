import { type RunLook } from './index_run_look.js'
import { type SpacingProps } from './index_paragraph_properties.js'
import { type XNode } from './index_xml.js'
import { findAttr } from './index_drawing_xml.js'

/** سياقُ خليّة جدولٍ لفقرةٍ (من tblGrid + gridSpan) — بالـtwips من يسار الجدول */
export interface TableCellCtx {
  tableId: number;
  /** ملكية الجدول المتداخل؛ غائبة لجدول المتن الأعلى. */
  parentTableId?: number;
  parentRow?: number;
  parentCol?: number;
  /** ترتيب الجدول الابن ككتلة مباشرة داخل الخلية الأم. */
  parentBlockIndex?: number;
  /** 0 للجدول الأعلى، ويزداد مع كل w:tbl داخل w:tc. */
  nestingDepth?: number;
  /** ترتيب w:p ككتلة مباشرة داخل خليتها؛ مستقل عن index العام للفقرة. */
  cellBlockIndex?: number;
  row: number;
  col: number;
  colXTwips: number; // إزاحة يسار العمود عن يسار الجدول
  colWTwips: number; // عرض الخليّة (مجموع أعمدة span)
  /** ‏w:gridSpan الصريح؛ لا يمكن استنتاجه من جزء صفحة قد تغيب عنه بقية الحدود. */
  gridSpan: number;
  firstInCell: boolean; // أوّل فقرةٍ في الخليّة (تبدأ عند أعلى الصفّ)
  firstInRow: boolean;
  lastInRow: boolean;
  /** تظليل الخليّة (w:shd@w:fill) — «auto»/FFFFFF يُعامَل شفّافًا (حصاد الشاملة الذهبية) */
  shdFill: string | null;
  /** نمط الجدول (w:tblStyle) — تُحلّ منه الحدود إن غابت المباشرة */
  tblStyleId: string | null;
  /** تنسيق النص/الفقرة الشرطي المحلول للخلية من tblStylePr. */
  conditionalStyle?: {
    sz: number | null; family: string | null; jc: string | null; bidi: boolean | null;
    look: RunLook;
    spacing?: SpacingProps;
  };
  /** مجموع أعمدة tblGrid (twips) — أساسُ معامل القياس إلى عرض العمود المتاح */
  totalGridTwips: number;
  /** عرض الجدول w:tblW: القيمة والنوع (pct مقياسه 5000=100٪، أو dxa، أو auto) */
  tblWVal: number;
  tblWType: string;
  /** ‏w:tblLayout — fixed يحافظ على شبكة الأعمدة، وautofit يتيح لـWord توسيعها
   *  بحسب المحتوى. غياب الوسم يعني autofit حسب ECMA-376. */
  tblLayout: "fixed" | "autofit";
  /** ‏w:cantSplit على الصفّ: يمنع انشقاقه عبر الصفحات. **الافتراضيّ في OOXML/Word أنّ
   *  الصفوف تنشقّ**، فلا يُنقَل الصفّ إلّا إن كان هذا العلَم مضبوطًا. */
  cantSplit: boolean;
  /** ‏w:tblHeader على الصف: يكرر صف/صفوف الرأس عند امتداد الجدول لصفحة تالية. */
  repeatHeader: boolean;
  /** ‏w:bidiVisual — أوّلُ خليّةٍ تُرسَم يمينًا (الافتراضيّ عند غياب tblPr كلّيًّا) */
  bidiVisual: boolean;
  /** ‏w:tblInd — إزاحةُ الجدول بالـtwips (٠ إن كان النوعُ pct/auto/nil) */
  tblIndTwips: number;
  /** ‏w:tblPr/w:jc — محاذاةُ الجدول (start/end نسبيّةٌ للاتّجاه، left/right مطلقة) */
  tblJc: string | null;
  /** ‏w:vMerge — "restart" تبدأ دمجًا عموديًّا، و"continue" استمرارُه (لا تُرسَم حدودُه
   *  الداخليّة ولا يُكرَّر نصُّه)، وnull لا دمج. */
  vMerge: "restart" | "continue" | null;
  /** ‏w:vAlign — محاذاةُ محتوى الخليّة رأسيًّا: top (افتراضيّ) / center / bottom */
  vAlign: string | null;
  /** هوامشُ الخليّة بالـtwips (‏w:tcMar، وإلّا هوامشُ الجدول w:tblCellMar، وإلّا
   *  افتراضيُّ Word: يمين/يسار ١٠٨ وأعلى/أسفل ٠). */
  marTop: number; marBottom: number; marLeft: number; marRight: number;
  /** ‏w:trHeight — ارتفاعُ الصفّ وقاعدتُه (atLeast/exact) بالـtwips */
  rowHeight: number | null;
  rowHeightRule: string | null;
  /** ‏w:textDirection — اتّجاهُ نصّ الخليّة (‏tbRl/btLr للأعمدة الرأسيّة) */
  textDirection: string | null;
  /** حدودُ الخليّة (‏w:tcPr/w:tcBorders، مع fallback لحدود الجدول w:tblPr/w:tblBorders
   *  حين لا تُصرَّح حدودٌ للخليّة). ‏null = بلا حدودٍ على الإطلاق. */
  tcBorders: { top: BorderSide | null; bottom: BorderSide | null;
    left: BorderSide | null; right: BorderSide | null } | null;
}

/** حدٌّ واحد: سُمكُه بالـtwips (‏w:sz أثمانُ نقطة) وفراغُه ولونُه */
export interface BorderSide { wTwips: number; spaceTwips: number; color: string | null; val: string }

/** حدودٌ أربعة (فقرة/خليّة/جدول) — ‏null لكلِّ اتّجاهٍ بلا حدّ */
export interface Borders4 {
  top: BorderSide | null; bottom: BorderSide | null;
  left: BorderSide | null; right: BorderSide | null;
  /** لا يستعملهما pBdr/tcBorders؛ في tblBorders يوزعان على حواف الخلايا الداخلية. */
  insideH?: BorderSide | null; insideV?: BorderSide | null;
}

/** يحوّل عقدةَ w:pBdr/w:tcBorders/w:tblBorders إلى حدودٍ أربعة. ‏w:sz أثمانُ
 *  نقاط (20tw = 1pt)؛ ‏w:space بالنقاط؛ اللون auto ⟵ null (يلزم لون النصّ). */
export function parseBorders(node: XNode[]): Borders4 {
  const side = (nm: string): BorderSide | null => {
    const a = findAttr(node, `w:${nm}`);
    if (!a) return null;
    const val = a["@w:val"] ?? "single";
    if (val === "none" || val === "nil") return null;
    return { wTwips: Math.round((Number(a["@w:sz"] ?? 4) / 8) * 20),
      spaceTwips: Number(a["@w:space"] ?? 0) * 20, // w:space بالنقاط
      color: (a["@w:color"] && a["@w:color"] !== "auto") ? a["@w:color"].toUpperCase() : null,
      val };
  };
  return { top: side("top"), bottom: side("bottom"), left: side("left"), right: side("right"),
    insideH: side("insideH"), insideV: side("insideV") };
}

/** توقّف جدولةٍ مخصّص (§17.3.1.37) */
export interface TabStop {
  /** left/start · center · right/end · bar · clear */
  val: string;
  posTwips: number;
  /** dot · hyphen · underscore · middleDot · heavy · none */
  leader: string | null;
}

/** صفُّ فهرس: نصُّ المدخل، رقمُ الصفحة، حرفُ القائد، وموضع التوقّف اليمينيّ (twips) */
export interface TocRow {
  entry: string;
  pageNum: string;
  leader: string;
  rightTabTwips: number;
}

