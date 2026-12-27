import { type SpacingProps } from './index_paragraph_properties.js'
import { type TableStyleProps, type TableStyleRegion, type StyleTable } from './index_style_types.js'
import { NO_SPACING } from './index_styles.js'
import { type RunLook } from './index_run_look.js'

/** Attribute-wise style cascade; a zero spacing value is explicit, not absent. */
export function overlaySpacing(base: SpacingProps, higher: SpacingProps): SpacingProps {
  return { ...base, present: base.present || higher.present,
    line: higher.line ?? base.line, lineRule: higher.line != null ? higher.lineRule : base.lineRule,
    lineSource: higher.line != null ? (higher.lineSource ?? "style") : base.lineSource ?? null,
    before: higher.before ?? base.before, after: higher.after ?? base.after,
    beforeAuto: higher.beforeAuto ?? base.beforeAuto ?? null, afterAuto: higher.afterAuto ?? base.afterAuto ?? null };
}

export function tableLookFlag(attrs: Record<string, string> | null, name: string, dflt: boolean): boolean {
  const value = attrs?.[`@w:${name}`];
  if (value != null) return !["0", "false", "off"].includes(value);
  const mask: Record<string, number> = {
    firstRow: 0x20, lastRow: 0x40, firstColumn: 0x80,
    lastColumn: 0x100, noHBand: 0x200, noVBand: 0x400,
  };
  const raw = attrs?.["@w:val"];
  if (raw && mask[name] != null) return (parseInt(raw, 16) & mask[name]!) !== 0;
  return dflt;
}

/** يحل منطقة نمط الجدول للخلية بترتيب Word المرئي؛ المباشر يُطبّق بعده. */
export function tableStyleRegionForCell(
  style: TableStyleProps | undefined, look: Record<string, string> | null,
  row: number, rowCount: number, col: number, colCount: number,
  rowBandSize = style?.rowBandSize ?? 1, colBandSize = style?.colBandSize ?? 1,
): TableStyleRegion {
  const merged: TableStyleRegion = style ? {
    shdFill: style.whole.shdFill, borders: style.whole.borders,
    sz: style.whole.sz, family: style.whole.family, jc: style.whole.jc,
    ...(style.whole.csFamily!=null?{csFamily:style.whole.csFamily}:{}),
    ...(style.whole.csSz!=null?{csSz:style.whole.csSz}:{}),
    bidi: style.whole.bidi, look: { ...style.whole.look }, spacing: { ...style.whole.spacing },
  } : { shdFill: null, borders: null, sz: null, family: null, jc: null, bidi: null, look: {}, spacing: { ...NO_SPACING } };
  if (!style) return merged;
  const apply = (name: string) => {
    const region = style.regions.get(name); if (!region) return;
    if (region.shdFill != null) merged.shdFill = region.shdFill;
    if (region.borders != null) merged.borders = region.borders;
    if (region.sz != null) merged.sz = region.sz;
    if (region.family != null) merged.family = region.family;
    if(region.csFamily!=null)merged.csFamily=region.csFamily;
    if(region.csSz!=null)merged.csSz=region.csSz;
    if (region.jc != null) merged.jc = region.jc;
    if (region.bidi != null) merged.bidi = region.bidi;
    merged.spacing = overlaySpacing(merged.spacing, region.spacing);
    Object.assign(merged.look, region.look);
  };
  const hasFirstRow = tableLookFlag(look, "firstRow", true);
  const hasFirstCol = tableLookFlag(look, "firstColumn", true);
  const bandRow = Math.max(0, row - (hasFirstRow ? 1 : 0));
  const bandCol = Math.max(0, col - (hasFirstCol ? 1 : 0));
  if (!tableLookFlag(look, "noHBand", false))
    apply(Math.floor(bandRow / Math.max(1, rowBandSize)) % 2 === 0 ? "band1Horz" : "band2Horz");
  if (!tableLookFlag(look, "noVBand", true))
    apply(Math.floor(bandCol / Math.max(1, colBandSize)) % 2 === 0 ? "band1Vert" : "band2Vert");
  if (hasFirstRow && row === 0) apply("firstRow");
  if (tableLookFlag(look, "lastRow", false) && row === rowCount - 1) apply("lastRow");
  if (hasFirstCol && col === 0) apply("firstCol");
  if (tableLookFlag(look, "lastColumn", false) && col === colCount - 1) apply("lastCol");
  if (row === 0 && col === 0) apply("nwCell");
  if (row === 0 && col === colCount - 1) apply("neCell");
  if (row === rowCount - 1 && col === 0) apply("swCell");
  if (row === rowCount - 1 && col === colCount - 1) apply("seCell");
  return merged;
}

export function resolveViaStyle(table: StyleTable, styleId: string | null, includeDefaults = true, includeFontDefaults = true) {
  let sz: number | null = null, family: string | null = null, jc: string | null = null;
  let latinFamily: string | undefined;
  let numId:string|null|undefined=null,ilvl:string|null|undefined=null;
  let csFamily:string|undefined,csSz:number|undefined;
  let bidi: boolean | null = null, suppressAutoHyphens: boolean | null = null, outlineLevel: number | null = null;
  let keepNext: boolean | null = null, keepLines: boolean | null = null;
  let contextualSpacing: boolean | null = null;
  let widowControl: boolean | null = null;
  let snapToGrid: boolean | null = null;
  const look: RunLook = {};
  let indLeft: number | null = null, indRight: number | null = null, indFirstLine: number | null = null;
  // وراثة w:spacing سمّية عبر السلسلة (درسا masjid/muqtarah الرأسيان:
  // ‏after المباشر يتعايش مع line من النمط/docDefaults؛ وطبقة النمط
  // الافتراضي هي التي تحسم لا العنصرية)
  const sp: SpacingProps = { ...NO_SPACING, lineSource: null };
  let id = styleId, guard = 0;
  while (id && guard++ < 12) {
    const s = table.byId.get(id);
    if (!s) break;
    sz ??= s.sz; family ??= s.family; jc ??= s.jc; bidi ??= s.bidi;
    latinFamily ??= s.latinFamily;
    numId ??= s.numId ?? null; ilvl ??= s.ilvl ?? null;
    csFamily??=s.csFamily;csSz??=s.csSz;
    suppressAutoHyphens ??= s.suppressAutoHyphens;
    outlineLevel ??= s.outlineLevel;
    keepNext ??= s.keepNext; keepLines ??= s.keepLines;
    contextualSpacing ??= s.contextualSpacing;
    widowControl ??= s.widowControl;
    snapToGrid ??= s.snapToGrid;
    for (const k of Object.keys(s.look) as (keyof RunLook)[])
      if (look[k] === undefined) (look as Record<string, unknown>)[k] = s.look[k];
    indLeft ??= s.indLeft; indRight ??= s.indRight; indFirstLine ??= s.indFirstLine;
    if (s.spacing.present) {
      sp.present = true;
      if (sp.line == null && s.spacing.line != null) {
        sp.line = s.spacing.line; sp.lineRule = s.spacing.lineRule; sp.lineSource = "style";
      }
      sp.before ??= s.spacing.before; sp.after ??= s.spacing.after;
      sp.beforeAuto ??= s.spacing.beforeAuto ?? null;
      sp.afterAuto ??= s.spacing.afterAuto ?? null;
    }
    id = s.basedOn;
  }
  const dsp = table.defaults.spacing;
  if (includeDefaults && dsp.present) {
    sp.present = true;
    if (sp.line == null && dsp.line != null) {
      sp.line = dsp.line; sp.lineRule = dsp.lineRule; sp.lineSource = "docDefaults";
    }
    sp.before ??= dsp.before; sp.after ??= dsp.after;
    sp.beforeAuto ??= dsp.beforeAuto ?? null;
    sp.afterAuto ??= dsp.afterAuto ?? null;
  }
  return {
    sz: sz ?? (includeFontDefaults ? table.defaults.sz : null),
    family: family ?? (includeFontDefaults ? table.defaults.family : null),
    latinFamily: latinFamily ?? (includeFontDefaults ? table.defaults.latinFamily : undefined),
    csFamily:csFamily??(includeFontDefaults?(table.defaults as {csFamily?:string}).csFamily:undefined),
    csSz:csSz??(includeFontDefaults?(table.defaults as {csSz?:number}).csSz:undefined),
    jc: jc ?? table.defaults.jc,
    bidi: bidi ?? table.defaults.bidi,
    suppressAutoHyphens: suppressAutoHyphens ?? table.defaults.suppressAutoHyphens,
    outlineLevel: outlineLevel ?? table.defaults.outlineLevel,
    keepNext: keepNext ?? table.defaults.keepNext, keepLines: keepLines ?? table.defaults.keepLines,
    contextualSpacing: contextualSpacing ?? table.defaults.contextualSpacing,
    widowControl: widowControl ?? table.defaults.widowControl,
    snapToGrid: snapToGrid ?? table.defaults.snapToGrid,
    indLeft: indLeft ?? 0, indRight: indRight ?? 0, indFirstLine: indFirstLine ?? 0,
    spacing: sp, look, numId, ilvl,
  };
}
