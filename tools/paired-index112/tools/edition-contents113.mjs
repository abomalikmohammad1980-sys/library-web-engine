// Contents are sometimes at opposite ends of the two files. Their own
// sequence must not change the monotone reference points of the body.
const key=s=>s.normalize('NFKC').replace(/[آأإٱ]/g,'ا').replace(/[ئىي]/g,'ي').replace(/[ةه]/g,'ه').replace(/ؤ/g,'و').replace(/[^ء-غف-ي]/g,'')
const ref=s=>s.replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)&15)).trim()
const leader=/[.…ـ_\s]{4,}/u
function labels(rows,printed){
 const values=[]
 for(const raw of rows){
  const line=ref(raw)
  const m=line.match(/([0-9]{1,5})[.\s]*$/)
  if(!m||!(printed?leader.test(line):/[\t.…]|\s{2,}/.test(line)))continue
  const label=key(line.slice(0,m.index)).slice(0,120)
  if(label.length>=6)values.push(label)
 }
 return [...new Set(values)]
}
function edge(n,i){const span=Math.min(12,Math.floor(n/3));return i<span?-1:i>=n-span?1:0}
function candidates(pages,map){
 if(map.forward.length!==pages.length||map.forward.filter(Boolean).length<Math.max(5,pages.length*.55)||
    map.reverse.filter(Boolean).length<Math.max(5,map.reverse.length*.55))return []
 const result=[]
 for(let i=0;i<pages.length;i++){
  if(map.forward[i]||!edge(pages.length,i)||map.reverse.includes(i+1))continue
  const rows=pages[i].split(/\r?\n/).filter(t=>key(t).length>3)
  const names=labels(rows,false)
  if(names.length>=4&&names.length>=rows.length*.5&&names.length<=80)result.push({i,names})
 }
 return result
}
export function contentsScans113(pages,lines,map){
 const sides=new Set(candidates(pages,map).map(({i})=>-edge(pages.length,i)))
 if(!sides.size)return []
 const ids=[]
 for(let k=0;k<lines.length;k++){
  if(!sides.has(edge(lines.length,k))||map.reverse[k]||map.forward.includes(k+1))continue
  if(labels(lines[k],true).length>=2)ids.push(k)
 }
 return ids
}
function similarity(a,b){
 if(a===b)return true
 if(Math.min(a.length,b.length)<10||Math.min(a.length,b.length)<Math.max(a.length,b.length)*.7)return false
 const grams=s=>new Set(Array.from({length:s.length-2},(_,i)=>s.slice(i,i+3)))
 const x=grams(a),y=grams(b)
 let shared=0
 for(const k of x)if(y.has(k))shared++
 return shared>=6&&shared>=Math.max(x.size,y.size)*.68
}
export function movedContents113(pages,body,map){
 const word=candidates(pages,map),pairs=[]
 for(const [k,rows] of body){
  if(map.reverse[k]||map.forward.includes(k+1))continue
  const printed=labels(rows,true)
  if(printed.length<4)continue
  for(const {i,names}of word){
   if(edge(map.reverse.length,k)!==-edge(pages.length,i))continue
   const evidence=[]
   let last=-1
   for(const title of names){
    const hits=[]
    printed.forEach((s,n)=>{if(similarity(title,s))hits.push(n)})
    if(hits.length!==1)continue
    if(hits[0]<=last){evidence.length=0;break}
    last=hits[0];evidence.push(title)
   }
   if(evidence.length>=Math.max(4,Math.min(names.length,printed.length)*.45)&&evidence.join('').length>=45)
    pairs.push([i+1,k+1])
  }
 }
 // Exclude ambiguous matches across neighbouring contents pages, in either direction.
 return pairs.filter(([i,k])=>pairs.every(([j,l])=>i===j&&k===l||(i-j)*(k-l)>0)).sort((a,b)=>a[0]-b[0])
}

