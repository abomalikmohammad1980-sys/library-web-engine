import { type FloatAnchor } from './index_anchor_types.js'
import { parseOoxml, collectDeep, type XNode } from './index_xml.js'

/** يقرأ cache الرسم نفسه؛ لا يعتمد على workbook خارجي ولا يختلق بيانات مفقودة. */
export function parseChart(xml: string, theme: Map<string, string>): NonNullable<FloatAnchor["chart"]> {
  const root = parseOoxml(xml);
  const plot = collectDeep(root, "c:plotArea")[0]?.node ?? [];
  const supported = collectDeep(plot, "c:barChart")[0];
  if (!supported) {
    const type = Object.keys(plot.find(node => Object.keys(node).some(key => /^c:.+Chart$/.test(key))) ?? {})
      .find(key => /^c:.+Chart$/.test(key))?.slice(2) ?? "unknown";
    return { kind: "unsupported", unsupportedType: type, direction: "column", grouping: "",
      title: null, legend: { visible: false, position: "r" }, showValues: false,
      categoryAxis: false, valueAxis: false, categories: [], series: [] };
  }
  const node = supported.node;
  const value = (host: XNode[], tag: string): string | null => {
    const found = collectDeep(host, tag)[0];
    if (!found) return null;
    return found.attrs["@val"] ?? String(found.node.find(n => "#text" in n)?.["#text"] ?? "");
  };
  const texts = (host: XNode[], parent: string): string[] => {
    const part = collectDeep(host, parent)[0]?.node ?? [];
    return collectDeep(part, "c:pt").sort((a, b) => Number(a.attrs["@idx"]) - Number(b.attrs["@idx"]))
      .map(point => value(point.node, "c:v") ?? "");
  };
  const chartTitle = collectDeep(root, "c:title")[0]?.node;
  const title = chartTitle ? (collectDeep(chartTitle, "a:t").map(t =>
    String(t.node.find(n => "#text" in n)?.["#text"] ?? "")).join("").trim()
    || texts(chartTitle, "c:strCache")[0] || null) : null;
  const firstSer = collectDeep(node, "c:ser")[0]?.node ?? [];
  const categories = texts(firstSer, "c:cat");
  const darken = (hex: string, factor: number) => hex.match(/../g)!
    .map(part => Math.round(Number.parseInt(part, 16) * factor).toString(16).padStart(2, "0")).join("").toUpperCase();
  const series = collectDeep(node, "c:ser").map((entry, index) => {
    const ser = entry.node;
    const name = texts(ser, "c:tx")[0] ?? `Series ${index + 1}`;
    const values = texts(ser, "c:val").map(Number).filter(Number.isFinite);
    const srgb = collectDeep(ser, "a:srgbClr")[0]?.attrs["@val"];
    const schemeNode = collectDeep(ser, "a:schemeClr")[0];
    let color = srgb?.toUpperCase() ?? theme.get(schemeNode?.attrs["@val"] ?? "") ?? "4472C4";
    const lum = !srgb && schemeNode ? Number(value(schemeNode.node, "a:lumMod") ?? 100000) / 100000 : 1;
    if (lum !== 1) color = darken(color, lum);
    return { name, values, color };
  });
  const legend = collectDeep(root, "c:legend")[0]?.node;
  return { kind: "bar", direction: value(node, "c:barDir") === "bar" ? "bar" : "column",
    grouping: value(node, "c:grouping") ?? "clustered", title,
    legend: { visible: Boolean(legend), position: legend ? value(legend, "c:legendPos") ?? "r" : "r" },
    showValues: value(node, "c:showVal") === "1", categoryAxis: collectDeep(plot, "c:catAx").length > 0,
    valueAxis: collectDeep(plot, "c:valAx").some(axis => value(axis.node, "c:delete") !== "1"),
    categories, series };
}

