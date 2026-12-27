
import type { EffectiveRun, PageFieldKind, MathNode, BodyParagraph, TableCellCtx, BorderSide, Borders4, TabStop, TocRow, FloatAnchor, SectionGeometry, NotePreferences, DocumentModelV0, EmbeddedFontFace, XNode, NumLevelProps, NumberingTable, StyleProps, StyleTable, TableStyleRegion, TableStyleProps, SpacingProps, RunLook } from './index.js'

export function createAnchorDrawingParser(context: {
  readonly drawingRoots: (t: XNode) => XNode[][]
  readonly t: XNode
  readonly collectDeep: (nodes: XNode[], name: string) => { node: XNode[]; attrs: Record<string, string>; }[]
  readonly imageEffectsOf: (node: XNode[], theme: Map<string, string>) => FloatAnchor["imageEffects"] | undefined
  readonly theme: Map<string, string>
  readonly anchors: FloatAnchor[]
  readonly relativeSize: (from: string | undefined, rawPct: unknown) => { from: string; pct: number; } | undefined
  readonly partRelsRef: Map<string, Map<string, string>>
  readonly partNameRef: string | null
  readonly chartsRef: Map<string, string>
  readonly parseChart: (xml: string, theme: Map<string, string>) => NonNullable<FloatAnchor["chart"]>
  readonly diagramsRef: Map<string, string>
  readonly parseDiagramDrawing: (xml: string, theme: Map<string, string>, scale: number) => NonNullable<FloatAnchor["diagram"]>
  readonly drawingGradient: (node: XNode[] | undefined, theme: Map<string, string>) => { angle: number; stops: { pos: number; color: string; }[]; } | undefined
  readonly themeGradient: (theme: Map<string, string>, idx: string | undefined, placeholder: string | null) => { angle: number; stops: { pos: number; color: string; }[]; } | undefined
  readonly parseTextBox: (shape: XNode[], styles: StyleTable, numbering: NumberingTable, theme?: Map<string, string>) => BodyParagraph[] | undefined
  readonly styles: StyleTable
  readonly numbering: NumberingTable
}) {
  return () => {
for (const root of context.drawingRoots(context.t)) {
          const EMU = 635;
          for (const { node: anc, attrs: a } of context.collectDeep(root, "wp:anchor")) {
            // يُختار أوّلُ wp:extent يحمل cx **وَ**cy معًا؛ وعند الغياب ١٠٠px
            // (١٥٠٠tw) لا صفرًا — الصفرُ ينهار بالشكل. ‏ImageParser.dart:1220-1238
            const ext = context.collectDeep(anc, "wp:extent")
              .map((e) => e.attrs).find((at) => at?.["@cx"] != null && at?.["@cy"] != null);
            const posH = context.collectDeep(anc, "wp:positionH")[0];
            const posV = context.collectDeep(anc, "wp:positionV")[0];
            // ‏wp:align نصٌّ داخل positionH/V — بديلٌ عن posOffset لا مكمّلٌ له
            const alignOf = (w: { node: XNode[] } | undefined) => {
              if (!w) return null;
              const al = context.collectDeep(w.node, "wp:align")[0];
              const txt = al?.node.find((n) => "#text" in n)?.["#text"];
              return txt != null ? String(txt).trim() : null;
            };
            const off = (w: { node: XNode[] } | undefined) => {
              if (!w) return 0;
              const o = context.collectDeep(w.node, "wp:posOffset")[0];
              const txt = o?.node.find((n) => "#text" in n)?.["#text"];
              return txt != null ? Math.round(Number(txt) / EMU) : 0;
            };
            const wrap = ["wp:wrapSquare", "wp:wrapTight", "wp:wrapThrough",
              "wp:wrapTopAndBottom", "wp:wrapNone"]
              .find((n) => context.collectDeep(anc, n).length > 0) ?? "";
            const wrapNode = wrap ? context.collectDeep(anc, wrap)[0] : undefined;
            const wrapText = wrapNode?.attrs?.["@wrapText"];
            const docPr = context.collectDeep(anc, "wp:docPr")[0]?.attrs;
            const aEffects = context.imageEffectsOf(anc, context.theme);
            const ownsTextBox = context.collectDeep(anc, "wps:txbx").length > 0
              || context.collectDeep(anc, "v:textbox").length > 0;
            const textOf = (nodes: XNode[]) => nodes.find(n => "#text" in n)?.["#text"];
            const sizeH = context.collectDeep(anc, "wp14:sizeRelH")[0];
            const sizeV = context.collectDeep(anc, "wp14:sizeRelV")[0];
            const pctH = sizeH ? textOf(context.collectDeep(sizeH.node, "wp14:pctWidth")[0]?.node ?? []) : null;
            const pctV = sizeV ? textOf(context.collectDeep(sizeV.node, "wp14:pctHeight")[0]?.node ?? []) : null;
            const polygonHost = context.collectDeep(anc, "wp:wrapPolygon")[0];
            const polygon = polygonHost
              ? [context.collectDeep(polygonHost.node, "wp:start")[0], ...context.collectDeep(polygonHost.node, "wp:lineTo")]
                .filter(Boolean).map(point => ({ x: Number(point!.attrs["@x"] ?? 0), y: Number(point!.attrs["@y"] ?? 0) }))
              : [];
            context.anchors.push({
              extentW: ext ? Math.round(Number(ext["@cx"]) / EMU) : 1500,
              extentH: ext ? Math.round(Number(ext["@cy"]) / EMU) : 1500,
              posHRel: posH?.attrs["@relativeFrom"] ?? "column",
              posHOffset: off(posH),
              posVRel: posV?.attrs["@relativeFrom"] ?? "paragraph",
              posVOffset: off(posV),
              posHAlign: alignOf(posH),
              posVAlign: alignOf(posV),
              behindDoc: a["@behindDoc"] === "1",
              zOrder: Number(a["@relativeHeight"] ?? 0),
              distL: Math.round(Number(a["@distL"] ?? 0) / EMU),
              distR: Math.round(Number(a["@distR"] ?? 0) / EMU),
              distT: Math.round(Number(a["@distT"] ?? 0) / EMU),
              distB: Math.round(Number(a["@distB"] ?? 0) / EMU),
              wrap: wrap.replace("wp:wrap", ""),
              ...(["left", "right", "bothSides", "largest"].includes(wrapText ?? "")
                ? { wrapSide: wrapText as NonNullable<FloatAnchor["wrapSide"]> } : {}),
              rId: ownsTextBox ? null : (context.collectDeep(anc, "asvg:svgBlip")[0]?.attrs?.["@r:embed"]
                ?? context.collectDeep(anc, "asvg:svgBlip")[0]?.attrs?.["@r:link"]
                ?? context.collectDeep(anc, "a:blip")[0]?.attrs?.["@r:embed"]
                ?? context.collectDeep(anc, "a:blip")[0]?.attrs?.["@r:link"] ?? null),
              ...(aEffects ? { imageEffects: aEffects } : {}),
              ...(context.relativeSize(sizeH?.attrs["@relativeFrom"], pctH) != null
                ? { relWidth: context.relativeSize(sizeH?.attrs["@relativeFrom"], pctH)! } : {}),
              ...(context.relativeSize(sizeV?.attrs["@relativeFrom"], pctV) != null
                ? { relHeight: context.relativeSize(sizeV?.attrs["@relativeFrom"], pctV)! } : {}),
              allowOverlap: !["0", "false"].includes(a["@allowOverlap"] ?? "1"),
              layoutInCell: !["0", "false"].includes(a["@layoutInCell"] ?? "1"),
              ...(polygon.length >= 3 ? { wrapPolygon: polygon } : {}),
              ...(docPr?.["@descr"] ? { alt: docPr["@descr"] } : {}),
              ...(docPr?.["@title"] || docPr?.["@name"]
                ? { title: docPr["@title"] ?? docPr["@name"] } : {}),
              ...(() => {
                const chartRel = context.collectDeep(anc, "c:chart")[0]?.attrs?.["@r:id"];
                if (!chartRel) return {};
                const rels = context.partRelsRef.get(context.partNameRef ?? "document.xml")
                  ?? context.partRelsRef.get("document.xml");
                const target = rels?.get(chartRel);
                const xml = target ? context.chartsRef.get(target) : undefined;
                return xml ? { chart: context.parseChart(xml, context.theme) } : {};
              })(),
              ...(() => {
                // ‏SmartArt: dgm:relIds@r:dm ⟵ diagrams/dataN.xml، والمرسومُ
                // diagrams/drawingN.xml (اصطلاحُ التسمية نفسُه). الجزءُ المرسوم
                // يحمل الأشكالَ بمواضعها ونصوصِها جاهزةً.
                const dm = context.collectDeep(anc, "dgm:relIds")[0]?.attrs?.["@r:dm"];
                if (!dm) return {};
                const rels = context.partRelsRef.get(context.partNameRef ?? "document.xml")
                  ?? context.partRelsRef.get("document.xml");
                const dataTarget = rels?.get(dm);
                if (!dataTarget) return {};
                const drawName = dataTarget.replace(/data(\d+)\.xml$/, "drawing$1.xml");
                const drawXml = context.diagramsRef.get(drawName);
                if (!drawXml) return {};
                const shapes = context.parseDiagramDrawing(drawXml, context.theme, 1);
                return shapes.length ? { diagram: shapes } : {};
              })(),
              ...(() => {
                // مجموعةُ أشكال: كلُّ ابنٍ يُحوَّل من فضاء إحداثيّات المجموعة إلى
                // فضاء الصفحة. القاعدة (‏DrawingML): الابنُ عند chOff يقع عند off،
                // والمقياسُ ext/chExt. بلا هذا التحويل تتكدّس الأبناءُ في الركن.
                const grp = context.collectDeep(anc, "a:grpSp")[0]?.node
                  ?? context.collectDeep(anc, "wpg:wgp")[0]?.node;
                if (!grp) return {};
                const gx = context.collectDeep(grp, "a:xfrm")[0]?.node ?? [];
                const num = (n: XNode[] | undefined, tag: string, at: string) =>
                  Number(context.collectDeep(n ?? [], tag)[0]?.attrs?.[at] ?? 0);
                const chOffX = num(gx, "a:chOff", "@x"), chOffY = num(gx, "a:chOff", "@y");
                const chExtX = num(gx, "a:chExt", "@cx") || 1, chExtY = num(gx, "a:chExt", "@cy") || 1;
                const extX = num(gx, "a:ext", "@cx"), extY = num(gx, "a:ext", "@cy");
                const sx = extX ? extX / chExtX : 1, sy = extY ? extY / chExtY : 1;
                const kids: NonNullable<FloatAnchor["groupChildren"]> = [];
                for (const sp of [...context.collectDeep(grp, "pic:pic"), ...context.collectDeep(grp, "wps:wsp")]) {
                  const kx = context.collectDeep(sp.node, "a:xfrm")[0]?.node ?? [];
                  const spPr = context.collectDeep(sp.node, "wps:spPr")[0]?.node
                    ?? context.collectDeep(sp.node, "pic:spPr")[0]?.node ?? sp.node;
                  const colorIn = (host: XNode[] | undefined): string | null => {
                    if (!host) return null;
                    const rgb = context.collectDeep(host, "a:srgbClr")[0]?.attrs?.["@val"];
                    if (rgb) return rgb.toUpperCase();
                    const scheme = context.collectDeep(host, "a:schemeClr")[0]?.attrs?.["@val"];
                    return scheme ? context.theme.get(scheme) ?? null : null;
                  };
                  const fillNode = context.collectDeep(spPr, "a:solidFill")[0]?.node;
                  const line = context.collectDeep(spPr, "a:ln")[0];
                  const geom = context.collectDeep(spPr, "a:prstGeom")[0];
                  const text = context.collectDeep(sp.node, "a:t").map(item =>
                    String(item.node.find(n => "#text" in n)?.["#text"] ?? "")).join("").trim();
                  kids.push({
                    x: Math.round(((num(kx, "a:off", "@x") - chOffX) * sx) / EMU),
                    y: Math.round(((num(kx, "a:off", "@y") - chOffY) * sy) / EMU),
                    w: Math.round((num(kx, "a:ext", "@cx") * sx) / EMU),
                    h: Math.round((num(kx, "a:ext", "@cy") * sy) / EMU),
                    rId: context.collectDeep(sp.node, "asvg:svgBlip")[0]?.attrs?.["@r:embed"]
                      ?? context.collectDeep(sp.node, "a:blip")[0]?.attrs?.["@r:embed"] ?? null,
                    ...(geom ? { shape: {
                      prst: geom.attrs["@prst"] ?? "rect",
                      fill: context.collectDeep(spPr, "a:noFill").length ? null : colorIn(fillNode),
                      stroke: line && !context.collectDeep(line.node, "a:noFill").length ? colorIn(line.node) : null,
                      strokeW: line ? Math.round(Number(line.attrs["@w"] ?? 0) / EMU) : 0,
                      adj: null,
                    } } : {}),
                    ...(text ? { text } : {}),
                    ...(() => {
                      // الدورانُ والانعكاسُ والقصُّ لكلّ ابنٍ على حدة
                      const xa = (() => { for (const n of sp.node) {
                        const found = context.collectDeep([n], "a:xfrm")[0];
                        if (found) return found.attrs;
                      } return {} as Record<string, string>; })();
                      const csr = context.collectDeep(sp.node, "a:srcRect")[0]?.attrs;
                      const tru = (v: string | undefined) => v === "1" || v === "true";
                      const o: Record<string, unknown> = {};
                      if (xa["@rot"]) o["rotDeg"] = Number(xa["@rot"]) / 60000;
                      if (tru(xa["@flipH"])) o["flipH"] = true;
                      if (tru(xa["@flipV"])) o["flipV"] = true;
                      if (csr && (csr["@l"] || csr["@t"] || csr["@r"] || csr["@b"])) {
                        o["srcRect"] = { l: Number(csr["@l"] ?? 0) / 100000,
                          t: Number(csr["@t"] ?? 0) / 100000, r: Number(csr["@r"] ?? 0) / 100000,
                          b: Number(csr["@b"] ?? 0) / 100000 };
                      }
                      return o;
                    })(),
                  });
                }
                return kids.length ? { groupChildren: kids } : {};
              })(),
              ...(() => {
                // شكلٌ متّجه: هندستُه من a:prstGeom (أو VML)، وحشوُه وحدُّه من
                // a:solidFill/a:ln. ‏a:noFill يعني بلا حشوٍ لا أسودَ مفروضًا.
                const geom = context.collectDeep(anc, "a:prstGeom")[0];
                const vml = context.collectDeep(anc, "v:shape")[0] ?? context.collectDeep(anc, "v:rect")[0]
                  ?? context.collectDeep(anc, "v:line")[0] ?? context.collectDeep(anc, "v:roundrect")[0]
                  ?? context.collectDeep(anc, "v:oval")[0];
                if (!geom && !vml) return {};
                const spPr = context.collectDeep(anc, "wps:spPr")[0]?.node
                  ?? context.collectDeep(anc, "pic:spPr")[0]?.node ?? anc;
                // لونُ حشوٍ صريح؛ وschemeClr يُحلّ بالسمة
                // ‏a:solidFill/a:noFill يجب أن تكون **أبناءً مباشرين** لـspPr: البحثُ
                // العميق يلتقط حشوَ a:ln (الخطّ) فيجعله حشوَ الشكل — والعكس.
                const directChild = (parent: XNode[], nm: string): XNode[] | undefined => {
                  for (const n of parent) if (nm in n) return n[nm] as XNode[];
                  return undefined;
                };
                const solid = directChild(spPr, "a:solidFill");
                const gradFill = directChild(spPr, "a:gradFill");
                const blipFill = directChild(spPr, "a:blipFill");
                const clrOf = (node: XNode[] | undefined): string | null => {
                  if (!node) return null;
                  const srgb = context.collectDeep(node, "a:srgbClr")[0]?.attrs?.["@val"];
                  if (srgb) return srgb.toUpperCase();
                  const sch = context.collectDeep(node, "a:schemeClr")[0]?.attrs?.["@val"];
                  // ‏DrawingML يسمّيها bg1/tx1 وclrScheme يسمّيها lt1/dk1
                  const SCH_ALIAS: Record<string, string> = { bg1: "lt1", tx1: "dk1",
                    bg2: "lt2", tx2: "dk2" };
                  if (sch) return context.theme.get(sch) ?? context.theme.get(SCH_ALIAS[sch] ?? "") ?? null;
                  return null;
                };
                const hasNoFill = directChild(spPr, "a:noFill") !== undefined && !solid && !gradFill;
                // بعض مربعات PAGE لا تحمل حشوًا مباشرًا؛ Word يأخذه من
                // wps:style/a:fillRef (مثل idx=3 + dk1 = المربع الأسود).
                // يبقى a:noFill الصريح أعلى أولوية كي يظل عنوان الرأس شفافًا.
                const wspStyle = context.collectDeep(anc, "wps:style")[0]?.node;
                const styleFillRef = wspStyle ? context.collectDeep(wspStyle, "a:fillRef")[0] : undefined;
                const styleFill = styleFillRef?.node;
                const styleLine = wspStyle ? context.collectDeep(wspStyle, "a:lnRef")[0]?.node : undefined;
                const lnRaw = directChild(spPr, "a:ln");
                const lnNode = lnRaw ? { node: lnRaw, attrs: (() => {
                  for (const n of spPr) if ("a:ln" in n) return (n[":@"] as Record<string, string>) ?? {};
                  return {} as Record<string, string>;
                })() } : undefined;
                // خطٌّ بـa:noFill لا لونَ له (لا يُرسَم) — ولا يُخلَط بحشو الشكل
                const lnNoFill = lnRaw ? directChild(lnRaw, "a:noFill") !== undefined : false;
                const strokeW = lnNode?.attrs?.["@w"]
                  ? Math.max(10, Math.round(Number(lnNode.attrs["@w"]) / EMU)) : 0;
                const adjVal = context.collectDeep(geom?.node ?? [], "a:gd")[0]?.attrs?.["@fmla"];
                const adj = adjVal ? Number(String(adjVal).replace(/[^0-9.-]/g, "")) / 100000 : null;
                const directGradient = hasNoFill ? undefined : context.drawingGradient(gradFill, context.theme);
                const fill = hasNoFill ? null
                  : (clrOf(solid) ?? directGradient?.stops[0]?.color ?? clrOf(styleFill));
                const gradient = directGradient ?? (hasNoFill ? undefined
                  : context.themeGradient(context.theme, styleFillRef?.attrs?.["@idx"], clrOf(styleFill)));
                const fillBlip = blipFill ? context.collectDeep(blipFill, "a:blip")[0] : undefined;
                const fillRid = fillBlip?.attrs?.["@r:embed"] ?? fillBlip?.attrs?.["@r:link"];
                const fillCrop = blipFill ? context.collectDeep(blipFill, "a:srcRect")[0]?.attrs : undefined;
                const shapeFill = fillRid ? {
                  rId: fillRid,
                  mode: (blipFill && context.collectDeep(blipFill, "a:tile").length ? "tile" : "stretch") as "tile" | "stretch",
                  ...(fillCrop ? { srcRect: { l: Number(fillCrop["@l"] ?? 0) / 100000,
                    t: Number(fillCrop["@t"] ?? 0) / 100000, r: Number(fillCrop["@r"] ?? 0) / 100000,
                    b: Number(fillCrop["@b"] ?? 0) / 100000 } } : {}),
                } : undefined;
                return { shape: {
                  prst: geom?.attrs?.["@prst"] ?? (vml ? "rect" : "rect"),
                  fill,
                  stroke: lnNoFill ? null : (clrOf(lnNode?.node) ?? clrOf(styleLine)
                    ?? (strokeW ? "000000" : null)),
                  strokeW: strokeW || (lnNode ? 12 : styleLine ? 15 : 0), adj,
                  ...(gradient ? { gradient } : {}) }, ...(shapeFill ? { shapeFill } : {}) };
              })(),
              ...(() => {
                // القصُّ والدوران: قيمُ OOXML بأجزاء المئة الألفيّة وأجزاء الستّين ألفًا
                const sr = context.collectDeep(anc, "a:srcRect")[0]?.attrs;
                const xf = context.collectDeep(anc, "a:xfrm")[0]?.attrs;
                const o: Record<string, unknown> = {};
                if (sr && (sr["@l"] || sr["@t"] || sr["@r"] || sr["@b"])) {
                  o["srcRect"] = { l: Number(sr["@l"] ?? 0) / 100000, t: Number(sr["@t"] ?? 0) / 100000,
                    r: Number(sr["@r"] ?? 0) / 100000, b: Number(sr["@b"] ?? 0) / 100000 };
                }
                // الدورانُ لا يسكن a:xfrm وحدها: أوّلُ سليلٍ يحمل @rot يحسم
                // (‏ImageParser.dart:1080-1108)، و@flipH/@flipV تقبل "1" و"true".
                const rotHost = xf?.["@rot"] ? xf
                  : context.collectDeep(anc, "a:off").length ? undefined : undefined;
                void rotHost;
                if (xf?.["@rot"]) o["rotDeg"] = Number(xf["@rot"]) / 60000;
                const truthy = (v: string | undefined) => v === "1" || v === "true";
                if (truthy(xf?.["@flipH"])) o["flipH"] = true;
                if (truthy(xf?.["@flipV"])) o["flipV"] = true;
                // ‏a:stretch يمدّ الصورة؛ وغيابُه يعني الاحتواءَ بالنسبة
                if (context.collectDeep(anc, "a:stretch").length) o["stretch"] = true;
                return o;
              })(),
              ...(() => {
                const tb = context.parseTextBox(anc, context.styles, context.numbering, context.theme);
                if (!tb) return {};
                // ‏bodyPr: الرسوّ العموديّ والحشوات. الافتراضيّات في ECMA-376:
                // ‏lIns/rIns=91440EMU=144tw، tIns/bIns=45720EMU=72tw، anchor=t.
                const bodyPr = context.collectDeep(anc, "wps:bodyPr")[0];
                const bp = bodyPr?.attrs ?? {};
                const ins = (k: string, dflt: number) =>
                  bp[k] != null ? Math.round(Number(bp[k]) / EMU) : dflt;
                return { textBox: tb, boxAnchor: bp["@anchor"] ?? "t",
                  ...(bodyPr && context.collectDeep(bodyPr.node, "a:noAutofit").length
                    ? { boxNoAutofit: true } : {}),
                  boxIns: { t: ins("@tIns", 72), b: ins("@bIns", 72),
                    l: ins("@lIns", 144), r: ins("@rIns", 144) } };
              })(),
            });
          }
        }
}
}
