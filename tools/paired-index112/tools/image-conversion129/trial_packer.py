"""Build display-only EPUB leaves without changing a book file or publishing data."""
from pathlib import Path
import base64,hashlib,io,json,posixpath,re,sys,zipfile
from xml.etree import ElementTree as ET
from urllib.parse import unquote,urlsplit
sha=lambda b:hashlib.sha256(b).hexdigest()
def dump(data):return json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()
def pack(file,route,out,preview=None):
 raw=file.read_bytes()
 if not (0<len(raw)<=50*1024*1024 and route['sourceFormat']=='epub' and sha(raw)==route['sourceSha256'] and re.fullmatch('src-([0-9a-f]{32}|[0-9a-f]{64})',route['bookId']) and route['publicationVersion']>0):raise ValueError('unconfirmed-source')
 z=zipfile.ZipFile(io.BytesIO(raw))
 names=set(z.namelist())
 if len(names)!=len(z.infolist()) or sum(i.file_size for i in z.infolist())>120*1024*1024 or any(n.startswith('/') or '\\' in n or '..' in n.split('/') for n in names):raise ValueError('unsafe-epub')
 def resolve(f,s):
  x=urlsplit(s)
  if x.scheme or x.netloc or x.path.startswith('/'):return
  if not x.path:return
  n=posixpath.normpath(posixpath.join(posixpath.dirname(f),unquote(x.path)))
  if n not in names:raise ValueError(('asset-unavailable',n))
  return n
 def xml(b):
  if re.search(br'<!ENTITY',b,re.I):raise ValueError('entities')
  return ET.fromstring(b)
 opf=xml(z.read('META-INF/container.xml')).find('.//{*}rootfile').attrib['full-path']
 package=z.read(opf)
 tree=xml(package)
 items={x.get('id'):resolve(opf,x.get('href')) for x in tree.findall('.//{*}manifest/{*}item')}
 refs=[x.get('idref') for x in tree.findall('.//{*}spine/{*}itemref')]
 if not 1<=len(refs)<=20000 or len(set(refs))!=len(refs):raise ValueError('spine')
 paths=[items[x] for x in refs]
 if not all(p and p.endswith(('.html','.xhtml','.htm')) for p in paths):raise ValueError('not-html')
 from compact_display import display_assets
 convert=display_assets(names,tree,items,preview)
 assetMap={}
 report=[]
 dest=io.BytesIO()
 m=dict(contract='khizana-epub-pages/1',bookId=route['bookId'],publicationVersion=route['publicationVersion'],sourceSha256=sha(raw),totalPages=len(paths),pages=[])
 for idx,(ref,name) in enumerate(zip(refs,paths)):
  page=z.read(name)
  def dependencies(n):
   if n in assetMap:return assetMap[n]
   b=z.read(n)
   files=set()
   def use(v):
    k=resolve(n,v)
    if k and k not in paths:files.add(k)
   for x in re.findall(r'url\(\s*["\']?([^"\')]+)',b.decode('utf-8')):use(x.strip())
   if n.endswith('.css'):
    for x in re.findall(r'@import\s+["\']([^"\']+)',b.decode('utf-8')):use(x)
   else:
    for x in xml(b).iter():
     typ=x.tag.split('}')[-1].lower()
     if typ in ('link','img','image','source'):
      for k in ('src','href','{http://www.w3.org/1999/xlink}href'):
       if x.get(k):use(x.get(k))
   assetMap[n]=files
   return files
  pending=list(dependencies(name))
  deps=set()
  while pending:
   a=pending.pop()
   if a in deps:continue
   deps.add(a)
   if a.endswith('.css'):pending.extend(dependencies(a))
  filtered=re.sub(br'<itemref\b[^>]*/>',lambda match:match[0] if xml(match[0]).get('idref')==ref else b'',package)
  if len(xml(filtered).findall('.//{*}spine/{*}itemref'))!=1:raise ValueError('spine-form')
  leaf=io.BytesIO()
  with zipfile.ZipFile(leaf,'w') as outz:
   def add(n,data):
    info=zipfile.ZipInfo(n,date_time=(2020,1,1,0,0,0));outz.writestr(info,data,zipfile.ZIP_STORED if n=='mimetype' else zipfile.ZIP_DEFLATED)
   add('mimetype',b'application/epub+zip')
   add('META-INF/container.xml',z.read('META-INF/container.xml'))
   if idx==0 and preview and preview['name'] in deps:
    image=preview['name']
    if sha(z.read(image))!=preview['original'] or sha(preview['bytes'])!=preview['derived']:raise ValueError('cover-mismatch')
    href=posixpath.relpath(image,posixpath.dirname(name)).encode()
    jhref=href[:-4]+b'.jpg'
    if posixpath.normpath(posixpath.join(posixpath.dirname(name),jhref.decode())) in names:raise ValueError('cover-name-clash')
    rewritten,nchanged=re.subn(br'''(<(?:[A-Za-z0-9_-]+:)?(?:image|img)\b[^<>]*?(?:\s|:)(?:src|href)\s*=\s*["'])'''+re.escape(href)+br'''(["'])''',lambda m:m[1]+jhref+m[2],page)
    if not nchanged:raise ValueError('cover-source-unknown')
    page=rewritten
    def rewrite_cover_item(item):
     raw_item=item[0]
     if xml(raw_item).get('href')!=href.decode():return raw_item
     marked,n=re.subn(br'''(\shref\s*=\s*["'])'''+re.escape(href)+br'''(["'])''',lambda m:m[1]+jhref+m[2],raw_item)
     marked,types=re.subn(br'''(\smedia-type\s*=\s*["'])image/png(["'])''',lambda m:m[1]+b'image/jpeg'+m[2],marked)
     if n!=1 or types!=1:raise ValueError('cover-format')
     return marked
    filtered=re.sub(br'<item\b[^>]*/>',rewrite_cover_item,filtered)
    if sum(node.get('href')==jhref.decode() and node.get('media-type')=='image/jpeg' for node in xml(filtered).findall('.//{*}manifest/{*}item'))!=1:raise ValueError('cover-reference')
   add(opf,filtered);add(name,page)
   for a in sorted(deps):
    val=z.read(a)
    if idx==0 and preview and a==preview['name'] and sha(val)==preview['original'] and sha(preview['bytes'])==preview['derived']:val=preview['bytes'];a=a[:-4]+'.jpg'
    add(a,convert(a,val))
  buf=leaf.getvalue()
  obj=dict(format='epub-leaf/1',index=idx,chapterPaths=paths,archive=base64.b64encode(buf).decode())
  data=dump(obj)
  if len(data)>9*1024*1024:raise ValueError('page-limit')
  m['pages'].append(dict(offset=dest.tell(),length=len(data),sha256=sha(data)))
  if dest.tell()+len(data)>9*1024*1024:raise ValueError('display-limit')
  dest.write(data)
  report.append(dict(index=idx,path=name,xhtml=sha(page),assets=sorted(deps),zipBytes=len(buf),bytes=len(data)))
 data=dest.getvalue();m.update(packBytes=len(data),packSha256=sha(data))
 out.mkdir(exist_ok=True)
 (out/'pages.bin').write_bytes(data);(out/'manifest.json').write_bytes(dump(m))
 (out/'integrity.json').write_bytes(dump(dict(book=route,originalBytes=len(raw),pages=report,cover={k:v for k,v in (preview or {}).items() if k!='bytes'},manifest=sha(dump(m)),bytes=len(data))))

