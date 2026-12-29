"""Read only the locally supplied PDF. Never POST book pages to an OCR service."""
import sys,json,re,unicodedata
import cv2,numpy as np,pymupdf as pdf
cv2.setNumThreads(1)
def crops(page,extra=False,detail=False):
 z=min(1512/page.rect.width,2390/page.rect.height) if detail else min(1040/page.rect.width,1690/page.rect.height)
 p=page.get_pixmap(matrix=pdf.Matrix(z,z),colorspace=pdf.csGRAY,alpha=False)
 a=np.frombuffer(p.samples_mv,dtype=np.uint8).reshape(p.height,p.width)
 h,w=a.shape;a=a[int(h*.06):int(h*.94),int(w*.07):int(w*.93)]
 mask=cv2.threshold(a,0,1,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)[1]
 mask[:,mask.mean(axis=0)>.45]=0
 bars=(mask.sum(axis=1)>max(4,w*.008)).astype(np.uint8)
 bars=cv2.dilate(bars,np.ones((4,1),np.uint8)).reshape(-1)
 starts,ends=np.where(np.diff(np.r_[0,bars.astype(np.int32),0])>0)[0],np.where(np.diff(np.r_[0,bars.astype(np.int32),0])<0)[0]
 ranks=[]
 for x,y in zip(starts,ends):
  if y-x<(12 if detail else 9) or y-x>(110 if detail else 74):continue
  val=mask[x:y].sum()
  if val>w*.45 and val<.46*w*(y-x):ranks.append((x,y,val))
 if not ranks:return []
 def score(t,v):return t[2]**.5/(1+abs(t[0]/h-v)*4+abs((t[1]-t[0])-med)/med*.65)
 med=np.median([t[1]-t[0] for t in ranks])
 out=[]
 for v in ([.09,.18,.26,.35,.44,.53,.62,.72,.85,.93] if detail else [.14,.31,.39,.58,.81,.89] if extra else [.21,.49,.70]):
  if not ranks:break
  t=max(ranks,key=lambda t:score(t,v));x,y,_=t;ranks.remove(t)
  out.append((x,a[max(0,x-(3 if detail else 2)):y+(3 if detail else 2)].copy()))
 return [b for _,b in sorted(out)]

def body_lines(page):
 # Segment the body in physical order, including titles with more whitespace.
 z=min(1350/page.rect.width,2080/page.rect.height)
 p=page.get_pixmap(matrix=pdf.Matrix(z,z),colorspace=pdf.csGRAY,alpha=False)
 a=np.frombuffer(p.samples_mv,dtype=np.uint8).reshape(p.height,p.width)
 h,w=a.shape
 a=a[int(.043*h):int(.955*h),int(.054*w):int(.946*w)]
 h,w=a.shape
 mask=cv2.threshold(a,0,1,cv2.THRESH_BINARY_INV+cv2.THRESH_OTSU)[1]
 mask[:,mask.mean(axis=0)>.36]=0
 hist=mask.sum(axis=1)
 # Find a compact core of each line, then grow to include dots and diacritics.
 core=(hist>=max(6,w*.021)).astype(np.uint8)
 core=cv2.morphologyEx(core,cv2.MORPH_CLOSE,np.ones((6,1),np.uint8)).reshape(-1)
 spans=[]
 for l,r in zip(np.flatnonzero(np.diff(np.r_[0,core.astype(np.int32),0])>0),np.flatnonzero(np.diff(np.r_[0,core.astype(np.int32),0])<0)):
  if r-l<7 or r-l>118 or hist[l:r].sum()<w*.24 or hist[l:r].max()>.90*w:continue
  if spans and l-spans[-1][1]<=13 and (r-l<12 or spans[-1][1]-spans[-1][0]<12):
   spans[-1]=(spans[-1][0],r)
  else:spans.append((l,r))
 out=[]
 for k,(l,r) in enumerate(spans[:38]):
  top=max(l-10,(spans[k-1][1]+l)//2 if k else 0)
  end=min(r+9,(spans[k+1][0]+r)//2 if k+1<len(spans) else h)
  x=np.flatnonzero(mask[l:r].sum(axis=0)>1)
  if not len(x) or end-top<12:continue
  out.append(a[top:end,max(x[0]-9,0):min(x[-1]+10,w)].copy())
 return out

_fold=str.maketrans('آأإٱئىةؤ','ااااييهو')
def letters(s):
 return re.sub('[^ء-غف-ي]','',unicodedata.normalize('NFKC',s).translate(_fold))

def supported_layer(native,reference):
 # A PDF may have a font-specific character map which decodes to scrambled Arabic.
 # Check independent interior windows, ignoring running titles and page numbers.
 s=letters(native)
 if len(s)<80:return False
 if reference is None:return True
 found=set()
 for part in range(1,10):
  pos=(len(s)-13)*part//10
  key=s[pos:pos+13]
  if len(set(key))>=5 and key in reference:
   found.add(key)
   if len(found)>=3:return True
 return False

def main(source,output,selection=None,mode=None,reference_path=None):
 reference=None
 if reference_path:
  with open(reference_path,encoding='utf8') as source_text:reference=letters(source_text.read())
 if selection=="-":selection=None
 if mode=="all":mode=None
 if mode not in (None,"detail","body","primary"):raise ValueError("invalid_ocr_mode")
 reader=None
 with pdf.open(source,filetype="pdf") as book,open(output,'x',encoding='utf8') as out:
  if book.needs_pass or len(book)>50000:raise ValueError("pdf_bounds")
  pages=range(len(book))
  if selection:
   with open(selection,encoding='utf8') as inp:pages=json.load(inp)
   if mode=='primary':
    if not isinstance(pages,list) or len(pages)!=2 or any(type(i)!=int for i in pages):raise ValueError("invalid_range")
    start,count=pages
    if not (0<=start<len(book) and 1<=count<=256):raise ValueError("invalid_range")
    out.write(json.dumps(len(book))+'\n')
    pages=range(start,min(start+count,len(book)))
    selection=None # Same native-text and sampling rules as an unchunked first pass.
   elif not isinstance(pages,list) or len(pages)>len(book) or any(type(i)!=int or i<0 or i>=len(book) for i in pages) or len(set(pages))!=len(pages):raise ValueError("invalid_selection")
  size=1 if mode=="body" else 4
  for n in range(0,len(pages),size):
   batch=[]
   for i in pages[n:n+size]:
    p=book[i]
    if mode=="body":
     batch.append(([],body_lines(p)))
     continue
    native=p.get_text('text',sort=True)
    usable=not selection and supported_layer(native,reference)
    batch.append((native.splitlines() if usable else [],[] if usable else crops(p,bool(selection) or len(native)>=80,mode=="detail")))
   pictures=[img for _,imgs in batch for img in imgs]
   if pictures and reader is None:
    from waraqa.ocr import Waraqa
    reader=Waraqa.from_hub(threads=2,lines=None)
   seq=iter(reader.read_many(pictures,crop=True,split=False) if pictures else [])
   for text,lines in batch:
    out.write(json.dumps(text or [next(seq) for _ in lines],ensure_ascii=False)+'\n')
   if n%32==0:pdf.TOOLS.store_shrink(100)

# Only a full-page, first-section image is a candidate. Do not infer a cover
# from an empty text page, an author logo, a running header or a page number.
def same_cover(docx,pdf_path):
 from zipfile import ZipFile
 from xml.etree import ElementTree as ET
 def part(z,name,limit):
  item=z.getinfo(name)
  if item.file_size>limit or item.flag_bits&1:raise ValueError('cover_part')
  return z.read(item)
 def xml(data):
  if b'<!' in data or b'\0' in data:raise ValueError('cover_xml')
  return ET.fromstring(data)
 w='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
 wp='{http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing}'
 a='{http://schemas.openxmlformats.org/drawingml/2006/main}'
 rel='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
 with ZipFile(docx) as z:
  if len(z.infolist())!=len(set(z.namelist())):return False
  doc=xml(part(z,'word/document.xml',16777216))
  first=[]
  for para in doc.find(w+'body'):
   if para.tag!=w+'p' or len(first)>=16:return False
   if any((v.text or '').strip() for v in para.iter(w+'t')):return False
   if any(next(para.iter(w+k),None) is not None for k in ('br','object','pict','lastRenderedPageBreak','fldSimple')):return False
   first.extend(para.iter(w+'drawing'))
   section=para.find(w+'pPr/'+w+'sectPr')
   if section is not None:break
  else:return False
  kind=section.find(w+'type')
  if kind is not None and kind.get(w+'val')!='nextPage':return False
  if len(first)!=1:return False
  draw=first[0]
  extent=draw.find('.//'+wp+'extent')
  size=section.find(w+'pgSz')
  if extent is None or size is None:return False
  for key,axis in [('w','cx'),('h','cy')]:
   if not .85<=int(extent.get(axis))/(635*int(size.get(w+key)))<=1.1:return False
  blips=list(draw.iter(a+'blip'))
  if len(blips)!=1 or blips[0].get(rel+'link'):return False
  identifier=blips[0].get(rel+'embed')
  links=xml(part(z,'word/_rels/document.xml.rels',2097152))
  targets=[l.get('Target','') for l in links if identifier and l.get('Id')==identifier and l.get('Type','').endswith('/image') and l.get('TargetMode','Internal')=='Internal']
  if len(targets)!=1 or not re.fullmatch(r'media/[^/\\:]+\.(jpg|jpeg|png)',targets[0],re.I):return False
  data=part(z,'word/'+targets[0],12582912)
 with pdf.open(pdf_path,filetype='pdf')as book:
  first=book[0]
  if first.rotation or first.get_text().strip() or first.get_drawings():return False
  images=first.get_image_info(xrefs=True)
  if len(images)!=1:return False
  info=images[0];rect=first.rect
  if not info['xref'] or (pdf.Rect(info['bbox'])&rect).get_area()<rect.get_area()*.85:return False
  from PIL import Image
  from io import BytesIO
  if not 90000<=info['width']*info['height']<=12000000:return False
  with Image.open(BytesIO(data),formats=['JPEG','PNG']) as image:
   if image.size!=(info['width'],info['height']) or getattr(image,'is_animated',False):return False
  source=pdf.Pixmap(data)
  scan=pdf.Pixmap(book,info['xref'])
  if source.n!=scan.n or source.alpha or scan.alpha or source.samples_mv!=scan.samples_mv:return False
  # Do not match empty paper, a flat placeholder or a nearly invisible background.
  sample=np.frombuffer(source.samples_mv,dtype=np.uint8).reshape(source.height,source.width,source.n)
  grid=sample[::max(1,source.height//128),::max(1,source.width//128)]
  return bool(grid.std(axis=(0,1)).max()>8)

def cover_probe(docx,scan,out):
 from xml.etree.ElementTree import ParseError
 from zipfile import BadZipFile
 try:matched=same_cover(docx,scan)
 except (ParseError,BadZipFile,OSError,KeyError,ValueError,TypeError,RuntimeError,AttributeError,ZeroDivisionError,IndexError):matched=False
 with open(out,'x',encoding='ascii')as f:json.dump(matched,f)

def epub_images113(source,scan,requested,out):
 """Compare full-page illustrations only. Never extract or follow EPUB paths."""
 from zipfile import ZipFile
 from PIL import Image
 from io import BytesIO
 with open(requested,'r',encoding='utf8') as f:request=json.load(f)
 matched=[]
 with ZipFile(source) as z,pdf.open(scan,filetype='pdf') as book:
  entries=z.infolist()
  if (book.is_pdf and not book.needs_pass and len(book)==request['count']
      and len(entries)<=10000 and len({i.filename for i in entries})==len(entries)
      and sum(i.file_size for i in entries)<=120*1024*1024):
   def frame(page):
    factor=512/max(page.rect.width,page.rect.height)
    pix=page.get_pixmap(matrix=pdf.Matrix(factor,factor),colorspace=pdf.csGRAY,alpha=False)
    return np.frombuffer(pix.samples_mv,dtype=np.uint8).reshape(pix.height,pix.width).copy()
   def score(a,b):
    b=cv2.resize(b,(a.shape[1],a.shape[0]),interpolation=cv2.INTER_AREA)
    if min(a.std(),b.std())<8:return 0
    u,v=[cv2.GaussianBlur(x,(5,5),1.3).astype('float32') for x in (a,b)]
    if np.mean(np.abs(u-v))>8:return 0
    return float(cv2.matchTemplate(u,v,cv2.TM_CCOEFF_NORMED)[0,0])
   # An image in the ZIP is not evidence unless this very chapter uses it.
   # Resolve only the two fixed paths emitted by our exporter, never a URL.
   def uses_leaf(n,suffix):
    from xml.etree import ElementTree as ET
    def body(file):
     entry=z.NameToInfo.get('EPUB/'+file)
     if not entry or not 0<entry.file_size<=2097152:return ()
     try:
      text=z.read(entry).decode('utf-8-sig')
      if '<!ENTITY' in text or '<![' in text:return ()
      root=ET.fromstring(text)
     except (UnicodeError,ET.ParseError,ValueError):return ()
     for child in root:
      if child.tag in ('body','{http://www.w3.org/1999/xhtml}body'):return tuple(child.iter())
     return ()
    def has_image(nodes):
     return any(x.tag in ('img','{http://www.w3.org/1999/xhtml}img') and
                x.get('src')=='img/'+str(n)+suffix+'.jpg' for x in nodes)
    chapter=body('p'+str(n)+'.xhtml')
    if has_image(chapter):return True
    target='s'+str(n)+'.xhtml'
    linked=any(x.tag in ('a','{http://www.w3.org/1999/xhtml}a') and x.get('href')==target for x in chapter)
    return linked and has_image(body(target))
   def tight(a):
    # Remove only the white margin. Require ink spanning most of both axes.
    x,y,w,h=cv2.boundingRect((a<180).astype(np.uint8))
    if w<.60*a.shape[1] or h<.65*a.shape[0]:return None
    return a[y:y+h,x:x+w]
   def title_score(a,b):
    u,v=tight(a),tight(b)
    if u is None or v is None or abs(u.shape[1]*v.shape[0]/(u.shape[0]*v.shape[1])-1)>.02:return 0
    return score(u,v)
   full=request.get('fullProof') is True
   if full and len(book)>8:raise ValueError('invalid_visual_bounds')
   blank=set(request.get('blank',[]))
   for i in request['indices']:
    if i<0 or i>=len(book):continue
    prefix='EPUB/img/'+str(i+1)
    suffix='' if prefix+'.jpg' in z.NameToInfo else 'a0'
    if full and suffix:continue
    name=prefix+suffix+'.jpg'
    if name not in z.NameToInfo or not uses_leaf(i+1,suffix):continue
    info=z.getinfo(name)
    if not 0<info.file_size<=12582912:continue
    with Image.open(BytesIO(z.read(info)),formats=['JPEG']) as im:
     if not 90000<=im.width*im.height<=12000000:continue
     a=frame(book[i])
     if not suffix and abs((im.width/im.height)/(a.shape[1]/a.shape[0])-1)>.015:continue
     if not suffix and i in blank and a.min()==255 and all(lo==255 for lo,_ in im.convert('RGB').getextrema()):
      page=book[i]
      scale=min(im.width/page.rect.width,im.height/page.rect.height)
      if 1<=scale<=6:
       pix=page.get_pixmap(matrix=pdf.Matrix(scale,scale),colorspace=pdf.csRGB,alpha=False)
       if abs(pix.width-im.width)<=1 and abs(pix.height-im.height)<=1 and np.frombuffer(pix.samples_mv,dtype=np.uint8).min()==255:
        matched.append(i)
      continue
     b=np.array(im.convert('L'))
    measure=title_score if suffix else score
    if not measure(a,b)>=.97:continue
    others=range(len(book)) if full else (i-1,i+1)
    if any(measure(frame(book[j]),b)>.94 for j in others if j!=i and 0<=j<len(book)):continue
    matched.append(i)
 with open(out,'w',encoding='utf8') as result:json.dump(matched,result)

if __name__=='__main__':
 if sys.argv[1:2]==['--epub-images']:epub_images113(*sys.argv[2:])
 elif sys.argv[1:2]==['--cover']:cover_probe(*sys.argv[2:])
 else:main(*sys.argv[1:])
