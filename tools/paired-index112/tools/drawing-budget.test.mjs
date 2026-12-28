import test from 'node:test'
import assert from 'node:assert/strict'
import {inspectOoxmlXml as inspect} from '../packages/ooxml-model/dist/index_xml_safety.js'
test('Word VML graphic has a separate bounded budget inside one quoted attribute',()=>{
 const part='UEsDBAAA'+'B'.repeat(139812)+'&#xA;'
 const shape='<v:shape id="footer" o:gfxdata="'+part+'" width="123"/>'
 inspect(shape);inspect('<root>'+shape+shape+'</root>')
 for(const bad of [shape.replace('v:shape','other'),shape.replace('o:gfxdata','other'),shape.replace('UEsDB','UEsDQ'),shape.replace('&#xA;','&bad;'),shape.replace(part,part.repeat(9)),shape.replace('123','B'.repeat(66000)),shape.replace('width="123"', 'o:gfxdata="'+part+'"'),shape.slice(0,-1)]){
   assert.throws(()=>inspect(bad),/ooxml_xml_/)
 }
})
