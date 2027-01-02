"""Optional JPEG preview for page-format128.display.pack. Read-only and fail-closed."""
from pathlib import Path
from xml.etree import ElementTree as ET
import io, hashlib, posixpath, re, zipfile
from PIL import Image, ImageStat, ImageChops
def _sha(d):return hashlib.sha256(d).hexdigest()
def _xml(b):
    if len(b)>4_000_000 or re.search(br'<!ENTITY',b,re.I):raise ValueError('unsafe-xml')
    return ET.fromstring(b)
def cover_decision(href, alt, declared, width, height, first_count):
    """Conservative recognition. A logo or title mentioning a cover is a page illustration."""
    whole=bool(re.match(r'^\s*(?:(?:صورة|واجهة)\s+)?(?:ال)?غلاف(?:[\s،.:]|$)|^\s*(?:front[ -]?)?cover(?:[ .:]|$)',alt or '',re.I))
    named=bool(re.fullmatch(r'(?:cover|frontcover|cover[_-]image)(?:[-_0-9]*)\.(?:png|jpg|jpeg|webp)',posixpath.basename(href),re.I))
    if first_count>1:return 'multiple-front-images'
    if min(width,height)<160 or height*10<width*11 or height*10>width*22:return 'geometry'
    if whole and first_count==1:return 'full-cover'
    if declared and named and (not alt or whole):return 'full-cover'
    return 'unconfirmed-whole-cover'
def cover_preview(file,route,audit=None):
    """Return a compatible preview dict or None. Never replace a user's file."""
    def skip(reason):
        if audit is not None:audit.update(result=reason)
        return None
    try:
        f=Path(file)
        if f.is_symlink() or not f.is_file() or not 0<f.stat().st_size<=50*1024**2:return skip('source-size')
        if not(route.get('sourceFormat')=='epub' and re.fullmatch('src-(?:[0-9a-f]{32}|[0-9a-f]{64})',route.get('bookId','')) and type(route.get('publicationVersion'))==int and route['publicationVersion']>0):return skip('identity')
        with f.open('rb') as src:
            if hashlib.file_digest(src,'sha256').hexdigest()!=route.get('sourceSha256'):return skip('identity')
            src.seek(0)
            with zipfile.ZipFile(src) as z:
                names=set(z.namelist())
                if len(names)!=len(z.infolist()) or len(names)>12000 or sum(a.file_size for a in z.infolist())>120*1024**2:return skip('unsafe-container')
                if any(n.startswith('/') or '\\' in n or '..' in n.split('/') or n.lower().startswith(('meta-inf/signatures.xml','meta-inf/encryption.xml','_xmlsignatures/')) for n in names) or any(x.flag_bits&1 for x in z.infolist()):return skip('protected')
                def xml(name):
                    if z.getinfo(name).file_size>4_000_000:raise ValueError('xml-limit')
                    return _xml(z.read(name))
                opf=xml('META-INF/container.xml').find('.//{*}rootfile').get('full-path')
                package=xml(opf);manifest=package.findall('.//{*}manifest/{*}item')
                items={i.get('id'):i for i in manifest}
                if len(items)!=len(manifest):return skip('manifest')
                first=items[package.find('.//{*}spine/{*}itemref').get('idref')].get('href')
                if not first or '/' in first or '%' in first:return skip('incompatible-relative-path')
                root=posixpath.dirname(opf);leaf=posixpath.join(root,first);page=xml(leaf)
                declared={i.get('href') for i in manifest if 'cover-image' in i.get('properties','').split()}
                declared.update(items[m.get('content')].get('href') for m in package.findall('.//{*}metadata/{*}meta') if m.get('name','').lower()=='cover')
                explicit={im.get('src') for im in page.findall('.//{*}img') if re.match(r'^\s*(?:(?:صورة|واجهة)\s+)?(?:ال)?غلاف(?:[\s،.:]|$)|^\s*(?:front[ -]?)?cover(?:[ .:]|$)',im.get('alt',''),re.I)}
                if len(declared|explicit)!=1:return skip('ambiguous-or-unknown')
                href=next(iter(declared|explicit))
                if not href or not re.fullmatch(r'[A-Za-z0-9_./-]+\.png',href) or posixpath.normpath(href)!=href or href.startswith(('/','..')):return skip('incompatible-path')
                if sum(im.get('src')==href for im in page.findall('.//{*}img'))!=1:return skip('not-first-image')
                item,=[i for i in manifest if i.get('href')==href]
                if item.get('media-type')!='image/png':return skip('mime')
                n=posixpath.join(root,href)
                if n[:-4]+'.jpg' in names or any(i.get('href')==href[:-4]+'.jpg' for i in manifest):return skip('conflict')
                if z.read(leaf).count(href.encode())!=1 or z.read(opf).count(href.encode())!=1:return skip('unresolved-reference')
                if not any(href.encode() in m and b'image/png' in m for m in re.findall(br'<item\b[^>]*/>',z.read(opf))):return skip('nonliteral-opf')
                if not 8192<=z.getinfo(n).file_size<=64*1024**2:return skip('asset-size')
                b=z.read(n)
        with Image.open(io.BytesIO(b)) as im:
            if im.format!='PNG' or im.mode not in ('RGB','L','P','RGBA','LA','1') or im.info.get('icc_profile') or im.getexif().get(274,1)!=1 or getattr(im,'is_animated',False):return skip('unsupported')
            if max(im.size)>32768 or im.width*im.height>8_500_000:return skip('geometry')
            imgs=page.findall('.//{*}img')
            why=cover_decision(href,imgs[0].get('alt',''),href in declared,im.width,im.height,len(imgs))
            if why!='full-cover':return skip(why)
            if ('A' in im.mode or 'transparency' in im.info) and im.convert('RGBA').getchannel('A').getextrema()!=(255,255):return skip('alpha')
            ref=im.convert('RGB');ref.thumbnail((640,1024),Image.Resampling.LANCZOS,reducing_gap=3)
            for q in (85,92,96):
                out=io.BytesIO()
                ref.save(out,'JPEG',quality=q,optimize=True,subsampling=0)
                result=out.getvalue()
                if len(result)>=len(b)*.97:break
                with Image.open(io.BytesIO(result)) as chk:
                    if chk.format!='JPEG' or chk.size!=ref.size:continue
                    rms=ImageStat.Stat(ImageChops.difference(ref.convert('L'),chk.convert('L'))).rms[0]
                    if rms>4.5 or max(ImageStat.Stat(ImageChops.difference(ref,chk)).rms)>10:continue
                    if audit is not None:audit.update(result='preview',quality=q,lumaRMS=round(rms,3),originalBytes=len(b),derivedBytes=len(result))
                    return dict(name=n,original=_sha(b),derived=_sha(result),width=ref.width,height=ref.height,sourceWidth=im.width,sourceHeight=im.height,bytes=result)
        return skip('original-smaller-or-clearer')
    except (ET.ParseError,AttributeError,KeyError,TypeError,ValueError,zipfile.BadZipFile,RuntimeError,Image.DecompressionBombError,OSError,EOFError,OverflowError,IndexError,SyntaxError):
        return skip('unsafe-or-unsupported')

