import { type XNode, collectDeep, builder } from './index_xml.js'
import { type StyleTable } from './index_style_types.js'
import { type NumberingTable } from './index_numbering.js'
import { type BodyParagraph } from './index_paragraph_types.js'
import { parseDocument } from './index_document.js'

/** فقراتُ مربّع نصٍّ داخل شكل (‏wps:txbx أو v:textbox ← w:txbxContent).
 *  نُعيد تسلسلَ محتواه إلى XML ثمّ نمرّره على parseDocument نفسِه، فتنطبق عليه
 *  كلُّ قواعد الفقرة (الأنماط، الحقول، الترقيم) بلا ازدواجِ منطق. */
export function parseTextBox(
  shape: XNode[], styles: StyleTable, numbering: NumberingTable,
  theme: Map<string, string> = new Map(),
): BodyParagraph[] | undefined {
  const box = collectDeep(shape, "w:txbxContent")[0]?.node;
  if (!box || !box.length) return undefined;
  try {
    const inner = builder.build(box) as string;
    const xml = `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">`
      + `<w:body>${inner}</w:body></w:document>`;
    const paras = parseDocument(xml, styles, numbering, theme).paragraphs;
    return paras.length ? paras : undefined;
  } catch {
    return undefined; // مربّعٌ لا يُعاد تسلسلُه: نتجاهله ولا نُسقِط بقيّة الصفحة
  }
}

