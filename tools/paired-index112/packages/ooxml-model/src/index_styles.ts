import { type SpacingProps, spacingProps, pPrFlag, indProps, parseTabStops } from './index_paragraph_properties.js'
import { type StyleTable, type TableStyleRegion } from './index_style_types.js'
import { parseOoxml, first, type XNode } from './index_xml.js'
import { rPrProps, rPrLook } from './index_run_look.js'
import { findAttr } from './index_drawing_xml.js'
import { parseBorders } from './index_table_types.js'
import { resolveViaStyle } from './index_style_resolution.js'

export const NO_SPACING: SpacingProps = { present: false, line: null, lineRule: null, before: null, after: null,
  beforeAuto: null, afterAuto: null };

export function parseStyles(
  stylesXml: string | null, theme: Map<string, string> = new Map(),
): StyleTable {
  const table: StyleTable = {
    defaults: { sz: null, family: null, spacing: NO_SPACING, jc: null, bidi: null, suppressAutoHyphens: null, outlineLevel: null, keepNext: null, keepLines: null, contextualSpacing: null, widowControl: null, snapToGrid: null },
    defaultParagraphStyleId: null, byId: new Map(), nameToId: new Map(), tableById: new Map(),
  };
  if (!stylesXml) return table;
  const root = parseOoxml(stylesXml);
  const styles = first(root, "w:styles");
  if (!styles) return table;

  const docDefaults = first(styles, "w:docDefaults");
  if (docDefaults) {
    const rprDefault = first(docDefaults, "w:rPrDefault");
    const rpr = rprDefault ? first(rprDefault, "w:rPr") : null;
    const pprDefault = first(docDefaults, "w:pPrDefault");
    const dpPr = pprDefault ? first(pprDefault, "w:pPr") : null;
    table.defaults = {
      ...rPrProps(rpr, theme), spacing: spacingProps(dpPr),
      jc: findAttr(dpPr ?? [], "w:jc")?.["@w:val"] ?? null,
      bidi: pPrFlag(dpPr, "w:bidi"),
      suppressAutoHyphens: pPrFlag(dpPr, "w:suppressAutoHyphens"),
      outlineLevel: findAttr(dpPr ?? [], "w:outlineLvl")?.["@w:val"] != null
        ? Number(findAttr(dpPr ?? [], "w:outlineLvl")!["@w:val"]) : null,
      keepNext: pPrFlag(dpPr, "w:keepNext"), keepLines: pPrFlag(dpPr, "w:keepLines"),
      contextualSpacing: pPrFlag(dpPr, "w:contextualSpacing"),
      widowControl: pPrFlag(dpPr, "w:widowControl"),
      snapToGrid: pPrFlag(dpPr, "w:snapToGrid"),
    };
  }
  for (const styleNode of styles) {
    if (!("w:style" in styleNode)) continue;
    const a = (styleNode[":@"] as Record<string, string>) ?? {};
    const id = a["@w:styleId"];
    if (!id) continue;
    if (a["@w:type"] === "paragraph" && (a["@w:default"] === "1" || a["@w:default"] === "true"))
      table.defaultParagraphStyleId = id;
    const body = styleNode["w:style"] as XNode[];
    const displayName = findAttr(body, "w:name")?.["@w:val"];
    if (displayName) {
      table.nameToId.set(displayName, id);
      table.nameToId.set(displayName.toLowerCase(), id);
    }
    if (a["@w:type"] === "table") {
      const regionOf = (host: XNode[]): TableStyleRegion => {
        const tcPr = first(host, "w:tcPr");
        const tblPr = first(host, "w:tblPr");
        const shd = findAttr(tcPr ?? tblPr ?? host, "w:shd");
        const rawFill = shd?.["@w:fill"];
        const shdFill = rawFill && !["auto", "FFFFFF", "ffffff", "nil"].includes(rawFill)
          ? rawFill.toUpperCase() : null;
        const bordersNode = first(tcPr ?? [], "w:tcBorders")
          ?? first(tblPr ?? [], "w:tblBorders");
        const pPr = first(host, "w:pPr");
        const rPr = first(host, "w:rPr");
        const font = rPrProps(rPr, theme);
        return { shdFill, borders: bordersNode ? parseBorders(bordersNode) : null,
          ...font, jc: pPr ? (findAttr(pPr, "w:jc")?.["@w:val"] ?? null) : null,
          bidi: pPrFlag(pPr, "w:bidi"), look: rPrLook(rPr, theme), spacing: spacingProps(pPr) };
      };
      const regions = new Map<string, TableStyleRegion>();
      for (const child of body) {
        if (!("w:tblStylePr" in child)) continue;
        const type = ((child[":@"] as Record<string, string>) ?? {})["@w:type"];
        if (type) regions.set(type, regionOf(child["w:tblStylePr"] as XNode[]));
      }
      const styleTblPr = first(body, "w:tblPr");
      const bandSize = (name: string) => Math.max(1,
        Number(findAttr(styleTblPr ?? [], `w:${name}`)?.["@w:val"] ?? 1) || 1);
      table.tableById.set(id, { whole: regionOf(body), regions,
        rowBandSize: bandSize("tblStyleRowBandSize"),
        colBandSize: bandSize("tblStyleColBandSize") });
    }
    const rpr = first(body, "w:rPr");
    const basedOnAttrs = findAttr(body, "w:basedOn");
    const p = rPrProps(rpr, theme);
    const stylePPr = first(body, "w:pPr");
    const ind = indProps(stylePPr);
    const styleNumPr = first(stylePPr ?? [], "w:numPr");
    const jc = stylePPr ? (findAttr(stylePPr, "w:jc")?.["@w:val"] ?? null) : null;
    table.byId.set(id, {
      tabStops: parseTabStops(stylePPr, true),
      ...p, ...ind, numId:findAttr(styleNumPr ?? [], "w:numId")?.["@w:val"] ?? null, ilvl:findAttr(styleNumPr ?? [], "w:ilvl")?.["@w:val"] ?? null, jc, bidi: pPrFlag(stylePPr, "w:bidi"),
      suppressAutoHyphens: pPrFlag(stylePPr, "w:suppressAutoHyphens"), spacing: spacingProps(stylePPr),
      outlineLevel: findAttr(stylePPr ?? [], "w:outlineLvl")?.["@w:val"] != null
        ? Number(findAttr(stylePPr ?? [], "w:outlineLvl")!["@w:val"]) : null,
      keepNext: pPrFlag(stylePPr, "w:keepNext"), keepLines: pPrFlag(stylePPr, "w:keepLines"),
      contextualSpacing: pPrFlag(stylePPr, "w:contextualSpacing"),
      widowControl: pPrFlag(stylePPr, "w:widowControl"),
      snapToGrid: pPrFlag(stylePPr, "w:snapToGrid"),
      look: rPrLook(rpr, theme),
      basedOn: basedOnAttrs?.["@w:val"] ?? null,
    });
  }
  for (const [id, style] of table.tableById) style.whole.spacing = resolveViaStyle(table, id, false).spacing;
  return table;
}
