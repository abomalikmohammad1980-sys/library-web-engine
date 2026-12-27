// Ordered, content-derived page anchors. No interpolation from relative page counts.
const clean=s=>String(s||'').normalize('NFKC').replace(/[آأإٱ]/g,'ا').replace(/[ئىي]/g,'ي').replace(/[ةه]/g,'ه').replace(/ؤ/g,'و').replace(/[^\u0621-\u063a\u0641-\u064a]/g,'')
function align(text,images){
 const pages=text.map(clean), lines=images.map(x=>x.map(clean))
 const grams=new Map, k=9
 for(let row of lines)for(let s of row)for(let a=0;a<=s.length-k;a++)grams.set(s.slice(a,a+k),0)
 for(let [j,s] of pages.entries())for(let a=0;a<=s.length-k;a++){
  let word=s.slice(a,a+k),id=grams.get(word)
  if(id===0)grams.set(word,j+1)
  else if(id>0&&id!==j+1)grams.set(word,-1)
 }
 const ordered=[], evidence=[]
 for(let [i,row] of lines.entries()){
  const scores=new Map
  for(let [line,s] of row.entries()){
   let ends=new Map
   for(let a=0;a<=s.length-k;a++){
    let word=s.slice(a,a+k),j=grams.get(word)
    if(!(j>0))continue
    let data=scores.get(j)||{hits:0,support:0,lines:0}
    data.hits++;if(!ends.has(j))data.lines++
    data.support+=Math.min(k,a+k-(ends.get(j)||0));ends.set(j,a+k)
    scores.set(j,data)
   }
  }
  const choices=[...scores.entries()].filter(([j,d])=>d.hits>=6&&d.support>=16).sort((x,y)=>y[1].support-x[1].support)
  for(let [j,d] of choices){
   if(d.support<choices[0][1].support*.34 || choices.some(([o,v])=>Math.abs(o-j)>1&&o!==j&&v.support>=d.support*.78))continue
   ordered.push({i:i+1,j,...d,score:Math.min(95,d.support)+Math.min(d.hits,26)+d.lines*5})
  }
 }
 // Maximum weight nondecreasing chain. Several scans may be one EPUB chapter.
 let last=null
 for(let a of ordered){
  a.value=a.score
  for(let b of ordered){
   if(b.i>=a.i)break
   if(b.j>a.j)continue
   let v=b.value+a.score
   if(v>a.value){a.value=v;a.prev=b}
  }
  if(!last||last.value<a.value)last=a
 }
 let anchors=[]
 for(let a=last;a;a=a.prev)anchors.push(a)
 anchors.reverse()
 const forward=pages.map(()=>null),reverse=lines.map(()=>null)
 for(let [ix,a] of anchors.entries()){
  const near=[anchors[ix-1],anchors[ix+1]].filter(b=>b&&Math.abs(a.i-b.i)<=6&&Math.abs(a.j-b.j)<=8)
  if((!near.length&&a.support<47)||a.support<21&&a.hits<10)continue
  reverse[a.i-1]=a.j
  forward[a.j-1]??=a.i
  evidence.push([a.i,a.j,a.support,a.hits])
 }
 // An individual text page may share a scan with the preceding or following page.
 for(let a of ordered){
  if(!reverse[a.i-1]||Math.abs(reverse[a.i-1]-a.j)!==1||forward[a.j-1]||a.support<24)continue
  if((forward[a.j-2]||0)>a.i||(forward[a.j]||Infinity)<a.i)continue
  forward[a.j-1]=a.i
  evidence.push([a.i,a.j,a.support,a.hits])
 }
 for(let v of [forward,reverse]){
  let prev=0
  for(let x of v)if(x){if(x<prev)throw Error('not ordered');prev=x}
 }
 const map={forward,reverse,source:'content'}
 return {map,evidence,corroborated:corroborate(text,images,map)}
}
module.exports=align
// Two bounding anchors only restrict the candidate window. The matching words must
// also distinguish this exact page from its neighbours on BOTH sides.
function corroborate(text,images,map){
 const pages=text.map(clean),rows=images.map(a=>a.map(clean))
 const evidence=[],{forward:f,reverse:r}=map
 const frozen=f.slice()
 function score(t,lines){
  const seen=new Set
  let n=0
  for(const s of lines){
   let end=0
   for(let k=0;k+7<=s.length;k++){
    const word=s.slice(k,k+7)
    if(!seen.has(word)&&t.includes(word)){seen.add(word);n+=Math.min(7,k+7-end);end=k+7}
   }
  }
  return n
 }
 for(let j=1;j<f.length-1;j++){
  if(f[j]||pages[j].length<32)continue
  let a=j-1,b=j+1
  while(a>=0&&!frozen[a])a--;while(b<f.length&&!frozen[b])b++
  if(a<0||b===f.length||b-a>8||frozen[b]-frozen[a]!==b-a)continue
  const i=frozen[a]+j-a-1
  if(i<0||i>=r.length||r[i]&&r[i]!==j+1)continue
  const best=score(pages[j],rows[i])
  if(best<30)continue
  let other=0
  for(let d=-5;d<=5;d++)if(d){
   if(pages[j+d])other=Math.max(other,score(pages[j+d],rows[i]))
   if(rows[i+d])other=Math.max(other,score(pages[j],rows[i+d]))
  }
  if(best-other<22||best<other*1.8)continue
  let l=i-1,h=i+1;while(l>=0&&!r[l])l--;while(h<r.length&&!r[h])h++
  if(r[l]>j+1||r[h]<j+1)continue
  f[j]=i+1;r[i]=j+1
  evidence.push({scan:i+1,text:j+1,matched:best,runnerUp:other,left:a+1,right:b+1})
 }
 return evidence
}
module.exports.corroborate=corroborate

