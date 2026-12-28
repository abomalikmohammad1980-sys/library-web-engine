/** Only accept our own sequential export with the original scan named twice. */
export interface ScanOrigin113 {pdf:string; pages:number}
// Physical sequence identifies the PDF leaf. The print label may be offset,
// discontinuous, or a front-matter letter. Only consume our exact export.
export function printedHeader113(fragment:string, physical:number){
  const header=fragment.match(/<header data-scan-index="([1-9][0-9]*)"><span id="start" epub:type="pagebreak" title="([1-9][0-9]{0,5}|[أبجدهوزحطي]|الغلاف|[ivxlcdm]{1,15})">\2<\/span><\/header>/u)
  if(!header||header[1]!==String(physical))return
  return {markup:header[0],label:header[2]!}
}
export function scanOrigin113(path:string,opf:string,files:Record<string,Uint8Array>,spine:ReadonlyArray<{path:string}>):ScanOrigin113|undefined {
  if(path!=='EPUB/package.opf'||!spine.length||!opf.includes('urn:sha256:'))return
  if(/<!|<\?[^x]/.test(opf))return
  const ids=[...opf.matchAll(/<dc:identifier id="uid">urn:sha256:([a-f0-9]{64})<\/dc:identifier>/g)]
  const sources=[...opf.matchAll(/<dc:source>urn:sha256:([a-f0-9]{64})<\/dc:source>/g)]
  if(ids.length!==1||sources.length!==1||ids[0]![1]!==sources[0]![1])return
  if(opf.split('<dc:source').length!==2||opf.split('<dc:identifier').length!==2||opf.split('<itemref ').length!==spine.length+1)return
  const decoder=new TextDecoder()
  for(const [i,page] of spine.entries()){
    const file=files[page.path]
    if(page.path!=='EPUB/p'+(i+1)+'.xhtml'||!file)return
    const prefix=decoder.decode(file.subarray(0,2048))
    if(prefix.includes('<header data-scan-index=')){
      if(!printedHeader113(prefix,i+1))return
    }else if(!prefix.includes('<span id="start" epub:type="pagebreak" title="'+(i+1)+'">'))return
  }
  return {pdf:ids[0]![1]!,pages:spine.length}
}
