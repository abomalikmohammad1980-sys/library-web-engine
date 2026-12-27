import { type SpacingProps } from './index_paragraph_properties.js'
import { type RunLook } from './index_run_look.js'
import { type Borders4, type TabStop } from './index_table_types.js'

// ---------- الأنماط: styleId ← {sz, family, basedOn} + docDefaults
export interface StyleProps {
  /** Tab stops merge by position; clear cancels an inherited stop. */
  tabStops?: TabStop[];
  /** Attribute-wise inherited paragraph numbering; numId0 explicitly cancels. */
  numId?:string|null; ilvl?:string|null;
  csFamily?:string;csSz?:number;
  latinFamily?: string;
  sz: number | null; family: string | null; basedOn: string | null;
  indLeft: number | null; indRight: number | null; indFirstLine: number | null;
  /** ‏w:bidi من pPr النمط — خاصية فقرة موروثة. */
  bidi: boolean | null;
  suppressAutoHyphens: boolean | null;
  outlineLevel: number | null;
  keepNext: boolean | null;
  keepLines: boolean | null;
  contextualSpacing: boolean | null;
  widowControl: boolean | null;
  snapToGrid: boolean | null;
  /** ‏w:jc من pPr النمط — يورَّث (درس tadris para87: فقرة jc=null ظاهريًا
   *  وسطرها مسوَّغ ممتلئ لأن نمطها يحمل التسويغ) */
  jc: string | null;
  spacing: SpacingProps;
  /** مظهرُ النصّ من rPr النمط — يُدمَج على السلسلة (الأساسُ أوّلًا فيدوسه الفرع) */
  look: RunLook;
}

export interface StyleTable {
  defaults: { latinFamily?: string; sz: number | null; family: string | null; spacing: SpacingProps; jc: string | null; bidi: boolean | null; suppressAutoHyphens: boolean | null; outlineLevel: number | null; keepNext: boolean | null; keepLines: boolean | null; contextualSpacing: boolean | null; widowControl: boolean | null; snapToGrid: boolean | null };
  /** نمط الفقرة الافتراضي (w:default="1") — الفقرات بلا pStyle ترثه قبل
   *  docDefaults (درس masjid الرأسي: ‏Normal ‏line=240 يلغي docDefaults 276) */
  defaultParagraphStyleId: string | null;
  byId: Map<string, StyleProps>;
  /** الاسم الظاهر في w:name → styleId؛ تستخدمه حقول STYLEREF. */
  nameToId: Map<string, string>;
  /** أنماط الجداول: الخصائص العامة ومناطق tblStylePr الشرطية. */
  tableById: Map<string, TableStyleProps>;
}

export interface TableStyleRegion {
  csFamily?:string;csSz?:number;
  spacing: SpacingProps;
  shdFill: string | null;
  borders: Borders4 | null;
  sz: number | null;
  family: string | null;
  jc: string | null;
  bidi: boolean | null;
  look: RunLook;
}

export interface TableStyleProps {
  whole: TableStyleRegion;
  regions: Map<string, TableStyleRegion>;
  rowBandSize: number;
  colBandSize: number;
}
