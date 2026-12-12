"""Add a local spatial index and named park polygons to MasterRunning's OSM address book.

Run build-start-addresses.py first. Then run this file with the same Python/osmium.
The six extracts are reused. The old database remains available until the new one is ready.
"""
import json, os, shutil, sqlite3, tempfile
from pathlib import Path
import osmium as osm

TAGS = [('leisure','park'),('leisure','garden'),('landuse','recreation_ground')]
REGIONS = [('moscow','Москва',None),('moscow_oblast','Московская область',None),
           ('tyumen_oblast','Тюменская область',None),('novosibirsk_oblast','Новосибирск',(82.60,54.68,83.40,55.28)),
           ('sverdlovsk_oblast','Екатеринбург',(60.18,56.48,61.08,57.15)),('krasnodar_krai','Краснодарский край',None)]

def build():
    dest=Path('server/data/start-places.sqlite')
    with tempfile.TemporaryDirectory(dir='.cache') as temp:
        work=Path(temp)/'places.sqlite'
        shutil.copyfile(dest,work)
        db=sqlite3.connect(work)
        try:
            db.executescript("""PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF;
              CREATE INDEX IF NOT EXISTS places_grid ON places(CAST(lat/1000 AS INTEGER),CAST(lon/1000 AS INTEGER));
              DROP TABLE IF EXISTS parks; DROP TABLE IF EXISTS park_bounds;
              CREATE TABLE parks(id INTEGER PRIMARY KEY, source TEXT, part INTEGER, label TEXT, area TEXT, rings TEXT, UNIQUE(source,part));
              CREATE VIRTUAL TABLE park_bounds USING rtree_i32(id,west,east,south,north);""")
            factory=osm.geom.GeoJSONFactory()
            for slug,region,box in REGIONS:
                src=Path('.cache/map-start-sources')/(slug+'.pbf')
                proc=(osm.FileProcessor(str(src)).with_locations('sparse_mem_array')
                      .with_areas(osm.filter.TagFilter(*TAGS)).with_filter(osm.filter.EntityFilter(osm.osm.AREA))
                      .with_filter(osm.filter.TagFilter(*TAGS)))
                count=0
                for a in proc:
                    name=a.tags.get('short_name:ru') or a.tags.get('short_name') or a.tags.get('name:ru') or a.tags.get('name')
                    if not name:continue
                    try: polys=json.loads(factory.create_multipolygon(a))['coordinates']
                    except (RuntimeError, ValueError):continue
                    source=('w' if a.from_way() else 'r')+str(a.orig_id())
                    for part,poly in enumerate(polys):
                        if not poly or len(poly[0])<4:continue
                        w=min(x for x,y in poly[0]);e=max(x for x,y in poly[0]);s=min(y for x,y in poly[0]);n=max(y for x,y in poly[0])
                        if box and (w>box[2] or e<box[0] or n<box[1] or s>box[3]):continue
                        rings=[[[round(x*1e5),round(y*1e5)] for x,y in ring] for ring in poly]
                        c=db.execute('INSERT OR IGNORE INTO parks(source,part,label,area,rings) VALUES(?,?,?,?,?)',(source,part,name,a.tags.get('addr:city') or region,json.dumps(rings,separators=(',',':'))))
                        if c.rowcount:
                            db.execute('INSERT INTO park_bounds VALUES(?,?,?,?,?)',(c.lastrowid,round(w*1e5),round(e*1e5),round(s*1e5),round(n*1e5)));count+=1
                db.commit();print(slug,count,flush=True)
            parks=db.execute('SELECT count(*) FROM parks').fetchone()[0]
            assert parks>100 and db.execute('PRAGMA quick_check').fetchone()[0]=='ok'
            db.execute('PRAGMA user_version=1'); db.commit()
        finally:db.close()
        os.replace(work,dest)
        print('Ready:',parks,'park polygons;',dest.stat().st_size,'bytes',flush=True)
if __name__=='__main__':build()
