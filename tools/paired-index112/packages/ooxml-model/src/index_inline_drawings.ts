
import type { EffectiveRun, PageFieldKind, MathNode, BodyParagraph, TableCellCtx, BorderSide, Borders4, TabStop, TocRow, FloatAnchor, SectionGeometry, NotePreferences, DocumentModelV0, EmbeddedFontFace, XNode, NumLevelProps, NumberingTable, StyleProps, StyleTable, TableStyleRegion, TableStyleProps, SpacingProps, RunLook } from './index.js'

export function createInlineDrawingParser(context: {
  readonly drawingRoots: (t: XNode) => XNode[][]
  readonly t: XNode
  readonly collectDeep: (nodes: XNode[], name: string) => { node: XNode[]; attrs: Record<string, string>; }[]
  inlineImageHTwips: number
  readonly partRelsRef: Map<string, Map<string, string>>
  readonly partNameRef: string | null
  readonly chartsRef: Map<string, string>
  readonly anchors: FloatAnchor[]
  readonly parseChart: (xml: string, theme: Map<string, string>) => NonNullable<FloatAnchor["chart"]>
  readonly theme: Map<string, string>
  readonly parseTextBox: (shape: XNode[], styles: StyleTable, numbering: NumberingTable, theme?: Map<string, string>) => BodyParagraph[] | undefined
  readonly styles: StyleTable
  readonly numbering: NumberingTable
  readonly imageEffectsOf: (node: XNode[], theme: Map<string, string>) => FloatAnchor["imageEffects"] | undefined
  readonly diagramsRef: Map<string, string>
  readonly parseDiagramDrawing: (xml: string, theme: Map<string, string>, scale: number) => NonNullable<FloatAnchor["diagram"]>
}) {
  return () => {
for (const root of context.drawingRoots(context.t)) {
          for (const { node: inl } of context.collectDeep(root, "wp:inline")) {
            const ext = context.collectDeep(inl, "wp:extent")[0]?.attrs;
            const cy = ext?.["@cy"];
            if (cy != null) context.inlineImageHTwips = Math.max(context.inlineImageHTwips, Math.round(Number(cy) / 635));
            // رسمُ SmartArt **سطريّ** (masjid يضع رسومه هكذا لا مرساةً): نُنشئ له
            // مرساةً صوريّةً في تدفّق الفقرة ليُرصَف كبقيّة الرسوم.
            const dm = context.collectDeep(inl, "dgm:relIds")[0]?.attrs?.["@r:dm"];
            const chartRel = context.collectDeep(inl, "c:chart")[0]?.attrs?.["@r:id"];
            if (chartRel) {
              const rels = context.partRelsRef.get(context.partNameRef ?? "document.xml")
                ?? context.partRelsRef.get("document.xml");
              const target = rels?.get(chartRel);
              const chartXml = target ? context.chartsRef.get(target) : undefined;
              context.anchors.push({
                extentW: ext?.["@cx"] ? Math.round(Number(ext["@cx"]) / 635) : 1500,
                extentH: cy != null ? Math.round(Number(cy) / 635) : 1500,
                posHRel: "column", posHOffset: 0, posVRel: "paragraph", posVOffset: 0,
                posHAlign: null, posVAlign: null, behindDoc: false, zOrder: 0,
                distL: 0, distR: 0, distT: 0, distB: 0, wrap: "TopAndBottom",
                rId: null, inlineFlow: true,
                chart: chartXml ? context.parseChart(chartXml, context.theme) : {
                  kind: "unsupported", unsupportedType: "missing-part", direction: "column",
                  grouping: "", title: null, legend: { visible: false, position: "r" },
                  showValues: false, categoryAxis: false, valueAxis: false,
                  categories: [], series: [],
                },
              });
              continue;
            }
            if (!dm) {
              // شكل WordprocessingShape سطري (لا a:blip): كان يحجز ارتفاعه عبر
              // wp:extent ثم يختفي لأن مسار الصور يشترط rId. نحفظ هندسته ونصه
              // كمرساة تدفق، كما نفعل للشكل العائم، بلا الرجوع إلى VML fallback.
              const inlineWsp = context.collectDeep(inl, "wps:wsp")[0];
              if (inlineWsp) {
                const spPr = context.collectDeep(inlineWsp.node, "wps:spPr")[0]?.node ?? [];
                const geom = context.collectDeep(spPr, "a:prstGeom")[0];
                const solid = context.collectDeep(spPr, "a:solidFill")[0]?.node;
                const ln = context.collectDeep(spPr, "a:ln")[0];
                const colorOf = (host: XNode[] | undefined): string | null => {
                  if (!host) return null;
                  const rgb = context.collectDeep(host, "a:srgbClr")[0]?.attrs?.["@val"];
                  if (rgb) return rgb.toUpperCase();
                  const scheme = context.collectDeep(host, "a:schemeClr")[0]?.attrs?.["@val"];
                  const aliases: Record<string, string> = { bg1: "lt1", tx1: "dk1",
                    bg2: "lt2", tx2: "dk2" };
                  return scheme ? (context.theme.get(scheme) ?? context.theme.get(aliases[scheme] ?? "") ?? null) : null;
                };
                const style = context.collectDeep(inlineWsp.node, "wps:style")[0]?.node;
                const styleLine = style ? context.collectDeep(style, "a:lnRef")[0]?.node : undefined;
                const noFill = spPr.some(child => "a:noFill" in child);
                const lnNoFill = ln ? ln.node.some(child => "a:noFill" in child) : false;
                const strokeW = ln?.attrs?.["@w"]
                  ? Math.max(10, Math.round(Number(ln.attrs["@w"]) / 635)) : (styleLine ? 15 : 0);
                const tb = context.parseTextBox(inlineWsp.node, context.styles, context.numbering, context.theme);
                const bp = context.collectDeep(inlineWsp.node, "wps:bodyPr")[0]?.attrs ?? {};
                const ins = (k: string, dflt: number) =>
                  bp[k] != null ? Math.round(Number(bp[k]) / 635) : dflt;
                context.anchors.push({
                  extentW: ext?.["@cx"] ? Math.round(Number(ext["@cx"]) / 635) : 1500,
                  extentH: cy != null ? Math.round(Number(cy) / 635) : 1500,
                  posHRel: "column", posHOffset: 0, posVRel: "paragraph", posVOffset: 0,
                  posHAlign: null, posVAlign: null, behindDoc: false, zOrder: 0,
                  distL: 0, distR: 0, distT: 0, distB: 0, wrap: "", rId: null,
                  inlineFlow: true,
                  shape: { prst: geom?.attrs?.["@prst"] ?? "rect",
                    fill: noFill ? null : colorOf(solid),
                    stroke: lnNoFill ? null : (colorOf(ln?.node) ?? colorOf(styleLine)
                      ?? (strokeW ? "000000" : null)), strokeW, adj: null },
                  ...(tb ? { textBox: tb, boxAnchor: bp["@anchor"] ?? "t",
                    boxIns: { t: ins("@tIns", 72), b: ins("@bIns", 72),
                      l: ins("@lIns", 144), r: ins("@rIns", 144) } } : {}),
                });
                continue;
              }
              // **صورةٌ سطريّةٌ عاديّة**: كنّا نحجز ارتفاعَها ولا نرسمها البتّة.
              // تُرصَف في تدفّق الفقرة بمقاسها (‏ImageToWidget.dart:421-425).
              const bl = context.collectDeep(inl, "a:blip")[0]?.attrs;
              const svg = context.collectDeep(inl, "asvg:svgBlip")[0]?.attrs;
              const docPr = context.collectDeep(inl, "wp:docPr")[0]?.attrs;
              const pictureGeom = context.collectDeep(inl, "pic:spPr")[0]
                ? context.collectDeep(context.collectDeep(inl, "pic:spPr")[0]!.node, "a:prstGeom")[0]
                : undefined;
              const rid = svg?.["@r:embed"] ?? svg?.["@r:link"]
                ?? bl?.["@r:embed"] ?? bl?.["@r:link"];
              if (rid) {
                const isr = context.collectDeep(inl, "a:srcRect")[0]?.attrs;
                const ixf = context.collectDeep(inl, "a:xfrm")[0]?.attrs;
                const iEffects = context.imageEffectsOf(inl, context.theme);
                const tru = (v: string | undefined) => v === "1" || v === "true";
                context.anchors.push({
                  extentW: ext?.["@cx"] ? Math.round(Number(ext["@cx"]) / 635) : 1500,
                  extentH: cy != null ? Math.round(Number(cy) / 635) : 1500,
                  posHRel: "column", posHOffset: 0, posVRel: "paragraph", posVOffset: 0,
                  posHAlign: null, posVAlign: null, behindDoc: false, zOrder: 0,
                  distL: 0, distR: 0, distT: 0, distB: 0,
                  wrap: "", rId: rid, inlineFlow: true,
                  ...(iEffects ? { imageEffects: iEffects } : {}),
                  ...(context.collectDeep(inl, "a:stretch").length ? { stretch: true } : {}),
                  ...(ixf?.["@rot"] ? { rotDeg: Number(ixf["@rot"]) / 60000 } : {}),
                  ...(tru(ixf?.["@flipH"]) ? { flipH: true } : {}),
                  ...(tru(ixf?.["@flipV"]) ? { flipV: true } : {}),
                  ...(isr && (isr["@l"] || isr["@t"] || isr["@r"] || isr["@b"])
                    ? { srcRect: { l: Number(isr["@l"] ?? 0) / 100000,
                        t: Number(isr["@t"] ?? 0) / 100000, r: Number(isr["@r"] ?? 0) / 100000,
                        b: Number(isr["@b"] ?? 0) / 100000 } } : {}),
                  ...(docPr?.["@descr"] ? { alt: docPr["@descr"] } : {}),
                  ...(docPr?.["@title"] || docPr?.["@name"]
                    ? { title: docPr["@title"] ?? docPr["@name"] } : {}),
                  ...(pictureGeom ? { shape: { prst: pictureGeom.attrs["@prst"] ?? "rect",
                    fill: null, stroke: null, strokeW: 0, adj: null } } : {}),
                });
              }
              continue;
            }
            const rels = context.partRelsRef.get(context.partNameRef ?? "document.xml")
              ?? context.partRelsRef.get("document.xml");
            const target = rels?.get(dm);
            if (!target) continue;
            const drawXml = context.diagramsRef.get(target.replace(/data(\d+)\.xml$/, "drawing$1.xml"));
            if (!drawXml) continue;
            const shapes = context.parseDiagramDrawing(drawXml, context.theme, 1);
            if (!shapes.length) continue;
            context.anchors.push({
              extentW: ext?.["@cx"] ? Math.round(Number(ext["@cx"]) / 635) : 0,
              extentH: cy != null ? Math.round(Number(cy) / 635) : 0,
              posHRel: "column", posHOffset: 0, posVRel: "paragraph", posVOffset: 0,
              posHAlign: null, posVAlign: null, behindDoc: false, zOrder: 0,
              distL: 0, distR: 0, distT: 0, distB: 0,
              wrap: "TopAndBottom", rId: null, diagram: shapes, inlineFlow: true,
            });
          }
        }
}
}
