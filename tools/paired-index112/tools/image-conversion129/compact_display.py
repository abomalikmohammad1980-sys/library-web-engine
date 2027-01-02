"""Lossless processing of derived reader assets only. No source writes or format changes."""
from base64 import b64decode, b64encode
from html.parser import HTMLParser
import re
from struct import pack, unpack
import zlib

PNG = b'\x89PNG\r\n\x1a\n'
MAX_BYTES = 64 * 1024 * 1024
MAX_TOTAL = 250 * 1024 * 1024
MAX_FILES = 12000
MAX_PIXELS = 40_000_000
MAX_SIDE = 32768

def protected_archive(names):
    return any(n.lower().replace('\\', '/').lstrip('/').startswith(('_xmlsignatures/', 'meta-inf/signatures.xml', 'meta-inf/encryption.xml')) for n in names)

def cover_paths(tree, items, preview=None):
    covers = {items.get(e.get('id')) for e in tree.findall('.//{*}manifest/{*}item')
              if 'cover-image' in e.get('properties', '').split()}
    covers.update(items.get(e.get('content')) for e in tree.findall('.//{*}metadata/{*}meta')
                  if e.get('name','').lower() == 'cover')
    covers.update(a for a in items.values() if a and
                  re.search(r'(?:^|/)(?:cover|frontcover|cover[-_]image)(?:[-_0-9]*)\.[^/]+$',a,re.I))
    if preview:
        covers.add(preview['name'])
    return covers - {None}

def _deflated_size(data):
    # Same raw DEFLATE and default compression as zipfile.ZipFile.
    c = zlib.compressobj(zlib.Z_DEFAULT_COMPRESSION,zlib.DEFLATED,-15)
    return len(c.compress(data)) + len(c.flush())

def _inflate(packed,limit):
    c = zlib.decompressobj()
    raw = c.decompress(packed, limit + 1)
    if len(raw) > limit or not c.eof or c.unused_data or c.unconsumed_tail:
        raise ValueError('stream')
    return raw

def _repack(packed,limit):
    raw = _inflate(packed,limit)
    new = zlib.compress(raw,9)
    if len(new) >= len(packed):
        return raw, None
    if new[-4:] != packed[-4:] or _inflate(new,limit) != raw:
        raise ValueError('data-changed')
    return raw, new

def _png(data):
    if not data.startswith(PNG):
        raise ValueError('signature')
    pos, start, end = 8, None, None
    pieces = []
    while pos+12 <= len(data):
        size, tag = unpack('>I4s',data[pos:pos+8])
        next_pos = pos + size + 12
        if next_pos > len(data) or zlib.crc32(data[pos+4:next_pos-4]) != int.from_bytes(data[next_pos-4:next_pos],'big'):
            raise ValueError('chunk-crc')
        if tag in (b'acTL',b'fcTL',b'fdAT'):
            raise ValueError('animated')
        if pos == 8:
            if tag != b'IHDR' or size != 13:
                raise ValueError('header')
            w,h,depth,color,compression,filtering,interlace=unpack('>IIBBBBB',data[16:29])
            depths = {0:(1,2,4,8,16),2:(8,16),3:(1,2,4,8),4:(8,16),6:(8,16)}
            if (depth not in depths.get(color,()) or compression or filtering or interlace
                    or not (0 < w <= MAX_SIDE and 0 < h <= MAX_SIDE) or w*h > MAX_PIXELS):
                raise ValueError('unsupported-header')
            row = 1 + (w*depth*{0:1,2:3,3:1,4:2,6:4}[color]+7)//8
            expected = h*row
            if expected > MAX_BYTES:
                raise ValueError('decoded-limit')
        elif tag == b'IHDR':
            raise ValueError('duplicate-ihdr')
        elif tag == b'IDAT':
            if start is None:
                start = pos
            elif pos != end:
                raise ValueError('noncontiguous')
            if len(pieces) >= 65536:
                raise ValueError('chunk-limit')
            pieces.append(data[pos+8:next_pos-4])
            end = next_pos
        elif tag == b'IEND':
            if size or next_pos != len(data) or start is None:
                raise ValueError('end')
            raw, new = _repack(b''.join(pieces),expected)
            if len(raw) != expected or any(raw[i] > 4 for i in range(0,expected,row)):
                raise ValueError('scanlines')
            if not new:
                return data
            return data[:start] + pack('>I',len(new)) + b'IDAT' + new + pack('>I',zlib.crc32(b'IDAT'+new)) + data[end:]
        elif tag not in (b'PLTE',) and not tag[0] & 32:
            raise ValueError('unknown-critical')
        pos = next_pos
    raise ValueError('missing-iend')

def _record(audit,name,reason,before,after):
    if audit is not None:
        audit.append(dict(name=name,reason=reason,before=len(before),after=len(after)))
    return after

def compact_image(name,data,*,cover=False,protected=False,audit=None,zipped=True):
    """PNG in EPUB/Word/HTML derivatives. Return original bytes on any unsupported input."""
    result = data
    if cover or protected:
        reason = 'cover' if cover else 'protected'
    elif not name.lower().endswith('.png'):
        reason = 'pass-through'
    elif len(data) < 128 or len(data) > MAX_BYTES:
        reason = 'size'
    else:
        try:
            trial = _png(data)
            if len(trial) >= len(data):
                reason = 'unchanged'
            elif zipped and _deflated_size(trial) >= _deflated_size(data):
                reason = 'zip-not-smaller'
            else:
                reason,result = 'repacked',trial
        except (ValueError,zlib.error):
            reason = 'unsupported-or-damaged'
    return _record(audit,name,reason,data,result)

def compact_flate_image(data, *, image_stream, filter_name, protected, audit=None):
    """Call only for already extracted display image streams with a single FlateDecode filter."""
    result,reason = data,'pass-through'
    if image_stream and not protected and filter_name == '/FlateDecode' and 128 <= len(data) <= MAX_BYTES:
        try:
            _,trial = _repack(data,MAX_BYTES)
            if trial:
                result,reason = trial,'repacked'
        except (ValueError,zlib.error):
            reason = 'unsupported-or-damaged'
    return _record(audit,'/Image',reason,data,result)

class _Inline(HTMLParser):
    def __init__(self,raw):
        super().__init__(convert_charrefs=False)
        self.changes=[]
        self.lines=[0]+[m.end() for m in re.finditer(b'\n',raw)]
        self.blocked=[]
    def handle_endtag(self,tag):
        if self.blocked and self.blocked[-1]==tag:
            self.blocked.pop()
    def handle_starttag(self,tag,attrs):
        if tag in {'script','style','textarea','title','template','noscript','xmp','plaintext'}:
            self.blocked.append(tag)
        if self.blocked or tag != 'img' or sum(k=='src' for k,v in attrs) != 1:
            return
        src = dict(attrs)['src']
        if not src or not src.lower().startswith('data:image/png;base64,'):
            return
        text = self.get_starttag_text()
        if text.count(src)!=1 or not re.search(r"""\ssrc\s*=\s*["']data:image/png;base64,""",text,re.I):
            return
        start, col = self.getpos()
        pos = self.lines[start-1]+col+text.index(src)+22
        encoded = src[22:].encode('latin1')
        try:
            data=b64decode(encoded,validate=True)
        except ValueError:
            return
        new=compact_image('inline.png',data,zipped=False)
        if len(new)<len(data):
            self.changes.append((pos,encoded,b64encode(new)))

def compact_html(data,*,protected=False,cover=False,zipped=False,audit=None):
    """Change only embedded PNG payloads of quoted IMG src attributes. No URL fetching."""
    if protected or cover or len(data)>MAX_BYTES or b'data:image/png;base64,' not in data.lower():
        return data
    try:
        parser=_Inline(data)
        parser.feed(data.decode('latin1'))
        parser.close()
        parts=[]
        prev=0
        for pos,old,new in parser.changes:
            if pos<prev or data[pos:pos+len(old)]!=old:
                return data
            parts.extend((data[prev:pos],new))
            prev=pos+len(old)
        if not parts:
            return data
        trial=b''.join(parts+[data[prev:]])
        if len(trial)>=len(data) or zipped and _deflated_size(trial)>=_deflated_size(data):
            return data
        return _record(audit,'inline HTML','repacked',data,trial)
    except (ValueError,AssertionError):
        return data

def display_assets(names,tree,items,preview=None,*,audit=None):
    """Create once per already validated EPUB or HTML archive. Pass each derived asset before writing."""
    protected=len(names)>MAX_FILES or protected_archive(names)
    covers=cover_paths(tree,items,preview)
    def convert(name,data):
        if name.lower().endswith(('.xhtml','.html','.htm')):
            return compact_html(data,protected=protected,cover=name in covers,zipped=True,audit=audit)
        if not name.lower().endswith(('.png','.jpg','.jpeg','.gif','.webp','.bmp','.svg')):
            return data
        return compact_image(name,data,cover=name in covers,protected=protected,audit=audit)
    return convert

