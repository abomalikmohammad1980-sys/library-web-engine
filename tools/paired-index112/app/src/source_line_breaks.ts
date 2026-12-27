/** Treat source line-break markup as formatting, never as visible book text. */
const SOURCE_BREAK = /(?:<|&lt;)\s*\/?\s*br\b[^<>]*?(?:>|&gt;)/giu
export function sourceLineBreakText(value:string):string{return value.replace(SOURCE_BREAK,'\n')}
export function sourceLineBreakMarkdown(value:string):string{return value.replace(SOURCE_BREAK,'<br>')}
