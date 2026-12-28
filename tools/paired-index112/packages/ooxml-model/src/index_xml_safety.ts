/** Deterministic input budgets apply before XML tree allocation. They do not
 * alter document text, namespace identities, layout or supported Word features. */
export const OOXML_XML_LIMITS = Object.freeze({characters:64*1024*1024,nodes:2_000_000,depth:128,tokenCharacters:64*1024});
// Some Word footers carry a base64 Office drawing in a VML fallback.
// Budget that one inert attribute separately. Never inflate the archive.
function drawingEnd(xml:string,start:number,open:number):number{
 if(!xml.startsWith('<v:shape ',start)||!xml.slice(open-11,open).endsWith(' o:gfxdata=')||!xml.startsWith('UEsDB',open+1))return -1;
 const stop=xml.indexOf(xml[open]!,open+1);
 if(stop<0||stop-open-1>1024*1024)return -1;
 const raw=xml.slice(open+1,stop).replace(/&#x[AD];|&#1[03];|[\r\n]/g,'');
 if(raw.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw))return -1;
 return stop;
}
export function inspectOoxmlXml(xml:string,limits:typeof OOXML_XML_LIMITS=OOXML_XML_LIMITS):void{
 if(xml.length>limits.characters||xml.includes('\0'))throw Error('ooxml_xml_size_limit');
 const stack:string[]=[];let at=0,nodes=0;
 while(at<xml.length){
  const start=xml.indexOf('<',at);if(start<0)break;
  if(++nodes>limits.nodes)throw Error('ooxml_xml_node_limit');
  if(xml.startsWith('<!--',start)){const end=xml.indexOf('-->',start+4);if(end<0)throw Error('ooxml_xml_invalid');at=end+3;continue}
  if(xml.startsWith('<![CDATA[',start)){const end=xml.indexOf(']]>',start+9);if(end<0)throw Error('ooxml_xml_invalid');at=end+3;continue}
  if(xml.startsWith('<?',start)){const end=xml.indexOf('?>',start+2);if(end<0||end-start>limits.tokenCharacters)throw Error('ooxml_xml_invalid');at=end+2;continue}
  if(xml.startsWith('<!',start))throw Error('ooxml_xml_declaration_forbidden');
  let end=start+1,quote='',discount=0,open=0;for(;end<xml.length;end++){
   const char=xml[end]!;if(quote){if(char===quote)quote=''}else if(char==='"'||char==="'"){quote=char;open=end}else if(char==='>')break;
   if(end-start-discount>limits.tokenCharacters){
    if(discount||!quote)throw Error('ooxml_xml_token_limit');
    const stop=drawingEnd(xml,start,open);
    if(stop<=end||xml[stop]!==quote)throw Error('ooxml_xml_token_limit');
    discount=stop-open-1;end=stop;quote='';
   }
  }
  if(end===xml.length)throw Error('ooxml_xml_invalid');
  const closing=xml[start+1]==='/',body=xml.slice(start+(closing?2:1),end),name=/^[\p{L}_][\p{L}\p{N}\p{M}_.:\-]*/u.exec(body)?.[0];if(!name)throw Error('ooxml_xml_invalid');
  if(closing){if(body.slice(name.length).trim()||stack.pop()!==name)throw Error('ooxml_xml_invalid')}
  else if(!/\/\s*$/.test(body)){stack.push(name);if(stack.length>limits.depth)throw Error('ooxml_xml_depth_limit')}
  at=end+1;
 }
 if(stack.length)throw Error('ooxml_xml_invalid');
}
export function decodeOoxmlXml(bytes:Uint8Array):string{
 const encoding=bytes[0]===0xff&&bytes[1]===0xfe?'utf-16le':bytes[0]===0xfe&&bytes[1]===0xff?'utf-16be':bytes[0]===0x3c&&bytes[1]===0&&bytes[2]===0x3f?'utf-16le':bytes[0]===0&&bytes[1]===0x3c&&bytes[2]===0?'utf-16be':'utf-8';
 const xml=new TextDecoder(encoding,{fatal:true}).decode(bytes);inspectOoxmlXml(xml);return xml;
}
