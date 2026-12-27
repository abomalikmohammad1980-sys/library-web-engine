
import type { EffectiveRun, PageFieldKind, MathNode, BodyParagraph, TableCellCtx, BorderSide, Borders4, TabStop, TocRow, FloatAnchor, SectionGeometry, NotePreferences, DocumentModelV0, EmbeddedFontFace, XNode, NumLevelProps, NumberingTable, StyleProps, StyleTable, TableStyleRegion, TableStyleProps, SpacingProps, RunLook } from './index.js'

export function createTableFlattener(context: {
  readonly first: (node: XNode[], name: string) => XNode[] | null
  readonly flattenBlocks: (nodes: XNode[], ctx?: TableCellCtx | null, depth?: number, sharedCellBlock?: { value: number; }) => { node: XNode; cell: TableCellCtx | null; }[]
  readonly MAX_TABLE_NESTING: number
  readonly findAttr: (parent: XNode[], name: string) => Record<string, string> | null
  readonly styles: StyleTable
  readonly parseBorders: (node: XNode[]) => Borders4
  readonly collectDeep: (nodes: XNode[], name: string) => { node: XNode[]; attrs: Record<string, string>; }[]
  tableCounter: number
  readonly tableStyleRegionForCell: (style: TableStyleProps | undefined, look: Record<string, string> | null, row: number, rowCount: number, col: number, colCount: number, rowBandSize?: number, colBandSize?: number) => TableStyleRegion
}) {
  return (
    nodes: XNode[], ctx: TableCellCtx | null = null, depth: number = 0,
    sharedCellBlock?: { value: number },
  ): { node: XNode; cell: TableCellCtx | null }[] => {
    const out: { node: XNode; cell: TableCellCtx | null }[] = [];
    const cellBlock = sharedCellBlock ?? { value: 0 };
    for (const n of nodes) {
      if ("w:p" in n) {
        out.push({ node: n, cell: ctx ? { ...ctx, cellBlockIndex: cellBlock.value } : null });
        if (ctx) cellBlock.value++;
      }
      else if ("w:sdt" in n) {
        // Built-in Word galleries (most notably “Page Numbers”) wrap their
        // actual paragraphs/tables in w:sdt/w:sdtContent.  Treat the content
        // control as a transparent block container; otherwise a perfectly
        // valid PAGE field in a footer disappears and only a following empty
        // paragraph survives.  Recursion also preserves nested tables and the
        // owning cell context without making document-specific assumptions.
        const content = context.first(n["w:sdt"] as XNode[], "w:sdtContent");
        if (content) out.push(...context.flattenBlocks(content, ctx, depth, cellBlock));
      }
      else if ("w:tbl" in n) {
        if (depth >= context.MAX_TABLE_NESTING) throw new Error(`تجاوز تعشيش الجداول الحد ${context.MAX_TABLE_NESTING}`);
        const tbl = n["w:tbl"] as XNode[];
        const tblPr = context.first(tbl, "w:tblPr");
        const tblStyleId = tblPr ? (context.findAttr(tblPr, "w:tblStyle")?.["@w:val"] ?? null) : null;
        const tblWAttr = tblPr ? context.findAttr(tblPr, "w:tblW") : null;
        const tblWVal = Number(tblWAttr?.["@w:w"] ?? 0);
        const tblWType = tblWAttr?.["@w:type"] ?? "auto";
        const tblPrNode = context.first(tbl, "w:tblPr");
        const rawTblLayout = tblPrNode ? context.findAttr(tblPrNode, "w:tblLayout")?.["@w:type"] : undefined;
        const tblLayout: "fixed" | "autofit" = rawTblLayout === "fixed" ? "fixed" : "autofit";
        const tblLook = tblPrNode ? context.findAttr(tblPrNode, "w:tblLook") : null;
        const tableStyle = tblStyleId ? context.styles.tableById.get(tblStyleId) : undefined;
        const directBandSize = (name: string, fallback: number) => Math.max(1,
          Number(context.findAttr(tblPrNode ?? [], `w:${name}`)?.["@w:val"] ?? fallback) || fallback);
        const rowBandSize = directBandSize("tblStyleRowBandSize", tableStyle?.rowBandSize ?? 1);
        const colBandSize = directBandSize("tblStyleColBandSize", tableStyle?.colBandSize ?? 1);
        // ‏w:bidiVisual: ترتيبُ الخلايا بصريًّا (أوّلُ خليّةٍ يمينًا). غيابُ tblPr
        // بالكلّيّة ⟵ true (انحيازٌ للمستندات العربيّة)، ووجودُه بلا الوسم ⟵ false.
        const bidiVisual = !tblPrNode ? true
          : (context.first(tblPrNode, "w:bidiVisual") !== null
            && !["0", "false"].includes(context.findAttr(tblPrNode, "w:bidiVisual")?.["@w:val"] ?? ""));
        // ‏w:tblInd: إزاحةُ الجدول — تُهمَل إن كان النوعُ pct/auto/nil أو القيمةُ ≤ ٠
        const indAttr = tblPrNode ? context.findAttr(tblPrNode, "w:tblInd") : null;
        const indType = indAttr?.["@w:type"] ?? "dxa";
        const rawInd = Number(indAttr?.["@w:w"] ?? 0);
        const tblIndTwips = (["pct", "auto", "nil"].includes(indType) || rawInd <= 0) ? 0 : rawInd;
        const tblJc = tblPrNode ? (context.findAttr(tblPrNode, "w:jc")?.["@w:val"] ?? null) : null;
        const tblCellMar = tblPrNode ? context.first(tblPrNode, "w:tblCellMar") : null;
        // حدودُ الجدول (w:tblPr/w:tblBorders) — fallback لخلايا بلا حدودٍ مباشرة
        const tblBordersNode = tblPrNode ? context.first(tblPrNode, "w:tblBorders") : null;
        const tblBorders = tblBordersNode ? context.parseBorders(tblBordersNode) : null;
        const grid = context.collectDeep(tbl, "w:gridCol").map((g) => Number(g.attrs["@w:w"] ?? 0));
        const colX: number[] = []; let acc = 0;
        for (const w of grid) { colX.push(acc); acc += w; }
        const tableId = context.tableCounter++;
        const tableRows = tbl.filter((item) => "w:tr" in item);
        const rowCount = tableRows.length;
        const colCount = Math.max(1, grid.length);
        let row = 0;
        for (const tr of tbl) {
          if (!("w:tr" in tr)) continue;
          const trPr = context.first(tr["w:tr"] as XNode[], "w:trPr");
          const csVal = trPr ? context.findAttr(trPr, "w:cantSplit")?.["@w:val"] : undefined;
          const cantSplit = trPr ? (context.first(trPr, "w:cantSplit") !== null
            && !["0", "false", "off"].includes(csVal ?? "")) : false;
          const headerVal = trPr ? context.findAttr(trPr, "w:tblHeader")?.["@w:val"] : undefined;
          const repeatHeader = trPr ? (context.first(trPr, "w:tblHeader") !== null
            && !["0", "false", "off"].includes(headerVal ?? "")) : false;
          // Word permits a row-level justification override in trPr.  It is
          // physical/visual table placement metadata, not paragraph alignment.
          const rowTblJc = trPr ? (context.findAttr(trPr, "w:jc")?.["@w:val"] ?? tblJc) : tblJc;
          // ‏w:trHeight: ارتفاعٌ مفروضٌ للصفّ (atLeast يوسّع، exact يقصّ)
          const trH = trPr ? context.findAttr(trPr, "w:trHeight") : null;
          const rowHeight = trH?.["@w:val"] != null ? Number(trH["@w:val"]) : null;
          // ‏w:hRule الافتراضيّ **auto**: القيمةُ تُهمَل ولا تُفرَض حدًّا أدنى.
          // ‏atLeast وحدها توسّع، وexact وحدها تفرض. (كان عندي atLeast خطأً.)
          const rowHeightRule = trH?.["@w:hRule"] ?? "auto";
          const cells = (tr["w:tr"] as XNode[]).filter((c) => "w:tc" in c);
          let col = 0;
          cells.forEach((cell, ci) => {
            const tc = cell["w:tc"] as XNode[];
            const span = Number(context.findAttr(context.first(tc, "w:tcPr") ?? tc, "w:gridSpan")?.["@w:val"] ?? 1);
            const colWTwips = grid.slice(col, col + span).reduce((a, b) => a + b, 0) || 0;
            const tcPr = context.first(tc, "w:tcPr");
            const rawFill = tcPr ? (context.findAttr(tcPr, "w:shd")?.["@w:fill"] ?? null) : null;
            const directShd = rawFill && !["auto", "FFFFFF", "ffffff", "nil"].includes(rawFill)
              ? rawFill.toUpperCase() : null;
            const styled = context.tableStyleRegionForCell(tableStyle, tblLook, row, rowCount, col, colCount,
              rowBandSize, colBandSize);
            const shdFill = directShd ?? styled.shdFill;
            // الدمجُ العموديّ: وجودُ w:vMerge بلا val يعني «استمرار» (ECMA-376)
            let vMerge: "restart" | "continue" | null = null;
            if (tcPr && context.first(tcPr, "w:vMerge") !== null) {
              const mv = context.findAttr(tcPr, "w:vMerge")?.["@w:val"];
              vMerge = mv === "restart" ? "restart" : "continue";
            }
            const vAlign = tcPr ? (context.findAttr(tcPr, "w:vAlign")?.["@w:val"] ?? null) : null;
            const textDirection = tcPr ? (context.findAttr(tcPr, "w:textDirection")?.["@w:val"] ?? null) : null;
            // حدودُ الخليّة: المباشرة (w:tcBorders) تتقدم على حدود الجدول
            const tcBordersNode = tcPr ? context.first(tcPr, "w:tcBorders") : null;
            const tableBordersForCell = tblBorders ? {
              top: row === 0 ? tblBorders.top : (tblBorders.insideH ?? null),
              bottom: row === rowCount - 1 ? tblBorders.bottom : (tblBorders.insideH ?? null),
              left: col === 0 ? tblBorders.left : (tblBorders.insideV ?? null),
              right: col + Math.max(1, span) >= colCount ? tblBorders.right : (tblBorders.insideV ?? null),
            } : null;
            const tcBorders = tcBordersNode ? context.parseBorders(tcBordersNode) : (tableBordersForCell ?? styled.borders);
            // الهوامش: هوامشُ الخليّة تتقدّم على هوامش الجدول ثمّ على افتراضيّ Word
            const cellMar = (side: string, dflt: number) => {
              const own = tcPr ? context.first(tcPr, "w:tcMar") : null;
              const fromOwn = own ? context.findAttr(own, `w:${side}`)?.["@w:w"] : undefined;
              if (fromOwn != null) return Number(fromOwn);
              const fromTbl = tblCellMar ? context.findAttr(tblCellMar, `w:${side}`)?.["@w:w"] : undefined;
              return fromTbl != null ? Number(fromTbl) : dflt;
            };
            const cc: TableCellCtx = { tableId,
              ...(ctx ? { parentTableId: ctx.tableId, parentRow: ctx.row, parentCol: ctx.col,
                parentBlockIndex: cellBlock.value } : {}),
              nestingDepth: depth,
              row, col, colXTwips: colX[col] ?? 0, colWTwips, gridSpan: Math.max(1, span),
              firstInCell: false, firstInRow: ci === 0, lastInRow: ci === cells.length - 1,
              shdFill, tblStyleId, totalGridTwips: acc, tblWVal, tblWType, tblLayout, cantSplit, repeatHeader,
              conditionalStyle: { sz: styled.sz, family: styled.family, jc: styled.jc,
                bidi: styled.bidi, look: { ...styled.look }, spacing: { ...styled.spacing } },
              bidiVisual, tblIndTwips, tblJc: rowTblJc,
              vMerge, vAlign, textDirection, rowHeight, rowHeightRule,
              marTop: cellMar("top", 0), marBottom: cellMar("bottom", 0),
              marLeft: cellMar("left", 108), marRight: cellMar("right", 108),
              tcBorders };
            const cellParas = context.flattenBlocks(tc, cc, depth + 1);
            if (cellParas[0]?.cell) cellParas[0].cell = { ...cellParas[0].cell, firstInCell: true };
            out.push(...cellParas);
            col += span;
          });
          row++;
        }
        if (ctx) cellBlock.value++;
      }
    }
    return out;
  }
}
