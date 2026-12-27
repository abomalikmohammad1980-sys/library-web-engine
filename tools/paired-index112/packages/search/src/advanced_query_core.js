// Syntax only: exclusion identity belongs to the selected matching mode.
export function parseAdvancedSearchSyntax(raw){
 const input=raw.slice(0,1024),included=[],excluded=[];let index=0
 while(index<input.length){
  while(index<input.length&&/\s/u.test(input[index]))index++
  if(index>=input.length)break
  let omit=false
  if(input[index]==='-'&&index+1<input.length&&!/\s/u.test(input[index+1])){omit=true;index++}
  const quoted=input[index]==='"';if(quoted)index++
  let token=''
  while(index<input.length){
   const char=input[index]
   if(char==='\\'&&index+1<input.length&&(input[index+1]==='"'||input[index+1]==='\\')){token+=input[index+1];index+=2;continue}
   if(quoted&&char==='"'){index++;break}
   if(!quoted&&/\s/u.test(char))break
   token+=char;index++
  }
  token=token.trim();if(token)(omit?excluded:included).push(token)
 }
 return {query:included.join(' ').replace(/\s+/gu,' ').trim(),excluded}
}
