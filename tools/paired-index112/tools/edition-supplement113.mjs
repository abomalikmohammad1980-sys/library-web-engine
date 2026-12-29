// Supplemental evidence for an already identified sequential OCR edition.
// Never used for edition discovery or for changing an existing link.
const fold=s=>s.normalize('NFKC').toLowerCase().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15))
 .replace(/[آأإٱ]/g,'ا').replace(/[ئىي]/g,'ي').replace(/[ةه]/g,'ه').replace(/ؤ/g,'و').replace(/[^a-z0-9ء-غف-ي]/g,'')
const digits=s=>s.match(/\d{4,}/g)||[]
function imprint(text,lines){
 const rows=text.split(/\r?\n/).map(fold).filter(Boolean)
 if(!rows.some(s=>s.includes('الطبعه'))||!rows.some(s=>/طباعه|الطبع/.test(s)&&!s.includes('الطبعه')))return false
 const numbers=rows.flatMap(digits)
 if(numbers.filter(s=>s.length===4).length<2||!numbers.some(s=>s.length>=9))return false
 const seen=lines.flatMap(digits).filter(n=>!/^0\d{3}$/.test(n))
 if(numbers.some((n,i)=>seen[i]!==n)||seen.length!==numbers.length)return false
 let next=0
 const hits=new Set()
 for(const row of rows){
  if(row.length<9)continue
  const anchors=row.match(/[a-zء-ي]{9}/g)||[]
  const k=lines.findIndex((s,i)=>i>=next&&(s.includes(row)||anchors.some(a=>s.includes(a))))
  if(k>=0){hits.add(row);next=k+1}
 }
 return hits.size>=Math.max(4,Math.ceil(.45*rows.length))
}
function contents(text,lines){
 if(!fold(text).startsWith('الفهرس')||!lines.slice(0,4).some(l=>l.includes('الفهرس')))return false
 const entries=s=>[...s.matchAll(/([ء-غف-ي]{8,})(\d{1,5})(?!\d)/g)].map(m=>m[1].slice(-14)+'#'+m[2])
 const written=entries(fold(text)),printed=lines.flatMap(entries)
 if(written.length<8||printed.length<8||written.at(-1)!==printed.at(-1))return false
 if(!written.slice(0,2).some(s=>printed.slice(0,2).includes(s)))return false
 let next=0
 const common=new Set()
 for(const key of written){
  const k=printed.indexOf(key,next)
  if(k>=0){common.add(key);next=k+1}
 }
 return common.size>=Math.max(8,Math.ceil(.72*Math.max(written.length,printed.length)))
}
export function confirmSupplement113(text,body){
 if(!Array.isArray(body)||body.length>38||text.length>4096)return false
 const lines=body.map(fold).filter(Boolean)
 return imprint(text,lines)||contents(text,lines)
}
