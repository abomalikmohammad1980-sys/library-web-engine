import {test} from 'node:test'
import assert from 'node:assert/strict'
import {confirmSupplement113} from './edition-supplement113.mjs'
test('an imprint requires ordered distinctive lines, date pair and exact long number',()=>{
 const text=['الطبعة الرابعة','١٤٤٢ هـ ٢٠٢١ م','طباعة وتوزيع','Alpha House of Publishing','Capital City office','Phone 12345678910']
 const yes=lines=>confirmSupplement113(text.join('\n'),lines)
 assert.ok(yes(text))
 assert.ok(!yes(text.slice(0,4)))
 assert.ok(!yes(text.toReversed()))
 assert.ok(!yes(text.with(1,'١٤٤٣ هـ ٢٠٢٢ م')))
 assert.ok(!yes(text.with(5,'Phone 12345678914')))
})
test('contents corroboration needs ordered distinct labels and folios at both ends',()=>{
 const labels=['مقدمة الكتاب وشرح ألفاظه','الفصل الأول في علم الحديث','مسائل الاصطلاح في العلوم','الشواهد في اللغة العربية','تاريخ تعليم الخط والكتابة','كيف نفهم مرويات التاريخ','مواضيع الفصل الأخير','خاتمة القول في منهج الكتاب','ملحق صور وخرائط وفهارس']
 const rows=labels.map((s,i)=>s+' .... '+(15+i*10))
 const yes=lines=>confirmSupplement113('الفهرس\nالموضوع الصفحة\n'+rows.join('\n'),['الفهرس','الموضوعالصفحة',...lines])
 assert.ok(yes(rows))
 assert.ok(!yes(rows.toReversed()))
 assert.ok(!yes(rows.slice(0,-1)))
 assert.ok(!yes(rows.map((x,i)=>x.replace(/\d+$/,String(i+21)))))
 assert.ok(!yes(rows.map(x=>'عنوان مكرر '+x.slice(-2))))
})
