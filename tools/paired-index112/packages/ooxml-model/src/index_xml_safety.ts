/** Deterministic input budgets apply before XML tree allocation. They do not
 * alter document text, namespace identities, layout or supported Word features. */
export const OOXML_XML_LIMITS = Object.freeze({characters:64*1024*1024,nodes:2_000_000,depth:128,tokenCharacters:64*1024});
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
  let end=start+1,quote='';for(;end<xml.length;end++){
   const char=xml[end]!;if(quote){if(char===quote)quote=''}else if(char==='"'||char==="'")quote=char;else if(char==='>')break;
   if(end-start>limits.tokenCharacters)throw Error('ooxml_xml_token_limit');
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
