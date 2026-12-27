import { XMLParser, XMLBuilder } from "fast-xml-parser";
import { inspectOoxmlXml } from './index_xml_safety.js';

// ---------- أدوات XML
export const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  preserveOrder: true,
  trimValues: false,
  parseTagValue: false,
});

export const OOXML_CANONICAL_PREFIX = new Map<string, string>([
  ["http://schemas.openxmlformats.org/wordprocessingml/2006/main", "w"],
  ["http://schemas.openxmlformats.org/officeDocument/2006/relationships", "r"],
  ["http://schemas.openxmlformats.org/markup-compatibility/2006", "mc"],
  ["http://schemas.openxmlformats.org/drawingml/2006/main", "a"],
  ["http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "wp"],
  ["http://schemas.openxmlformats.org/drawingml/2006/picture", "pic"],
  ["urn:schemas-microsoft-com:vml", "v"],
  ["urn:schemas-microsoft-com:office:office", "o"],
  ["urn:schemas-microsoft-com:office:word", "w10"],
]);

/**
 * بادئات XML ليست جزءًا من هوية مساحة الاسم. بعض أدوات التعقيم الصحيحة تعيد
 * تسمية w/r إلى ns0/ns1؛ نوحّد المعروف قبل بناء شجرة fast-xml-parser حتى لا
 * يُرفض DOCX سليم لمجرد اختلاف الاسم النصي للبادئة.
 */
export function canonicalizeOoxmlPrefixes(xml: string): string {
  const aliases = [...xml.matchAll(/xmlns:([A-Za-z_][\w.-]*)=(['"])([^'"]+)\2/g)]
    .map(match => ({ alias: match[1]!, uri: match[3]! }));
  let normalized = xml;
  for (const { alias, uri } of aliases) {
    const canonical = OOXML_CANONICAL_PREFIX.get(uri);
    if (!canonical || canonical === alias) continue;
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    normalized = normalized.replace(new RegExp(`(<\\/?|\\s)${escaped}:`, "g"), `$1${canonical}:`);
    const aliasDecl = new RegExp(`\\s+xmlns:${escaped}=(['"])${uri.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\1`);
    if (new RegExp(`xmlns:${canonical}=(['"])${uri.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\1`).test(normalized)) normalized = normalized.replace(aliasDecl, "");
    else normalized = normalized.replace(new RegExp(`xmlns:${escaped}=`, "g"), `xmlns:${canonical}=`);
  }
  return normalized;
}

export function parseOoxml(xml: string): XNode[] {
  inspectOoxmlXml(xml);
  return parser.parse(canonicalizeOoxmlPrefixes(xml)) as XNode[];
}

export const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  preserveOrder: true,
  suppressEmptyNode: false,
});

export type XNode = Record<string, unknown>;

export function children(node: XNode[], name: string): XNode[][] {
  const out: XNode[][] = [];
  for (const n of node) if (name in n) out.push(n[name] as XNode[]);
  return out;
}

export function first(node: XNode[], name: string): XNode[] | null {
  for (const n of node) if (name in n) return n[name] as XNode[];
  return null;
}

export function attrs(node: XNode[] | null, container: XNode[] | null, name: string): Record<string, string> {
  // ‏preserveOrder يضع السمات في ":@" على العنصر الحاوي
  if (!container) return {};
  for (const n of container) {
    if (name in n) return ((n[":@"] as Record<string, string>) ?? {});
  }
  return {};
}

/** جمع كل العناصر باسم معيّن في أي عمق (لأشجار wp:drawing المتشعبة) */
export function collectDeep(nodes: XNode[], name: string): { node: XNode[]; attrs: Record<string, string> }[] {
  const out: { node: XNode[]; attrs: Record<string, string> }[] = [];
  for (const n of nodes) {
    for (const key of Object.keys(n)) {
      if (key === ":@" || key === "#text") continue;
      const child = n[key];
      if (!Array.isArray(child)) continue;
      if (key === name)
        out.push({ node: child as XNode[], attrs: (n[":@"] as Record<string, string>) ?? {} });
      out.push(...collectDeep(child as XNode[], name));
    }
  }
  return out;
}

