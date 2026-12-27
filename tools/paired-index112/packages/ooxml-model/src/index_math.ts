import { type MathNode } from './index_paragraph_types.js'
import { type XNode, first } from './index_xml.js'
import { findAttr } from './index_drawing_xml.js'

export function mathRow(children: MathNode[]): MathNode {
  const flat = children.flatMap(child => child.kind === "row" ? child.children : [child]);
  return flat.length === 1 ? flat[0]! : { kind: "row", children: flat };
}

export function mathChild(nodes: XNode[], name: string): MathNode {
  const child = first(nodes, name);
  return child ? parseMathNodes(child) : { kind: "row", children: [] };
}

/** يحوّل OMML إلى شجرة دلالية لا تعتمد على صورة أو خط Office خاص. */
export function parseMathNodes(nodes: XNode[]): MathNode {
  const out: MathNode[] = [];
  for (const node of nodes) {
    if ("#text" in node) {
      const text = String(node["#text"] ?? "");
      // المسافة بين وسوم OMML تنسيق XML فقط؛ النص المقصود محفوظ داخل m:t/w:t.
      if (text.trim()) out.push({ kind: "text", text });
      continue;
    }
    const entry = Object.entries(node).find(([key]) => key !== ":@");
    if (!entry) continue;
    const [name, raw] = entry;
    const body = Array.isArray(raw) ? raw as XNode[] : [];
    if (name === "m:t" || name === "w:t") {
      const text = body.filter(part => "#text" in part).map(part => String(part["#text"] ?? "")).join("");
      if (text) out.push({ kind: "text", text });
    } else if (name === "m:f") {
      out.push({ kind: "fraction", numerator: mathChild(body, "m:num"), denominator: mathChild(body, "m:den") });
    } else if (name === "m:sSup" || name === "m:sSub") {
      out.push({ kind: name === "m:sSup" ? "sup" : "sub", base: mathChild(body, "m:e"),
        script: mathChild(body, name === "m:sSup" ? "m:sup" : "m:sub") });
    } else if (name === "m:sSubSup") {
      out.push({ kind: "subsup", base: mathChild(body, "m:e"), sub: mathChild(body, "m:sub"), sup: mathChild(body, "m:sup") });
    } else if (name === "m:rad") {
      const degree = first(body, "m:deg");
      out.push({ kind: "radical", degree: degree ? parseMathNodes(degree) : null, radicand: mathChild(body, "m:e") });
    } else if (name === "m:d") {
      const pr = first(body, "m:dPr") ?? [];
      const chr = (tag: string, fallback: string) => findAttr(pr, tag)?.["@m:val"] ?? fallback;
      out.push({ kind: "delimiter", begin: chr("m:begChr", "("), end: chr("m:endChr", ")"), content: mathChild(body, "m:e") });
    } else if (name === "m:m") {
      const rows = body.filter(part => "m:mr" in part).map(part => {
        const row = part["m:mr"] as XNode[];
        return row.filter(cell => "m:e" in cell).map(cell => parseMathNodes(cell["m:e"] as XNode[]));
      });
      out.push({ kind: "matrix", rows });
    } else if (name === "m:nary") {
      const pr = first(body, "m:naryPr") ?? [];
      const operator = findAttr(pr, "m:chr")?.["@m:val"] ?? "∫";
      const limLoc = findAttr(pr, "m:limLoc")?.["@m:val"] ?? "subSup";
      const sub = first(body, "m:sub"), sup = first(body, "m:sup");
      out.push({ kind: "nary", operator, base: mathChild(body, "m:e"),
        sub: sub ? parseMathNodes(sub) : null, sup: sup ? parseMathNodes(sup) : null,
        limits: limLoc === "undOvr" });
    } else if (name === "m:acc" || name === "m:bar") {
      const prName = name === "m:acc" ? "m:accPr" : "m:barPr";
      const pr = first(body, prName) ?? [];
      const position = findAttr(pr, "m:pos")?.["@m:val"] === "bot" ? "bottom" : "top";
      const char = name === "m:acc" ? (findAttr(pr, "m:chr")?.["@m:val"] ?? "̂")
        : position === "bottom" ? "_" : "¯";
      out.push({ kind: "accent", base: mathChild(body, "m:e"), char, position });
    } else if (name === "m:func") {
      out.push({ kind: "function", name: mathChild(body, "m:fName"), argument: mathChild(body, "m:e") });
    } else if (name === "m:limLow" || name === "m:limUpp") {
      out.push({ kind: "limit", base: mathChild(body, "m:e"), limit: mathChild(body, "m:lim"),
        position: name === "m:limLow" ? "lower" : "upper" });
    } else if (!name.endsWith("Pr")) {
      out.push(parseMathNodes(body));
    }
  }
  return mathRow(out);
}

export function mathPlainText(node: MathNode): string {
  switch (node.kind) {
    case "text": return node.text;
    case "row": return node.children.map(mathPlainText).join("");
    case "fraction": return `(${mathPlainText(node.numerator)})/(${mathPlainText(node.denominator)})`;
    case "sup": return `${mathPlainText(node.base)}^${mathPlainText(node.script)}`;
    case "sub": return `${mathPlainText(node.base)}_${mathPlainText(node.script)}`;
    case "subsup": return `${mathPlainText(node.base)}_${mathPlainText(node.sub)}^${mathPlainText(node.sup)}`;
    case "radical": return `${node.degree ? `root[${mathPlainText(node.degree)}]` : "sqrt"}(${mathPlainText(node.radicand)})`;
    case "delimiter": return `${node.begin}${mathPlainText(node.content)}${node.end}`;
    case "matrix": return node.rows.map(row => row.map(mathPlainText).join(",")).join(";");
    case "nary": return `${node.operator}${node.sub ? `_${mathPlainText(node.sub)}` : ""}${node.sup ? `^${mathPlainText(node.sup)}` : ""}${mathPlainText(node.base)}`;
    case "accent": return `${node.position === "bottom" ? "under" : "over"}(${mathPlainText(node.base)},${node.char})`;
    case "function": return `${mathPlainText(node.name)}(${mathPlainText(node.argument)})`;
    case "limit": return `${mathPlainText(node.base)}${node.position === "lower" ? "_" : "^"}${mathPlainText(node.limit)}`;
  }
}

