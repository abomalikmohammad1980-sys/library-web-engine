export function validLexicalQueryGroups({mode,groups,readingGroups}) {
 const bounded=value=>Array.isArray(value)&&value.length>0&&value.length<=12&&value.every(group=>Array.isArray(group)&&group.length>0&&group.length<=64)
 if(readingGroups!==undefined)return mode==='root'&&groups===undefined&&bounded(readingGroups)&&readingGroups.every(group=>group.every(key=>key&&Object.keys(key).length===2&&['root','literal-stem'].includes(key.kind)&&typeof key.value==='string'&&key.value.length>0&&key.value.length<=256&&!/\s/u.test(key.value)))
 return bounded(groups)&&groups.every(group=>group.every(value=>typeof value==='string'&&value.trim().length>0&&value.length<=64))
}
