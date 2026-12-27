import { type BodyParagraph } from './index_paragraph_types.js'

/** عائم wp:anchor — الأبعاد بالـ twips (‏EMU ÷ 635) */
export interface FloatAnchor {
  extentW: number; extentH: number;
  /** Source quarter-turn VML group geometry; applied only by verified native Word. */
  nativeGroupGeometry?: { extentW:number; extentH:number; posHOffset:number; posVOffset:number };
  /** إزاحة صفحة المرساة عن صفحة نص الفقرة المالكة. تظهر عندما يخزن Word
   * غلافًا عائمًا ثم lastRenderedPageBreak داخل الفقرة نفسها. */
  pageOffset?: number;
  posHRel: string; posHOffset: number;
  posVRel: string; posVOffset: number;
  /** ‏wp:align بدل wp:posOffset — محاذاةٌ نسبيّةٌ إلى المرجع (‏left/center/right،
   *  و‏top/center/bottom رأسيًّا). قراءةُ الإزاحة وحدَها تضع الشكلَ عند الصفر خطأً. */
  posHAlign: string | null;
  posVAlign: string | null;
  /** ‏wp:anchor@behindDoc — طبقةٌ خلف النصّ لا أمامه */
  behindDoc: boolean;
  /** ‏wp:anchor@relativeHeight — ترتيبُ التراكب (الأصغر أسفل) */
  zOrder: number;
  distL: number; distR: number; distT: number; distB: number;
  /** ‏Square / Tight / Through / TopAndBottom / None */
  wrap: string;
  /** ‏wp:wrapSquare@wrapText: جهة التفاف النص حول المستطيل. */
  wrapSide?: "left" | "right" | "bothSides" | "largest";
  /** معرّف علاقة الصورة (a:blip r:embed) — لاستخراج البايت من word/media للعرض */
  rId: string | null;
  /** الجزءُ المالك ("header1.xml"…) — rId يُحلّ من علاقاته. null = المستند. */
  part?: string;
  /** ‏wp:docPr@descr/@title — النص البديل واسم الرسم. */
  alt?: string;
  title?: string;
  /** محتوى مربّع نصٍّ (wps:txbx/v:textbox ← w:txbxContent) — فقراتٌ تُرصَف داخل الصندوق */
  textBox?: BodyParagraph[];
  /** صورةُ حشو الشكل (a:blipFill) منفصلةٌ عن صورة العنصر؛ يجب أن تبقى خلف
   *  نص مربع الرأس لا أن تستبدله. */
  shapeFill?: { rId: string; mode: "stretch" | "tile";
    srcRect?: { l: number; t: number; r: number; b: number } };
  /** الرسمُ سطريٌّ في تدفّق الفقرة (‏wp:inline) لا مرساةً عائمة */
  inlineFlow?: boolean;
  /** الشكلُ من مسار VML (‏w:pict) لا من DrawingML — هندستُه من سمة style */
  vml?: boolean;
  /** VML roundrect corner radius resolved from arcsize and source extent. */
  radiusTwips?: number;
  /** ‏a:stretch (‏+a:fillRect): الصورةُ **تُمَدّ** لتملأ الامتداد. وغيابُها يعني
   *  أنّها **تُحتوى** بنسبتها الأصليّة — كنّا نمدّ دائمًا فنشوّه. */
  stretch?: boolean;
  /** أشكالُ رسم SmartArt (‏dsp:sp في diagrams/drawingN.xml): لكلٍّ موضعُه وحجمُه
   *  وهندستُه ونصُّه — بالـtwips نسبيّةً إلى ركن الرسم. */
  diagram?: { x: number; y: number; w: number; h: number;
    prst: string; fill: string | null; text: string; em: number }[];
  /** رسم بياني OOXML من cache المضمّن؛ الأنواع غير المدعومة تبقى حالة صريحة. */
  chart?: { kind: "bar" | "unsupported"; unsupportedType?: string;
    direction: "column" | "bar"; grouping: string; title: string | null;
    legend: { visible: boolean; position: string }; showValues: boolean;
    categoryAxis: boolean; valueAxis: boolean; categories: string[];
    series: { name: string; values: number[]; color: string }[] };
  /** شكلٌ متّجه (‏a:prstGeom أو VML): هندستُه ولونُ حشوه وحدّه. الرسمُ يحوّله
   *  إلى SVG. ‏prst أسماءُ OOXML الثابتة (rect/roundRect/ellipse/diamond/…). */
  shape?: { prst: string; fill: string | null; stroke: string | null;
    strokeW: number; adj: number | null;
    /** تدرّج DrawingML محلول من a:gradFill أو wps:style/a:fillRef. */
    gradient?: { angle: number; stops: { pos: number; color: string }[] };
    /** ‏v:stroke@dashstyle محلولًا إلى أطوالٍ بالـtwips (مضاعفاتُ سُمك الخطّ) */
    dash?: number[];
    /** ‏v:stroke@endcap — الافتراضيّ **flat** (butt) لا round */
    endcap?: string;
    /** ‏v:stroke@linestyle — thinThin/thinThick/... خطوطٌ مركبة لا خط مصمت واحد. */
    lineStyle?: string };
  /** مجموعةُ أشكال (‏a:grpSp/wpg:wgp): أبناءٌ لكلٍّ موضعُه وحجمُه **بعد** تحويل
   *  فضاء إحداثيّات المجموعة (‏chOff/chExt ⟵ off/ext) — بالـtwips، نسبيّةً
   *  إلى ركن المجموعة. */
  groupChildren?: { x: number; y: number; w: number; h: number; rId: string | null;
    /** دورانُ الابن وانعكاسُه وقصُّه — كنّا نُسقِطها فتُرسَم أبناءُ المجموعة
     *  معتدلةً بلا قصّ (‏ImageParser.dart:54-159) */
    rotDeg?: number; flipH?: boolean; flipV?: boolean;
    srcRect?: { l: number; t: number; r: number; b: number };
    /** أبناء المجموعة قد يكونون أشكالًا/مربعات نص بلا صورة؛ إسقاطهم يحذف
     * أجزاءً كاملة من الرسم المركب. */
    shape?: { prst: string; fill: string | null; stroke: string | null; strokeW: number; adj: number | null;
      lineStyle?: string };
    text?: string }[];
  /** ‏a:srcRect — قصُّ الصورة من أطرافها، كسورًا من ١ (‏OOXML يخزّنها بأجزاء
   *  المئة الألفيّة: ٢١٥٩٦ = ٢١٫٥٩٦٪). الرسمُ يعرض الجزءَ الباقي مُمَدَّدًا. */
  srcRect?: { l: number; t: number; r: number; b: number };
  /** مؤثراتُ a:blip التي يمكن تمثيلُها بلا إتلاف الصورة في CSS. */
  imageEffects?: {
    opacity?: number;
    grayscale?: boolean;
    brightness?: number;
    contrast?: number;
    shadow?: { x: number; y: number; blur: number; color: string; opacity: number };
    glow?: { radius: number; color: string; opacity: number };
    softEdge?: number;
    border?: { width: number; color: string; dash?: string };
    duotone?: { low: string; high: string };
    reflection?: { distance: number; startOpacity: number; endOpacity: number };
  };
  /** ‏wp14:sizeRelH/V — نسبة الحجم من الصفحة/الهامش/العمود (1 = 100%). */
  relWidth?: { from: string; pct: number };
  relHeight?: { from: string; pct: number };
  /** سلوك المرساة في Word عند التراكب وداخل خلايا الجدول. */
  allowOverlap?: boolean;
  layoutInCell?: boolean;
  /** نقاط wp:wrapPolygon بوحداتها الأصلية؛ تتحول إلى shape-outside بالنسبة المئوية. */
  wrapPolygon?: { x: number; y: number }[];
  /** ‏a:xfrm@rot — دورانٌ بالدرجات (‏OOXML يخزّنه بأجزاء الستّين ألفًا من الدرجة) */
  rotDeg?: number;
  /** ‏a:xfrm@flipH/@flipV — انعكاسٌ أفقيّ/رأسيّ */
  flipH?: boolean;
  flipV?: boolean;
  /** ‏wps:bodyPr@anchor — رسوُّ النصّ في الصندوق عموديًّا: t (أعلى) / ctr (وسط) / b (أسفل) */
  boxAnchor?: string;
  /** Native VML horizontal text remains upright independently of the rotated frame. */
  nativeTextUpright?: boolean;
  /** ‏a:noAutofit داخل wps:bodyPr — لا يصغّر Word النص كي يلائم الامتداد،
   *  بل يسمح له بالفيض رأسيًّا. نحفظه صراحةً كي لا يقصّه الراسم. */
  boxNoAutofit?: boolean;
  /** حشواتُ الصندوق بالـtwips (‏tIns/bIns/lIns/rIns؛ الافتراضيّ ٧٢ و١٤٤) */
  boxIns?: { t: number; b: number; l: number; r: number };
}
