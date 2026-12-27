import { type XNode, collectDeep } from './index_xml.js'

/** جذورُ الرسم داخل رنٍّ: ‏w:drawing مباشرةً، أو داخل mc:AlternateContent.
 *  في الأخير نُفضّل mc:Choice (‏DrawingML الحديث) ونتجاهل mc:Fallback (‏VML) كي لا نعدّ الشكلَ مرّتين؛
 *  فإن غاب الـChoice رجعنا إلى الـFallback حتّى لا نُسقِط الشكلَ في المستندات القديمة. */
export function drawingRoots(t: XNode): XNode[][] {
  if ("w:drawing" in t) return [t["w:drawing"] as XNode[]];
  if ("mc:AlternateContent" in t) {
    const alt = t["mc:AlternateContent"] as XNode[];
    const choice = collectDeep(alt, "mc:Choice")[0]?.node;
    const root = choice ?? collectDeep(alt, "mc:Fallback")[0]?.node;
    return root ? [root] : [];
  }
  if ("w:pict" in t) return [t["w:pict"] as XNode[]];
  return [];
}

export function findAttr(parent: XNode[], name: string): Record<string, string> | null {
  for (const n of parent) if (name in n) return ((n[":@"] as Record<string, string>) ?? {});
  return null;
}

