import { type XNode, collectDeep } from './index_xml.js'
import { type FloatAnchor } from './index_anchor_types.js'

export function imageEffectsOf(node: XNode[], theme: Map<string, string>): FloatAnchor["imageEffects"] | undefined {
  const blip = collectDeep(node, "a:blip")[0]?.node;
  const out: NonNullable<FloatAnchor["imageEffects"]> = {};
  const alpha = blip ? collectDeep(blip, "a:alphaModFix")[0]?.attrs?.["@amt"] : null;
  if (alpha != null) out.opacity = Math.max(0, Math.min(1, Number(alpha) / 100000));
  if (blip && collectDeep(blip, "a:grayscl").length) out.grayscale = true;
  const lum = blip ? collectDeep(blip, "a:lum")[0]?.attrs : undefined;
  if (lum?.["@bright"] != null) out.brightness = 1 + Number(lum["@bright"]) / 100000;
  if (lum?.["@contrast"] != null) out.contrast = 1 + Number(lum["@contrast"]) / 100000;
  const colorOf = (host: XNode[]): { color: string; opacity: number } => {
    const srgb = collectDeep(host, "a:srgbClr")[0];
    const scheme = collectDeep(host, "a:schemeClr")[0];
    const color = (srgb?.attrs["@val"] ?? theme.get(scheme?.attrs["@val"] ?? "") ?? "000000").toUpperCase();
    const colorNode = srgb?.node ?? scheme?.node ?? [];
    const a = collectDeep(colorNode, "a:alpha")[0]?.attrs?.["@val"];
    return { color, opacity: a == null ? 1 : Math.max(0, Math.min(1, Number(a) / 100000)) };
  };
  const shadow = collectDeep(node, "a:outerShdw")[0];
  if (shadow) {
    const dist = Number(shadow.attrs["@dist"] ?? 0) / 9525;
    const angle = Number(shadow.attrs["@dir"] ?? 0) / 60000 * Math.PI / 180;
    const c = colorOf(shadow.node);
    out.shadow = { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist,
      blur: Number(shadow.attrs["@blurRad"] ?? 0) / 9525, ...c };
  } else {
    // ‏wps:style/a:effectRef@idx — مثل ظل مربع PAGE في رؤوس الصفحات.
    const effectIdx = collectDeep(node, "a:effectRef")[0]?.attrs?.["@idx"];
    const encoded = effectIdx ? theme.get(`__effectStyle:${effectIdx}`) : undefined;
    if (encoded) {
      try {
        const e = JSON.parse(encoded) as { blurRad: number; dist: number; dir: number;
          color: string; opacity: number };
        const angle = e.dir / 60000 * Math.PI / 180;
        out.shadow = { x: Math.cos(angle) * e.dist / 9525,
          y: Math.sin(angle) * e.dist / 9525, blur: e.blurRad / 9525,
          color: e.color, opacity: e.opacity };
      } catch { /* سمة تالفة: لا نسقط بقية الشكل. */ }
    }
  }
  const glow = collectDeep(node, "a:glow")[0];
  if (glow) out.glow = { radius: Number(glow.attrs["@rad"] ?? 0) / 9525, ...colorOf(glow.node) };
  const soft = collectDeep(node, "a:softEdge")[0]?.attrs?.["@rad"];
  if (soft != null) out.softEdge = Number(soft) / 9525;
  const line = collectDeep(node, "a:ln")[0];
  if (line && !collectDeep(line.node, "a:noFill").length) {
    const c = colorOf(line.node);
    const dash = collectDeep(line.node, "a:prstDash")[0]?.attrs?.["@val"];
    out.border = { width: Math.max(0.5, Number(line.attrs["@w"] ?? 0) / 9525), color: c.color,
      ...(dash ? { dash } : {}) };
  }
  if (blip) {
    const duo = collectDeep(blip, "a:duotone")[0];
    if (duo) {
      const colors = duo.node.filter(n => "a:srgbClr" in n || "a:schemeClr" in n)
        .map(n => colorOf([n]).color);
      if (colors.length >= 2) out.duotone = { low: colors[0]!, high: colors[1]! };
    }
  }
  const reflection = collectDeep(node, "a:reflection")[0];
  if (reflection) out.reflection = {
    distance: Number(reflection.attrs["@dist"] ?? 0) / 9525,
    startOpacity: Number(reflection.attrs["@stA"] ?? 100000) / 100000,
    endOpacity: Number(reflection.attrs["@endA"] ?? 0) / 100000,
  };
  return Object.keys(out).length ? out : undefined;
}

