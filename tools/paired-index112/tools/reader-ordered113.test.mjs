import test from 'node:test'
import assert from 'node:assert/strict'
import {recoverOrdered113} from './automatic-pairs113.mjs'
import ordered from './edition-ordered113.cjs'
const lines=[
 'أحكام السجود والصلاة في السفر ١٥٦',
 'ضابط الطهارة للمريض إذا تعذر الماء ۲۹۱',
 'فضل الصدقة في رمضان والإنفاق فيها ٤٧٢',
 'صفة المسح على الخفين للمسافر والمقيم ٤٩٨'
]
const second=['أبواب الإيمان بالله وملائكته ورسله','باب تقوى الله في السر والعلانية','باب إكرام الضيف والإحسان إلى الجار','ذكر آداب المجالس وحقوق الطريق']
const page=lines.join(' ').replace('١٥٦','156').replace('۲۹۱','٢٩١')
function fixture(){
 const f=[1,2,null,null,6,7,8],r=[1,2,null,null,null,5,6,7]
 const pages=['','',page,second.join(' '),'','',''],rows=r.map(()=>[])
 return {pages,rows,map:{forward:f,reverse:r}}
}
async function run({pages,rows,map},scans,extra=rows){
 return await recoverOrdered113(pages,rows,map,async ids=>ids.map(i=>scans[i]||[]),extra)
}
test('skips a non-text plate and follows content with mixed numeral scripts',async()=>{
 const x=fixture(),found=await run(x,{2:['خريطة'],3:lines,4:second})
 assert.equal(found.length,2)
 assert.deepEqual(x.map.forward,[1,2,4,5,6,7,8])
 assert.deepEqual(x.map.reverse,[1,2,null,3,4,5,6,7])
 assert.deepEqual(await run(x,{}),[])
})
test('never accepts repeated text or header, digit-only or reversed page order',async()=>{
 for(const scans of [{2:lines,3:lines},{2:[lines[0],lines[0],lines[0]]},{2:['123456789'.repeat(20)]},{2:[...lines].reverse()},{2:second,3:lines},{}]){
  const x=fixture(),before=structuredClone(x.map)
  assert.deepEqual(await run(x,scans),[])
  assert.deepEqual(x.map,before)
 }
 const x=fixture();x.pages[3]=page
 assert.deepEqual(await run(x,{3:lines}),[])
})
test('rejects alternate scan evidence, misordered input and insufficient baseline coverage',async()=>{
 const x=fixture(),supplement=x.rows.slice();supplement[7]=lines
 assert.deepEqual(await run(x,{3:lines},supplement),[])
 await assert.rejects(recoverOrdered113(x.pages,x.rows,x.map,async()=>[[]]),/invalid_ordered_ocr/)
 x.map.forward[1]=null;x.map.forward[5]=null
 assert.deepEqual(ordered.selectScans(x.pages,x.map),[])
})
test('will not replace an already assigned scan or complete pages by offset alone',async()=>{
 const x=fixture();x.map.reverse[2]=2
 assert.deepEqual(await run(x,{2:lines}),[])
 assert.deepEqual(x.map.forward,[1,2,null,null,6,7,8])
 assert.deepEqual(ordered.selectScans(x.pages,x.map,1),[])
})



test('a contents page needs its own boundaries and printed references',async()=>{
 for(const sep of ['\r','\n',' ']){
  const good=fixture();good.pages[2]=lines.join(sep)
  assert.equal((await run(good,{3:lines})).length,1)
  for(const wrong of [lines.map((l,n)=>l.replace(/[٠-٩۰-۹0-9]+$/u,String(80+n))),[...lines.slice(1),'الفرائض والعصبات بالتفصيل ٧٥٠'],['صفة الاغتسال من الجنابة ٢١',...lines.slice(0,-1)]]){
   const bad=fixture();bad.pages[2]=lines.join(sep)
   const orig=structuredClone(bad.map)
   assert.deepEqual(await run(bad,{3:wrong}),[])
   assert.deepEqual(bad.map,orig)
  }
 }
})


test('same scan can end the preceding text page and contain the next one without moving the reverse anchor',async()=>{
 const lead=['كان من عادة النساخ أن يثبتوا أرقام الأوراق','ثم يراجع الكاتب نسخته مع الأصل بحضور شيخه','فإذا فرغ من الكتابة حفظ النسخة وأثبت تاريخ الفراغ']
 const tail=['وسار المسافرون حتى وصلوا مدينة ساحلية جميلة','وكانت مراكب الصيادين تعود من عرض البحر','فاستقبلهم أهل الميناء وذهبوا معهم إلى السوق']
 const pages=['قبل ذلك','مطلع الفصل وأحوال أهل القرية '+lead.join(' '),tail.join(' '),'الفصل اللاحق','الخاتمة']
 const attempt=async body=>{
  const map={forward:[1,2,null,4,5],reverse:[1,2,2,4,5]}
  const gained=await recoverOrdered113(pages,pages.map(()=>[]),map,async ids=>ids.map(i=>i===2?body:[]))
  assert.equal(map.reverse[2],2)
  return [map.forward[2],gained.length]
 }
 assert.deepEqual(await attempt([...lead,...tail]),[3,1])
 assert.deepEqual(await attempt([...tail,...lead]),[null,0])
 assert.deepEqual(await attempt(tail),[null,0])
 assert.deepEqual(await attempt([...lead,...tail.slice(0,2)]),[null,0])
})

test('large books retain global line evidence across OCR and text batches',async()=>{
 const n=720,anchors=Array.from({length:n},(_,i)=>i%5===2?null:i+1)
 const last=n-3,early=2
 const pages=anchors.map(()=> 'س'.repeat(1000))
 pages[early]=second.join(' ')
 pages[last]=page
 const primary=pages.map(()=>[])
 const attempt=async(duplicate,competition)=>{
  const map={forward:anchors.slice(),reverse:anchors.slice()}
  const gains=await recoverOrdered113(pages,primary,map,async ids=>{
   assert(ids.length>320)
   return ids.map(i=>i===early?second:i===last?lines:i===last-1&&duplicate?second:i===early+1&&competition?lines:[])
  })
  for(const [i,num] of anchors.entries())if(num){
   assert.equal(map.forward[i],num)
   assert.equal(map.reverse[i],num)
  }
  return gains.map(x=>[x.text,x.scan])
 }
 assert.deepEqual(await attempt(false,false),[[early+1,early+1],[last+1,last+1]])
 assert.deepEqual(await attempt(true,true),[])
 pages[last]=pages[early]
 assert.deepEqual(await attempt(false,false),[])
})
