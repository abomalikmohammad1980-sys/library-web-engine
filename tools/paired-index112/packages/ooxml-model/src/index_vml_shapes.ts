import { type XNode, collectDeep } from './index_xml.js'
import { type StyleTable } from './index_style_types.js'
import { type NumberingTable } from './index_numbering.js'
import { type FloatAnchor } from './index_anchor_types.js'
import { VML_SHAPE_TAGS, parseVmlStyle, vmlUnit, vmlAngle, vmlColor, VML_SPT, vmlDash, vmlArcSize, vmlRoundRectRadius } from './index_vml_properties.js'
import { parseTextBox } from './index_textbox.js'

/** يستخرج أشكالَ VML من `w:pict` ويحوّلها إلى مراسٍ بهندسةٍ بالـtwips.
 *  هذا المسارُ كان **غائبًا بالكامل**: `drawingRoots` تُعيد شجرةَ w:pict لكنّ
 *  مستهلكَيها الوحيدَين حلقتا wp:anchor/wp:inline ولا تردان تحتها. */
export function parseVmlShapes(
  pict: XNode[], styles: StyleTable, numbering: NumberingTable,
  theme: Map<string, string>,
): FloatAnchor[] {
  const out: FloatAnchor[] = [];
  // ‏v:shapetype قد يرد بعيدًا عن v:shape الذي يشير إليه، فنجمعها كلَّها أوّلًا
  const types = new Map<string, Record<string, string>>();
  for (const st of collectDeep(pict, "v:shapetype")) {
    const id = st.attrs["@id"];
    if (id) types.set(id, st.attrs);
  }
  // ‏v:group يعرّف **فضاءَ إحداثيّاتٍ منطقيًّا** لأبنائه: صندوقُه بالوحدات
  // الحقيقيّة من style، وأبناؤه بأعدادٍ مجرَّدةٍ تُسقَط عليه بـcoordsize/coordorigin.
  // فقراءةُ قيم الأبناء أطوالًا تعطي أرقامًا هذيانيّة (١٥٢٨٥٠tw في تذييل jalsa27).
  const groups = collectDeep(pict, "v:group");
  const inGroup = new Set<XNode[]>();
  // أشكال w:txbxContent قصة Word مستقلة، ويعيد parseTextBox تحليلها داخل
  // الصندوق. حصادها مرة أخرى من w:pict الخارجي كان يرسم شعار صفحة إبهاج
  // مرتين: مرة داخل الجدول المؤلف، ومرة كصورة عائمة فوق الصندوق كله؛ بل كان
  // collectDeep يورث rId الصورة الداخلية إلى v:roundrect الأب فيمدد الشعار
  // إلى أبعاد الصندوق. نمنع فقط إعادة الحصاد الخارجي ونبقي القصة الداخلية.
  const inTextBox = new Set<XNode[]>();
  for (const { node: box } of collectDeep(pict, "v:textbox")) {
    for (const tag of VML_SHAPE_TAGS)
      for (const { node } of collectDeep(box, tag)) inTextBox.add(node);
  }
  for (const { node: g, attrs: ga } of groups) {
    const gst = parseVmlStyle(ga["@style"]);
    const gw = vmlUnit(gst.get("width")), gh = vmlUnit(gst.get("height"));
    const gx = (() => { const a1 = gst.get("left"), a2 = gst.get("margin-left");
      return a1 != null && a2 != null ? vmlUnit(a1) + vmlUnit(a2) : vmlUnit(a1 ?? a2); })();
    const gy = (() => { const a1 = gst.get("top"), a2 = gst.get("margin-top");
      return a1 != null && a2 != null ? vmlUnit(a1) + vmlUnit(a2) : vmlUnit(a1 ?? a2); })();
    const [csx, csy] = (ga["@coordsize"] ?? "1,1").split(",").map(Number);
    const [cox, coy] = (ga["@coordorigin"] ?? "0,0").split(",").map(Number);
    const cx = csx || 1, cy = csy || 1;              // حرسُ القسمة على صفر
    // إطارُ المجموعة ومحاذاتُها يرثهما الأبناء
    const REL_H0: Record<string, string> = { page: "page", margin: "margin", text: "column" };
    const REL_V0: Record<string, string> = { page: "page", margin: "margin",
      text: "paragraph", line: "line" };
    const grh = gst.get("mso-position-horizontal-relative");
    const grv = gst.get("mso-position-vertical-relative");
    const gz = gst.get("z-index") ? Number(gst.get("z-index")!.replace(/[^0-9.-]/g, "")) : 0;
    for (const tag of VML_SHAPE_TAGS) {
      for (const { node: ch, attrs: ca } of collectDeep(g, tag)) {
        inGroup.add(ch);
        const cst = parseVmlStyle(ca["@style"]);
        const wrapDistance = (side: string) => vmlUnit(cst.get(`mso-wrap-distance-${side}`)
          ?? gst.get(`mso-wrap-distance-${side}`));
        const flip = (cst.get("flip") ?? gst.get("flip") ?? "").toLowerCase();
        const rotation = vmlAngle(cst.get("rotation") ?? gst.get("rotation"));
        // قيمُ الابن **أعدادٌ منطقيّةٌ مجرَّدة** ما لم تحمل لاحقةَ وحدة
        const logical = (v: string | undefined) => {
          if (v == null) return 0;
          const t = v.trim().toLowerCase();
          return /(pt|px|in|cm|mm)$/.test(t) ? vmlUnit(t) : (parseFloat(t) || 0);
        };
        const lx = logical(cst.get("left")), ly = logical(cst.get("top"));
        const lw = logical(cst.get("width")), lh = logical(cst.get("height"));
        const chKind = tag === "v:shape"
          ? (collectDeep(ch, "v:imagedata").length ? "picture" : "rect")
          : tag.slice(2);
        const tRef = (ca["@type"] ?? "").replace(/^#/, "");
        const tAttrs = tRef ? types.get(tRef) : undefined;
        const attrOf = (name: string) => ca[name] ?? tAttrs?.[name];
        const offish = (v: string | undefined) => v === "f" || v === "false";
        const hasBox = collectDeep(ch, "w:txbxContent").length > 0;
        const tbNode = collectDeep(ch, "v:textbox")[0];
        const tb = hasBox ? parseTextBox(ch, styles, numbering, theme) : undefined;
        const chStroke = offish(attrOf("@stroked")) ? null
          : vmlColor(attrOf("@strokecolor"), theme);
        const rawFill = vmlColor(attrOf("@fillcolor"), theme);
        const chFill = offish(attrOf("@filled")) ? null
          : rawFill ?? (chKind === "picture" && !hasBox ? null : "FFFFFF");
        const chImage = collectDeep(ch, "v:imagedata")[0];
        const chStrokeNode = collectDeep(ch, "v:stroke")[0];
        let ins: FloatAnchor["boxIns"] | undefined;
        if (tb) {
          const parts = (tbNode?.attrs?.["@inset"] ?? "").split(/[,\s]+/).filter(Boolean);
          const DEF = [144, 72, 144, 72];
          const inset = (i: number) => parts[i] ? vmlUnit(parts[i]) : DEF[i]!;
          ins = { l: inset(0), t: inset(1), r: inset(2), b: inset(3) };
        }
        out.push({
          extentW: Math.round((lw * gw) / cx), extentH: Math.round((lh * gh) / cy),
          ...(Math.abs(Math.abs(rotation ?? 0) % 180 - 90) < .001 ? {
            nativeGroupGeometry: {
              extentW:Math.round(lw * gh / cy), extentH:Math.round(lh * gw / cx),
              posHOffset:Math.round(gx + (lx - (cox || 0) + lw / 2) * gw / cx - lw * gh / cy / 2),
              posVOffset:Math.round(gy + (ly - (coy || 0) + lh / 2) * gh / cy - lh * gw / cx / 2),
            },
          } : {}),
          posHRel: grh ? (REL_H0[grh] ?? "column") : "column",
          posHOffset: Math.round(gx + ((lx - (cox || 0)) * gw) / cx),
          posVRel: grv ? (REL_V0[grv] ?? "paragraph") : "paragraph",
          posVOffset: Math.round(gy + ((ly - (coy || 0)) * gh) / cy),
          posHAlign: null, posVAlign: null,
          behindDoc: gz < 0, zOrder: gz,
          distL: wrapDistance("left"), distR: wrapDistance("right"),
          distT: wrapDistance("top"), distB: wrapDistance("bottom"), wrap: "",
          rId: chImage?.attrs?.["@r:id"] ?? chImage?.attrs?.["@o:relid"] ?? null,
          ...(chImage ? { stretch: true } : {}),
          ...(rotation ? { rotDeg: rotation } : {}),
          ...(flip.includes("x") ? { flipH: true } : {}),
          ...(flip.includes("y") ? { flipV: true } : {}),
          ...(tb ? { textBox: tb } : {}),
          ...(ins ? { boxIns: ins, boxAnchor: cst.get("v-text-anchor") === "middle" ? "ctr" : "t" } : {}),
          shape: { prst: chKind, fill: chFill, stroke: chStroke,
            strokeW: offish(attrOf("@stroked")) ? 0
              : Math.round(attrOf("@strokeweight") ? vmlUnit(attrOf("@strokeweight")) : 15), adj: null,
            ...(chStrokeNode?.attrs?.["@linestyle"] ? { lineStyle: chStrokeNode.attrs["@linestyle"] } : {}) },
          vml: true,
          ...(chKind === "roundrect" ? {radiusTwips:vmlRoundRectRadius((lw*gw)/cx,(lh*gh)/cy,attrOf("@arcsize"))} : {}),
        });
      }
    }
  }
  for (const tag of VML_SHAPE_TAGS) {
    for (const { node: sh, attrs: a } of collectDeep(pict, tag)) {
      if (inGroup.has(sh)) continue;                 // عُولج ضمن مجموعته
      if (inTextBox.has(sh)) continue;               // سيُرسم داخل قصة مربع النص
      const st = parseVmlStyle(a["@style"]);
      // VML لا يملك عنصرًا منفصلًا مماثلًا لـ wp:inline. في مستندات Word
      // القديمة يكون الشكل سطريًا ما لم تصرّح سمة style بالتموضع المطلق.
      // معاملته كمرساة عائمة يجعل صندوق الفقرة ينهار، فتغطي الزخرفة النص
      // اللاحق بدل أن تحجز ارتفاعها في السطر.
      const inlineFlow = (st.get("position") ?? "").toLowerCase() !== "absolute";
      // مربّعُ النصّ: قد يرد v:textbox بعيدًا عن الشكل فنبحث عميقًا
      const tbNode = collectDeep(sh, "v:textbox")[0];
      const hasBox = collectDeep(sh, "w:txbxContent").length > 0;
      // النوعُ: o:spt، وإلّا الاسمُ المحلّيّ، وإلّا وجودُ صورةٍ ⟵ picture
      const tRef = (a["@type"] ?? "").replace(/^#/, "");
      const tAttrs = tRef ? types.get(tRef) : undefined;
      const spt = a["@o:spt"] ?? a["@spt"] ?? tAttrs?.["@o:spt"] ?? tAttrs?.["@spt"];
      const local = tag.slice(2);
      const directShapeContent = sh.filter(item => !("v:textbox" in item) && !("w:txbxContent" in item));
      const imageData = collectDeep(directShapeContent, "v:imagedata")[0];
      let kind = spt && VML_SPT[spt] ? VML_SPT[spt]!
        : local !== "shape" ? local
        : imageData ? "picture" : "rect";
      if (hasBox && kind === "rect") kind = "rect";
      // القياسُ من style (لا wp:extent في VML)
      let w = vmlUnit(st.get("width")), h = vmlUnit(st.get("height"));
      // الموضع: left وmargin-left **يُجمعان** إن وُجدا معًا (‏ImageParser.dart:746-762)
      const sum = (k1: string, k2: string) => {
        const v1 = st.get(k1), v2 = st.get(k2);
        if (v1 != null && v2 != null) return vmlUnit(v1) + vmlUnit(v2);
        return vmlUnit(v1 ?? v2);
      };
      let x = sum("left", "margin-left"), y = sum("top", "margin-top");
      // ‏v:line هندستُه من from/to لا من القياس (‏ImageParser.dart:789-808)
      if (kind === "line" && (a["@from"] || a["@to"])) {
        const pt = (v: string | undefined) => (v ?? "0,0").split(",").map((c) => vmlUnit(c.trim()));
        const [fx, fy] = pt(a["@from"]) as [number, number];
        const [tx, ty] = pt(a["@to"]) as [number, number];
        w = Math.max(1, Math.abs(tx - fx)); h = Math.max(1, Math.abs(ty - fy));
        if (x <= 0) x = Math.min(fx, tx);
        if (y <= 0) y = Math.min(fy, ty);
      }
      // ‏z-index: سالبٌ ⟵ خلف النصّ (‏ImageParser.dart:1040-1052)
      const zRaw = st.get("z-index");
      const z = zRaw ? Number(zRaw.replace(/[^0-9.-]/g, "")) : 0;
      // الإطارُ المرجعيّ والمحاذاة (‏ImageParser.dart:885-925)
      const REL_H: Record<string, string> = { page: "page", margin: "margin", text: "column" };
      const REL_V: Record<string, string> = { page: "page", margin: "margin",
        text: "paragraph", line: "line" };
      const alignH = st.get("mso-position-horizontal") ?? null;
      const alignV = st.get("mso-position-vertical") ?? null;
      const relHRaw = st.get("mso-position-horizontal-relative");
      const relVRaw = st.get("mso-position-vertical-relative");
      // **قاعدةٌ تخالف DrawingML**: محاذاةٌ موجودةٌ و-relative غائبة ⟵ page
      const posHRel = relHRaw ? (REL_H[relHRaw] ?? "column") : (alignH ? "page" : "column");
      const posVRel = relVRaw ? (REL_V[relVRaw] ?? "paragraph") : "paragraph";
      // ‏w10:wrap هو نموذجُ الالتفاف؛ وغيابُه على شكلٍ مطلقٍ ⟵ بلا التفاف
      const wrapNode = collectDeep(sh, "w10:wrap")[0] ?? collectDeep(pict, "w10:wrap")[0];
      const wt = (wrapNode?.attrs?.["@type"] ?? "").toLowerCase();
      const WRAP: Record<string, string> = { square: "Square", tight: "Tight",
        through: "Through", topandbottom: "TopAndBottom" };
      const wrap = WRAP[wt] ?? "None";
      const wrapDistance = (side: string) => vmlUnit(st.get(`mso-wrap-distance-${side}`));
      const flip = (st.get("flip") ?? "").toLowerCase();
      const rotation = vmlAngle(st.get("rotation"));
      // الحشوُ والخطّ: يُورَثان من v:shapetype عند غياب السمة
      const attrOf = (nm: string) => a[nm] ?? tAttrs?.[nm];
      const offish = (v: string | undefined) => v === "f" || v === "false";
      const isFilled = !offish(attrOf("@filled"));
      const isStroked = !offish(attrOf("@stroked"));
      const fillColor = isFilled ? vmlColor(attrOf("@fillcolor"), theme) : null;
      // VML's authored default stroke is black.  In particular, Word commonly
      // omits `strokecolor` from footer rules (`v:line`) while still expecting
      // the rule to be painted.  Treating an omitted colour as "no stroke"
      // silently removed those footer rules from the browser rendering.
      const strokeColor = isStroked ? (vmlColor(attrOf("@strokecolor"), theme) ?? "000000") : null;
      const strokeNode = collectDeep(sh, "v:stroke")[0];
      const strokeW = attrOf("@strokeweight") ? vmlUnit(attrOf("@strokeweight")) : 15;
      const dash = vmlDash(strokeNode?.attrs?.["@dashstyle"], strokeW);
      const endcap = strokeNode?.attrs?.["@endcap"] ?? "flat";
      // حشوُ الشكل الافتراضيّ (‏VmlShapeFillResolver.dart:10-34): صورةٌ بلا مربّع
      // نصٍّ ⟵ **شفّاف** (لئلّا يُخترع مستطيلٌ أبيضُ خلف PNG شفّافة)، وإلّا أبيض.
      const effFill = !isFilled ? null
        : fillColor ?? (kind === "picture" && !hasBox ? null : "FFFFFF");
      const tb = hasBox ? parseTextBox(sh, styles, numbering, theme) : undefined;
      const vmlCrop = (v: string | undefined) => {
        if (!v) return 0;
        const s = v.trim().toLowerCase();
        if (s.endsWith("f")) return Number(s.slice(0, -1)) / 65536;
        if (s.endsWith("%")) return Number(s.slice(0, -1)) / 100;
        return Number(s) || 0;
      };
      const crop = imageData ? {
        l: vmlCrop(imageData.attrs["@cropleft"]), t: vmlCrop(imageData.attrs["@croptop"]),
        r: vmlCrop(imageData.attrs["@cropright"]), b: vmlCrop(imageData.attrs["@cropbottom"]),
      } : null;
      // حشواتُ مربّع النصّ: ترتيبُ VML يسار/أعلى/يمين/أسفل وافتراضاتُه تخالف
      // ‏DrawingML قيمةً وترتيبًا (‏0.1in,0.05in,0.1in,0.05in).
      let ins: FloatAnchor["boxIns"] | undefined;
      if (tb) {
        const parts = (tbNode?.attrs?.["@inset"] ?? "").split(/[,\s]+/).filter((x) => x !== "");
        const DEF = [144, 72, 144, 72];              // ‏0.1in/0.05in بالـtwips
        const g = (i: number) => (parts[i] ? vmlUnit(parts[i]) : DEF[i]!);
        ins = { l: g(0), t: g(1), r: g(2), b: g(3) };
      }
      if (!tb && !w && !h) continue;                 // لا هندسةَ ولا محتوًى
      out.push({
        extentW: Math.round(w), extentH: Math.round(h),
        posHRel, posHOffset: Math.round(x), posVRel, posVOffset: Math.round(y),
        distL: wrapDistance("left"), distR: wrapDistance("right"),
        distT: wrapDistance("top"), distB: wrapDistance("bottom"),
        wrap: wrap === "None" ? "" : wrap,
        rId: imageData?.attrs?.["@r:id"] ?? imageData?.attrs?.["@o:relid"] ?? null,
        ...(imageData ? { stretch: true } : {}),
        ...(rotation ? { rotDeg: rotation } : {}),
        ...(flip.includes("x") ? { flipH: true } : {}),
        ...(flip.includes("y") ? { flipV: true } : {}),
        ...(crop && (crop.l || crop.t || crop.r || crop.b) ? { srcRect: crop } : {}),
        behindDoc: z < 0,
        ...(inlineFlow ? { inlineFlow: true } : {}),
        posHAlign: alignH && ["left", "center", "right"].includes(alignH) ? alignH : null,
        posVAlign: alignV && ["top", "center", "bottom"].includes(alignV) ? alignV : null,
        zOrder: z,
        ...(tb ? { textBox: tb } : {}), ...(ins ? { boxIns: ins, boxAnchor: "t" } : {}),
        shape: { prst: kind, fill: effFill, stroke: strokeColor,
          strokeW: isStroked ? Math.round(strokeW) : 0,
          adj: kind === "roundrect" ? vmlArcSize(attrOf("@arcsize")) : null,
          ...(dash ? { dash } : {}), endcap,
          ...(strokeNode?.attrs?.["@linestyle"] ? { lineStyle: strokeNode.attrs["@linestyle"] } : {}) },
        vml: true,
        ...(kind === "roundrect" ? {radiusTwips:vmlRoundRectRadius(w,h,attrOf("@arcsize"))} : {}),
      });
    }
  }
  return out;
}
