"""Isolated Python bridge. Source bytes arrive over stdin. No paths or keys come from books."""
from pathlib import Path
from io import BytesIO
import contextlib,io,json,sys,hashlib,zipfile,re
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root))
from compact_display import protected_archive
sha=lambda x:hashlib.sha256(x).hexdigest()
class Original:
    def __init__(self,data):
        self.data=data
    def read_bytes(self):
        return self.data
class Out:
    def __init__(self):
        self.data={}
    def mkdir(self,**ignored):
        pass
    def __truediv__(self,key):
        assert key in ('manifest.json','integrity.json','pages.bin') and key not in self.data
        class Asset:
            def write_bytes(_,value):
                self.data[key]=value
        return Asset()

def derive(data,route,pack,preview=None):
    if route.get('sourceSha256')!=sha(data) or route.get('sourceFormat')!='epub':
        raise ValueError('source_mismatch')
    with zipfile.ZipFile(BytesIO(data)) as archive:
        entries=archive.infolist()
        if (len(entries)>12000 or protected_archive(archive.namelist()) or
          any(i.flag_bits&1 or i.file_size>64*1024*1024 for i in entries) or
          sum(i.file_size for i in entries)>120*1024*1024 or archive.read('mimetype')!=b'application/epub+zip'):
            raise ValueError('protected_or_unsupported')
    target=Out()
    with contextlib.redirect_stdout(io.StringIO()):
        pack(Original(data),route,target,preview)
    m=json.loads(target.data['manifest.json'])
    b=target.data['pages.bin']
    if m['packSha256']!=sha(b) or m['packBytes']!=len(b) or len(b)>9437184:
        raise ValueError('pack_mismatch')
    if m['totalPages']!=route['chapters'] or len(m['pages'])!=route['chapters']:
        raise ValueError('page_count_mismatch')
    off=0
    for item in m['pages']:
        end=off+item['length']
        if item['offset']!=off or sha(b[off:end])!=item['sha256']:
            raise ValueError('page_integrity')
        off=end
    if off!=len(b) or len(target.data['manifest.json'])>8388608:
        raise ValueError('manifest_mismatch')
    return target.data

def main():
    route=json.loads(sys.stdin.buffer.readline(4096))
    data=sys.stdin.buffer.read(52428801)
    if not 0<len(data)<=52428800 or sha(data)!=route['sourceSha256']:
        raise ValueError('source_mismatch')
    from trial_packer import pack
    preview=None
    if '--with-cover' in sys.argv:
        import tempfile,site
        if sys.platform=='win32' and sys.prefix==sys.base_prefix:
            sys.path.append(site.getusersitepackages())
        sys.path.insert(0,str(root.parent/'cover-intake129'))
        from intake import cover_preview
        with tempfile.TemporaryDirectory(prefix='tmp-epub-') as work:
            source=Path(work)/'source.epub'
            with source.open('xb') as f:
                f.write(data)
            preview=cover_preview(source,route,audit={})
    results=derive(data,route,pack,preview)
    for name in ('manifest.json','pages.bin'):
        blob=results[name]
        sys.stdout.buffer.write(len(blob).to_bytes(4,'big'))
        sys.stdout.buffer.write(blob)

if __name__=='__main__':
    try:
        main()
    except Exception as exc:
        print(type(exc).__name__,file=sys.stderr)
        raise SystemExit(1)

