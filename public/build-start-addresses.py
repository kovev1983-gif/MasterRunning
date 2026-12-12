"""Build MasterRunning's read-only SQLite search index from regional OpenStreetMap extracts.

Run with uv run --python 3.12 --with osmium python public/build-start-addresses.py
Cache and resulting database stay inside the project. OSM data is licensed under ODbL.
"""
import csv, math, os, re, sqlite3, threading, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import osmium

cache=Path('.cache/map-start-sources')
cache.mkdir(parents=True,exist_ok=True)
regions=[
 ('central_federal_district','moscow','Москва',None),
 ('central_federal_district','moscow_oblast','Московская область',None),
 ('ural_federal_district','tyumen_oblast','Тюменская область',None),
 ('siberian_federal_district','novosibirsk_oblast','Новосибирск',(82.60,54.68,83.40,55.28)),
 ('ural_federal_district','sverdlovsk_oblast','Екатеринбург',(60.18,56.48,61.08,57.15)),
 ('southern_federal_district','krasnodar_krai','Краснодарский край',None),
]
def download(folder,slug):
    dest=cache/(slug+'.pbf')
    if dest.exists():return dest
    url='https://download.openstreetmap.fr/extracts/russia/'+folder+'/'+slug+'-latest.osm.pbf'
    def get(start,end,etag=None):
        req=urllib.request.Request(url,headers={'Range':f'bytes={start}-{end}','User-Agent':'Virgin42-Regional-Address-Builder/1.0 (+https://vergin42.ru/)',**({'If-Range':etag} if etag else {})})
        with urllib.request.urlopen(req,timeout=32) as res:
            cr=res.headers.get('Content-Range','')
            if res.status!=206 or not cr.startswith(f'bytes {start}-{end}/'):raise ValueError('Expected range '+cr)
            data=res.read(end-start+2)
            if len(data)!=end-start+1:raise IOError('Incomplete data')
            return data,int(cr.split('/')[-1]),res.headers.get('ETag')
    for attempt in range(7):
        try:
            _,total,etag=get(0,0);break
        except Exception:
            if attempt==6:raise
            time.sleep(2+attempt)
    parts=cache/(slug+'-parts');parts.mkdir(exist_ok=True)
    step=4*1024*1024
    def block(start):
        end=min(total,start+step)-1
        path=parts/(str(total)+'-'+str(start)+'.part')
        if path.exists() and path.stat().st_size==end-start+1:return path
        for i in range(7):
            try:
                data,size,_=get(start,end,etag)
                if size!=total:raise IOError('Source changed')
                path.write_bytes(data);return path
            except Exception:
                if i==6:raise
                time.sleep(i+1)
    with ThreadPoolExecutor(max_workers=5) as pool,open(str(dest)+'.tmp','wb') as out:
        for part in pool.map(block,range(0,total,step)):out.write(part.read_bytes())
    os.replace(str(dest)+'.tmp',dest);return dest

def norm(s):return ' '.join(re.findall(r'[0-9a-zа-я]+',s.lower().replace('ё','е')))
def extract(src,region,bbox):
    partial=cache/(src.stem+'-places.sqlite'); done=partial.with_suffix('.done')
    if done.exists():return partial
    db=sqlite3.connect(partial)
    db.executescript('PRAGMA journal_mode=OFF; DROP TABLE IF EXISTS places; CREATE TABLE places(label TEXT,area TEXT,terms TEXT,lat INTEGER,lon INTEGER,kind INTEGER);')
    relations={};buf=[]
    def tags(t):return t.get('leisure') in ('park','garden','stadium','sports_centre','track','nature_reserve') or t.get('place') in ('square','city','town','village','suburb') or t.get('tourism') in ('attraction','viewpoint')
    for r in osmium.FileProcessor(str(src),osmium.osm.RELATION).with_filter(osmium.filter.KeyFilter('leisure','place','tourism')):
        n=r.tags.get('name:ru') or r.tags.get('name')
        if n and tags(r.tags):
            outer=next((m.ref for m in r.members if m.type=='w' and m.role in ('outer','')),None)
            if outer:relations[outer]=(n,' '.join(filter(None,[r.tags.get('alt_name'),r.tags.get('short_name'),r.tags.get('official_name')])))
    def add(label,area,more,lat,lon,kind):
        if not label or len(label)>180:return
        if bbox and not(bbox[0]<=lon<=bbox[2] and bbox[1]<=lat<=bbox[3]):return
        buf.append((label,area,norm(' '.join([label,area,region,more])),round(lat*1e5),round(lon*1e5),kind))
        if len(buf)>=4000:db.executemany('INSERT INTO places VALUES(?,?,?,?,?,?)',buf);buf.clear()
    # The location handler runs before the object filter, so ways retain their real geometry.
    filt=osmium.filter.KeyFilter('addr:housenumber','name','name:ru','leisure','landuse','place','building','boundary','highway','natural')
    proc=osmium.FileProcessor(str(src),osmium.osm.NODE|osmium.osm.WAY).with_locations('sparse_mem_array').with_filter(filt)
    for o in proc:
        t=o.tags;house=t.get('addr:housenumber');street=t.get('addr:street') or t.get('addr:place')
        name=t.get('name:ru') or t.get('name'); rel=relations.get(o.id) if o.is_way() else None
        road=name and t.get('highway');poi=name and tags(t)
        if not ((house and street) or road or poi or rel):continue
        try:
            loc=o.location if o.is_node() else o.nodes[len(o.nodes)//2].location
            if not loc.valid():continue
            lat,lon=loc.lat,loc.lon
        except (RuntimeError,IndexError):continue
        city=t.get('addr:city') or region
        if house and street:add(street+', '+house,city,'',lat,lon,1)
        if name and (poi or road):add(name,city,' '.join(filter(None,[t.get('short_name'),t.get('alt_name')])),lat,lon,0 if poi else 2)
        if rel:add(rel[0],city,rel[1],lat,lon,0)
    db.executemany('INSERT INTO places VALUES(?,?,?,?,?,?)',buf);db.commit();db.close();done.touch()
    return partial

def build():
    parts=[]
    # Download the next file while extracting the current region.
    with ThreadPoolExecutor(max_workers=1) as loader:
        future=loader.submit(download,*regions[0][:2])
        for i,(_folder,slug,region,bbox) in enumerate(regions):
            src=future.result()
            if i+1<len(regions):future=loader.submit(download,*regions[i+1][:2])
            print('Indexing',slug,flush=True);parts.append(extract(src,region,bbox))
    out=Path('server/data/start-places.sqlite');out.parent.mkdir(exist_ok=True)
    tmp=out.with_suffix('.building');tmp.unlink(missing_ok=True)
    db=sqlite3.connect(tmp);db.executescript("""PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
      CREATE TABLE places(label TEXT,area TEXT,lat INTEGER,lon INTEGER,kind INTEGER);
      CREATE VIRTUAL TABLE idx USING fts5(terms,content='', tokenize='unicode61');""")
    for f in parts:
        part=sqlite3.connect(f)
        # Collapse adjacent street fragments with the same name; keep distinct numbered houses.
        cur=part.execute('SELECT label,area,terms,lat,lon,kind FROM places GROUP BY label,area,kind,CAST(lat/(CASE kind WHEN 1 THEN 20 ELSE 1600 END) AS INTEGER),CAST(lon/(CASE kind WHEN 1 THEN 30 ELSE 2400 END) AS INTEGER)')
        for label,area,terms,lat,lon,kind in cur:
            n=db.execute('INSERT INTO places VALUES(?,?,?,?,?)',(label,area,lat,lon,kind)).lastrowid
            db.execute('INSERT INTO idx(rowid,terms) VALUES(?,?)',(n,terms))
        db.commit();part.close()
    db.execute("INSERT INTO idx(idx) VALUES('optimize')");db.commit();n=db.execute('SELECT COUNT(*) FROM places').fetchone()[0];db.close()
    if n<10000:raise ValueError('Incomplete regional index')
    os.replace(tmp,out);print('Regional start places:',n,'bytes:',out.stat().st_size,flush=True)
if __name__=='__main__':build()
