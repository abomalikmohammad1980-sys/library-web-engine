import { type FloatAnchor } from './index_anchor_types.js'
import { parseOoxml, collectDeep } from './index_xml.js'

/** أشكالُ رسم SmartArt من diagrams/drawingN.xml. الجزءُ المرسوم يحمل النتيجةَ
 *  النهائيّة (مواضعُ وأحجامٌ ونصوص) فلا نحتاج إعادةَ حساب التخطيط الدلاليّ. */
export function parseDiagramDrawing(
  xml: string, theme: Map<string, string>, scale: number,
): NonNullable<FloatAnchor["diagram"]> {
  const out: NonNullable<FloatAnchor["diagram"]> = [];
  const root = parseOoxml(xml);
  for (const { node: sp } of collectDeep(root, "dsp:sp")) {
    const spPr = collectDeep(sp, "dsp:spPr")[0]?.node ?? sp;
    const xfrm = collectDeep(spPr, "a:xfrm")[0]?.node ?? [];
    const off = collectDeep(xfrm, "a:off")[0]?.attrs;
    const ext = collectDeep(xfrm, "a:ext")[0]?.attrs;
    if (!off || !ext) continue;
    // اللون: حشوٌ صريح، وإلّا أوّلُ محطّةٍ في التدرّج (تقريبٌ معلَن للتدرّج)
    const clrNode = collectDeep(spPr, "a:solidFill")[0]?.node
      ?? collectDeep(spPr, "a:gs")[0]?.node;
    const srgb = clrNode ? collectDeep(clrNode, "a:srgbClr")[0]?.attrs?.["@val"] : undefined;
    const sch = clrNode ? collectDeep(clrNode, "a:schemeClr")[0]?.attrs?.["@val"] : undefined;
    const fill = srgb ? srgb.toUpperCase() : (sch ? theme.get(sch) ?? null : null);
    // النصّ: كلُّ a:t في dsp:txBody، وحجمُه من a:rPr@sz (مئاتُ النقطة ⟵ twips ÷٥)
    const tx = collectDeep(sp, "dsp:txBody")[0]?.node ?? [];
    let text = "";
    for (const { node: t } of collectDeep(tx, "a:t")) {
      const seg = t.find((n) => "#text" in n)?.["#text"];
      if (seg != null) text += String(seg);
    }
    const szAttr = collectDeep(tx, "a:rPr")[0]?.attrs?.["@sz"];
    out.push({
      x: Math.round(Number(off["@x"]) * scale / 635),
      y: Math.round(Number(off["@y"]) * scale / 635),
      w: Math.round(Number(ext["@cx"]) * scale / 635),
      h: Math.round(Number(ext["@cy"]) * scale / 635),
      prst: collectDeep(spPr, "a:prstGeom")[0]?.attrs?.["@prst"] ?? "rect",
      fill, text: text.trim(),
      em: szAttr ? Math.round(Number(szAttr) / 5) : 200,
    });
  }
  return out;
}

