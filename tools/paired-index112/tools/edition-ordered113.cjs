// Ordered Arabic line evidence. Existing links are read-only, including many-to-one links.
const strip=s=>String(s||'').normalize('NFKC').replace(/[آأإٱ]/g,'ا').replace(/[ئىي]/g,'ي').replace(/[ةه]/g,'ه').replace(/ؤ/g,'و').replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).replace(/[^0-9\u0621-\u063a\u0641-\u064a]/g,'')
function scores113(pages,lines,ordered,targets,all,back){
 const words=new Map(),k=9
 // Only keep windows from requested text. Repeated material cannot anchor a page.
 for(const j of targets){
  const page=pages[j]
  for(let p=0;p+k<=page.length;p++){
   const t=page.slice(p,p+k);if(t.replace(/[0-9]/g,'').length<5)continue
   words.set(t,words.has(t)?null:{j,p,scan:-1,line:-1,offset:-1})
  }
 }
 for(let j=0;j<pages.length;j++)if(!targets.has(j)){
  const s=pages[j]
  for(let p=0;p+k<=s.length;p++){
   const t=s.slice(p,p+k);if(words.has(t))words.set(t,null)
  }
 }
 for(let i=0;i<lines.length;i++){
  const body=ordered.get(i)||[]
  for(const [n,line] of [...body,...lines[i]].entries()){
   const str=strip(line)
   for(let q=0;q+k<=str.length;q++){
    const t=str.slice(q,q+k),x=words.get(t)
    if(!x)continue
    if(x.scan!==-1&&x.scan!==i){words.set(t,null);continue}
    x.scan=i
    if(n<body.length&&x.line===-1){x.line=n;x.offset=q}
   }
  }
 }
 const get=(rows,i)=>{if(!rows.has(i))rows.set(i,new Map());return rows.get(i)}
 // Words iterate in text order. Require non-overlapping matching spans
 // in the same physical order on the printed page.
 for(const x of words.values()){
  if(!x||x.scan<0)continue
  const {j,p,scan:i,line,offset}=x,m=get(all,j)
  if(!m.has(i)){
   const v={i,j,hit:0,ord:0,first:-1,last:0,end:0,height:0,row:-1,col:-1}
   m.set(i,v);get(back,i).set(j,v)
  }
  const v=m.get(i)
  v.hit+=Math.min(k,p+k-v.end);v.end=p+k
  if(line<0||line<v.row||line===v.row&&offset<=v.col)continue
  if(v.first===-1){v.first=p;v.startRow=line}
  v.ord+=Math.min(k,p+k-v.last)
  if(line!==v.row)v.height++
  v.row=line;v.col=offset;v.last=p+k
 }
}

function windows(text,map){
 const f=map.forward,r=map.reverse,ids=new Set(),missing=new Set()
 if(!f.length||!r.length||f.length!==text.length||f.filter(Boolean).length<Math.max(3,f.length*.55)||r.filter(Boolean).length<Math.max(3,r.length*.55))return {ids,missing}
 let left=-1
 for(let right=0;right<=f.length;right++){
  if(right<f.length&&!f[right])continue
  if(right-left>1){
   const lo=left>=0?f[left]-1:0,hi=right<f.length?f[right]-1:r.length-1
   if(hi>=lo&&hi-lo<=48){
    for(let j=left+1;j<right;j++){
     if(text[j].replace(/[^ء-غف-ي]/g,'').length<24)continue
     missing.add(j)
     for(let i=lo;i<=hi;i++)if(!r[i]||Math.abs(r[i]-j-1)<=1)ids.add(i)
    }
   }
  }
  left=right
 }
 // Also inspect the neighbouring paired scans to detect repeated headings/passages.
 for(const n of [...ids])for(const i of [n-1,n+1])if(r[i]&&f[r[i]-1]===i+1)ids.add(i)
 return {ids,missing}
}
function selectScans(text,map,limit=map.reverse.length){
 const {ids}=windows(text,map)
 if(ids.size>limit)return []
 return [...ids].sort((a,b)=>a-b)
}
function safeMatch(v,edge){
 const {ord,height,span,outside,inside}=v
 return ord>=(edge?70:40)&&height>=3&&span>=56&&ord>2.4*Math.max(inside,outside)
}
// Densely numbered contents and concordances can share most labels even
// when they start and end on different pages. Require evidence at both ends.
function indexBoundary113(text,lines){
 let rows=text.split(/[\r\n]+/).filter(x=>/[ء-غف-ي]/u.test(x))
 const digit=s=>s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15))
 const page=s=>digit(s).match(/(\d{1,4})[\s.،:؛)»]*$/u)?.[1]
 const title=s=>strip(s).replace(/\d/g,'')
 const ocr=lines.filter(page)
 if(rows.length===1&&ocr.length>=3)rows=digit(text).split(/(?<=\d)\s+/).filter(x=>/[ء-غف-ي]/u.test(x))
 const nums=rows.filter(page)
 const list=nums.length>=3&&nums.length>=rows.length*.45||ocr.length>=4&&ocr.length>=lines.length*.42
 if(!list)return {list,accept:true}
 const labels=lines.map(title),target=labels.join(' ')
 const covered=row=>{
  const key=title(row),n=Math.min(8,key.length)
  if(n<5)return false
  for(let j=0;j<=key.length-n;j++)if(target.includes(key.slice(j,j+n)))return true
  return false
 }
 const meaningful=rows.filter(x=>title(x).length>=5)
 const count=meaningful.filter(covered).length
 const edges=meaningful.length>=3&&covered(meaningful[0])&&covered(meaningful.at(-1))
 const refs=new Set(ocr.map(page))
 const common=new Set(nums.filter(x=>refs.has(page(x))).map(page)).size
 const matched=nums.length<3||ocr.length>=3&&common>=Math.min(3,new Set(nums.map(page)).size)&&refs.has(page(nums[0]))&&refs.has(page(nums.at(-1)))
 return {list,accept:edges&&count>=meaningful.length*.55&&matched,edges,matched,count,common}
}

function proposals113(text,lines,ordered,map,validation=false){
 const {forward:f,reverse:r}=map
 const {missing}=windows(text,map)
 if(!missing.size)return []
 const pages=text.map(strip),targets=new Set(),proof=[]
 const all=new Map(),back=new Map()
 // Bound the temporary n-gram index, not the book. Each pass still
 // checks every other text page and every scan for duplicate evidence.
 // Keep the reverse competitors until all passes have finished.
 const flush=()=>{
  if(targets.size)scores113(pages,lines,ordered,targets,all,back)
  targets.clear()
 }
 let chars=0
 for(const [j,n] of f.entries())if(!n||ordered.has(n-1)||ordered.has(n)||ordered.has(n-2)){
  if(pages[j].length>650000)return []
  if(chars+pages[j].length>650000){flush();chars=0}
  chars+=pages[j].length
  targets.add(j)
 }
 flush()
 const competing=(m,a)=>{let n=0;for(const v of m.values())if(v!==a)n=Math.max(n,v.hit);return n}
 for(const [j,m] of all){
  if(!missing.has(j)&&!(validation&&f[j]&&ordered.has(f[j]-1)&&r[f[j]-1]===j+1))continue
  let a=j-1,b=j+1
  while(a>=0&&!f[a])a--
  while(b<f.length&&!f[b])b++
  if(a<0&&b>=f.length)continue
  const edge=a<0||b>=f.length
  for(const v of m.values()){
   const {i,ord,height,first,last}=v
   const candidate={text:j+1,scan:i+1,ord,height,span:last-first,outside:competing(m,v),inside:competing(back.get(i),v),edge}
   // In validation the expected page, its neighbours and occupied status
   // are hidden from the acceptance test. Score all OCR candidates first.
   // One print page may end a longer text page and contain the next short
   // page in full. Keep the existing reverse anchor and prove both spans.
   if(!f[j]&&!edge&&r[i]===j&&f[j-1]&&f[j-1]<=i+1&&f[b]>=i+1){
    const previous=back.get(i).get(j-1)
    const boundary=indexBoundary113(text[j],ordered.get(i)||[])
    // Paragraph indexes may put the next short heading on the previous
    // Word page. Only tolerate a separate trailing line, not a missing paragraph.
    const lastLine=strip(text[j].trim().split(/[\r\n]+/).at(-1))
    const coveredEnd=last>=pages[j].length-12||
       (lastLine.length<=36&&last>=pages[j].length*.85&&Math.abs(last+lastLine.length-pages[j].length)<=3)
    if(previous&&previous.height>=3&&previous.ord>=70&&previous.row<v.startRow&&
       previous.last>=pages[j-1].length-18&&height>=3&&ord>=80&&
       first<=12&&coveredEnd&&ord>=.75*pages[j].length&&
       !boundary.list&&candidate.outside===0&&
       [...back.get(i).values()].every(x=>x===v||x===previous||x.hit<18)){
      proof.push({...candidate,shared:true})
      continue
    }
   }
   if(!safeMatch(candidate,edge)||!indexBoundary113(text[j],ordered.get(i)||[]).accept)continue
   if(f[j]){proof.push({...candidate,known:f[j]});continue}
   if(r[i]||f[a]>i+1||f[b]<i+1)continue
   let low=i-1,high=i+1
   while(low>=0&&!r[low])low--
   while(high<r.length&&!r[high])high++
   if(r[low]>j+1||r[high]<j+1)continue
   proof.push(candidate)
  }
 }
 return proof.filter(a=>a.known||!proof.some(b=>!b.known&&b!==a&&(a.scan-b.scan)*(a.text-b.text)<=0))
}
function applyOrdered(text,lines,ordered,map){
 const gains=proposals113(text,lines,ordered,map)
 for(const g of gains){
  map.forward[g.text-1]=g.scan
  if(!g.shared)map.reverse[g.scan-1]=g.text
 }
 return gains
}
module.exports={selectScans,proposals113,applyOrdered}
