import{Inflate}from'fflate';
export const DOCX_ARCHIVE_LIMITS=Object.freeze({compressedBytes:64*1024*1024,expandedBytes:256*1024*1024,entryBytes:64*1024*1024,xmlBytes:64*1024*1024,entries:4096,centralBytes:2*1024*1024,unpackMilliseconds:120_000});
type Entry={name:string;size:number;packed:number;crc:number;method:number;local:number;start:number;end:number;flags:number};
const utf8=new TextDecoder('utf-8',{fatal:true});
function safePartName(name:string):boolean{
 let decoded:string;try{decoded=decodeURIComponent(name)}catch{return false}
 return Boolean(name)&&![name,decoded].some(value=>/[\\\x00-\x1f\x7f:]/.test(value)||value.startsWith('/')||value.split('/').some((part,index,parts)=>part==='.'||part==='..'||(!part&&index<parts.length-1)));
}
function entries(bytes:Uint8Array,limits:typeof DOCX_ARCHIVE_LIMITS):Entry[]{
 if(bytes.length<22||bytes.length>limits.compressedBytes)throw Error('docx_archive_size_limit');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let end=-1;
 for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50&&i+22+view.getUint16(i+20,true)===bytes.length){end=i;break}
 if(end<0||view.getUint16(end+4,true)||view.getUint16(end+6,true))throw Error('docx_archive_structure');
 const count=view.getUint16(end+10,true),length=view.getUint32(end+12,true),offset=view.getUint32(end+16,true);
 if(!count||count>limits.entries||count!==view.getUint16(end+8,true)||length>limits.centralBytes||offset+length!==end)throw Error('docx_archive_directory_limit');
 const found:Entry[]=[],names=new Set<string>();let at=offset,total=0,xmlTotal=0;
 for(let i=0;i<count;i++){
  if(at+46>end||view.getUint32(at,true)!==0x02014b50)throw Error('docx_archive_structure');
  const flags=view.getUint16(at+8,true),method=view.getUint16(at+10,true),packed=view.getUint32(at+20,true),size=view.getUint32(at+24,true),nameLength=view.getUint16(at+28,true),extra=view.getUint16(at+30,true),comment=view.getUint16(at+32,true),local=view.getUint32(at+42,true),mode=(view.getUint32(at+38,true)>>>16)&0xf000;
  if(flags&~0x80e||![0,8].includes(method)||view.getUint16(at+34,true)||at+46+nameLength+extra+comment>end)throw Error('docx_archive_structure');
  const name=utf8.decode(bytes.subarray(at+46,at+46+nameLength));if(!safePartName(name)||names.has(name)||mode===0xa000)throw Error('docx_archive_path');names.add(name);
  total+=size;if(total>limits.expandedBytes||size>limits.entryBytes)throw Error('docx_archive_expanded_limit');if(/\.(?:xml|rels)$/i.test(name)){xmlTotal+=size;if(xmlTotal>limits.xmlBytes)throw Error('docx_archive_xml_limit')}
  if(local+30>offset||view.getUint32(local,true)!==0x04034b50||view.getUint16(local+6,true)!==flags||view.getUint16(local+8,true)!==method)throw Error('docx_archive_structure');
  const localNameLength=view.getUint16(local+26,true),localExtra=view.getUint16(local+28,true),start=local+30+localNameLength+localExtra;
  if(start+packed>offset||utf8.decode(bytes.subarray(local+30,local+30+localNameLength))!==name||(!(flags&8)&&(view.getUint32(local+18,true)!==packed||view.getUint32(local+22,true)!==size)))throw Error('docx_archive_structure');
  found.push({name,size,packed,method,local,start,end:start+packed,flags,crc:view.getUint32(at+16,true)});at+=46+nameLength+extra+comment;
 }
 if(at!==end)throw Error('docx_archive_structure');found.sort((a,b)=>a.local-b.local);if(found[0]!.local!==0)throw Error('docx_archive_structure');
 for(let i=0;i<found.length;i++){const entry=found[i]!,next=found[i+1]?.local??offset,gap=next-entry.end;if(gap!==0&&(!(entry.flags&8)||![12,16].includes(gap)))throw Error('docx_archive_structure');if(gap){const base=entry.end+(gap===16?4:0);if((gap===16&&view.getUint32(entry.end,true)!==0x08074b50)||view.getUint32(base,true)!==entry.crc||view.getUint32(base+4,true)!==entry.packed||view.getUint32(base+8,true)!==entry.size)throw Error('docx_archive_structure')}}
 return found;
}
const crcTable=Uint32Array.from({length:256},(_,value)=>{let n=value;for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0});
/** Check directory budgets before allocation, then measure actual output from
 * fixed compressed chunks. Forged size fields never allocate a huge buffer. */
export function unzipDocxBounded(bytes:Uint8Array,limits:typeof DOCX_ARCHIVE_LIMITS=DOCX_ARCHIVE_LIMITS):Record<string,Uint8Array>{
 const files:Record<string,Uint8Array>=Object.create(null),directory=entries(bytes,limits),started=performance.now();let expanded=0,xmlExpanded=0;
 for(const entry of directory){
  if(performance.now()-started>limits.unpackMilliseconds)throw Error('docx_archive_processing_limit');
  const chunks:Uint8Array[]=[];let count=0,crc=0xffffffff;const xml=/\.(?:xml|rels)$/i.test(entry.name);
  const accept=(chunk:Uint8Array)=>{count+=chunk.length;expanded+=chunk.length;if(xml)xmlExpanded+=chunk.length;if(count>entry.size||count>limits.entryBytes||expanded>limits.expandedBytes||xmlExpanded>limits.xmlBytes)throw Error('docx_archive_expanded_limit');for(const value of chunk)crc=crcTable[(crc^value)&255]!^(crc>>>8);chunks.push(chunk)};
  if(entry.method===0){if(entry.packed!==entry.size)throw Error('docx_archive_structure');accept(bytes.slice(entry.start,entry.end))}
  else{const inflate=new Inflate(chunk=>accept(chunk));for(let at=entry.start;at<entry.end;at+=16384){inflate.push(bytes.subarray(at,Math.min(entry.end,at+16384)),at+16384>=entry.end);if(performance.now()-started>limits.unpackMilliseconds)throw Error('docx_archive_processing_limit')}}
  if(count!==entry.size||((crc^0xffffffff)>>>0)!==entry.crc)throw Error('docx_archive_integrity');
  const output=new Uint8Array(count);let at=0;for(const chunk of chunks){output.set(chunk,at);at+=chunk.length}files[entry.name]=output;
 }
 return files;
}
