import L from 'leaflet';
import Point from '@mapbox/point-geometry';
import {namedFlavor} from '@protomaps/basemaps';
import {Labelers,PmtilesSource,TileCache,View,labelRules,paintRules,paint,toIndex,type PreparedTile} from 'protomaps-leaflet';
import {FetchSource,PMTiles} from 'pmtiles';

export type BaseMode='local'|'world'|'satellite';
export const archivePath='/maps/regions-20261206.pmtiles';
export const overviewPath='/maps/world-20261206-z5.pmtiles';
const osmCredit='<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a> · Protomaps';
const flavor=namedFlavor('light'),rules=paintRules(flavor),labels=labelRules(flavor,'ru');
const worldwide='https://tile.openstreetmap.org';
const satellite='https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8';
class TimedSource extends FetchSource{
  async getBytes(offset:number,length:number,signal?:AbortSignal,etag?:string){
    const ctrl=new AbortController(),abort=()=>ctrl.abort(),timeout=setTimeout(abort,7500);
    signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();
    try{return await super.getBytes(offset,length,ctrl.signal,etag)}
    finally{clearTimeout(timeout);signal?.removeEventListener('abort',abort)}
  }
}
function sourceView(path:string,max:number){
  let archive=new PMTiles(new TimedSource(new URL(path,location.origin).href));
  return new View(new TileCache({async get(c,size){
    const a=archive;
    // The renderer only calls getZxy; its bundled PMTiles v3 declares a different cache type.
    const reader:Pick<PMTiles,'getZxy'>=a;
    try{return await new PmtilesSource(reader as ConstructorParameters<typeof PmtilesSource>[0],false).get(c,size)}
    catch(e){if(archive===a)archive=new PMTiles(new TimedSource(new URL(path,location.origin).href));throw e}
  }},512),max,1);
}
let regions:View|undefined,world:View|undefined;
type Tile={el:HTMLDivElement;c:L.Coords;state:'pending'|'ready'|'failed';disposed:boolean;finished:boolean;signal?:AbortController;redraw?:()=>void;retry:()=>void};
const views=()=>({regional:regions??=sourceView(archivePath,15),overview:world??=sourceView(overviewPath,5)});

class AdaptiveLayer extends L.GridLayer{
  tiles=new Map<HTMLElement,Tile>();
  private index=new Map<string,Labelers>();
  private changed=new Set<string>();
  private paintFrame=0;
  private statusFrame=0;
  private badge?:HTMLDivElement;
  private wait?:ReturnType<typeof setTimeout>;
  private slow=false;
  constructor(private mode:BaseMode,private localOnly=false){
    super({maxZoom:19,minZoom:0,keepBuffer:1,updateWhenIdle:true,updateWhenZooming:false,attribution:osmCredit+(mode==='satellite'?' · NASA GIBS':'')});
    this.on('tileunload',(e:L.TileEvent)=>{const t=this.tiles.get(e.tile);if(t){t.disposed=true;t.signal?.abort();this.tiles.delete(e.tile);this.schedule()}});
  }
  onAdd(map:L.Map){super.onAdd(map);this.badge=L.DomUtil.create('div','v42-map-status',map.getContainer());this.badge.hidden=true;this.badge.setAttribute('aria-live','polite');L.DomEvent.disableClickPropagation(this.badge);L.DomEvent.disableScrollPropagation(this.badge);map.on('movestart zoomstart',this.hide,this).on('moveend zoomend resize',this.schedule,this);window.addEventListener('online',this.retry);this.schedule();return this;}
  onRemove(map:L.Map){map.off('movestart zoomstart',this.hide,this).off('moveend zoomend resize',this.schedule,this);window.removeEventListener('online',this.retry);this.badge?.remove();this.badge=undefined;super.onRemove(map);for(const t of this.tiles.values()){t.disposed=true;t.signal?.abort()}this.tiles.clear();clearTimeout(this.wait);cancelAnimationFrame(this.statusFrame);cancelAnimationFrame(this.paintFrame);return this;}
  private hide(){if(this.badge)this.badge.hidden=true;}
  private visible(){const box=this._map.getContainer().getBoundingClientRect(),z=this._map.getZoom();return [...this.tiles.values()].filter(t=>{if(t.c.z!==z||!t.el.isConnected)return false;const b=t.el.getBoundingClientRect();return b.left<box.right&&b.right>box.left&&b.top<box.bottom&&b.bottom>box.top})}
  private retry=()=>{for(const t of this.visible())if(t.state==='failed')t.retry();this.schedule()};
  private schedule(){if(!this.statusFrame)this.statusFrame=requestAnimationFrame(()=>{this.statusFrame=0;this.updateStatus()})}
  private updateStatus(){
    const b=this.badge;if(!b||!this._map)return;const visible=this.visible(),failed=visible.some(t=>t.state==='failed'),waiting=visible.some(t=>t.state==='pending');
    if(!waiting){clearTimeout(this.wait);this.wait=undefined;this.slow=false}
    else if(!this.slow&&!this.wait)this.wait=setTimeout(()=>{this.wait=undefined;this.slow=true;this.schedule()},700);
    const next=failed?'error':waiting&&this.slow?'slow':'ok';b.hidden=next==='ok';if(b.dataset.state===next)return;b.dataset.state=next;b.replaceChildren();if(next==='ok')return;
    const label=document.createElement('span');label.textContent=failed?'Часть карты недоступна':'Загружаем карту…';b.append(label);
    if(failed){const button=(title:string,fn:()=>void)=>{const el=document.createElement('button');el.type='button';el.textContent=title;el.onclick=fn;b.append(el)};button('Повторить',this.retry);if(this._map.getZoom()>6)button('К обзору',()=>this._map.setZoom(6))}
  }
  private render(t:Tile,data:PreparedTile,kind:'overview'|'regional'){
    if(t.disposed)return;
    const z=t.c.z,x=t.c.x*256,y=t.c.y*256,dpr=Math.min(window.devicePixelRatio||1,kind==='overview'?1.5:2);
    let ix=this.index.get(kind);if(!ix){ix=new Labelers(document.createElement('canvas').getContext('2d')!,labels,32,keys=>{
      for(const k of keys)this.changed.add(k);if(!this.paintFrame)this.paintFrame=requestAnimationFrame(()=>{this.paintFrame=0;const changed=new Set(this.changed);this.changed.clear();for(const tile of this.tiles.values())if(changed.has(toIndex(tile.c)))tile.redraw?.()});
    });this.index.set(kind,ix)}
    const layers=new Map([['',[data]]]),cv=document.createElement('canvas');cv.width=cv.height=Math.round(256*dpr);cv.setAttribute('aria-hidden','true');const ctx=cv.getContext('2d');if(!ctx)throw Error('canvas');
    const draw=()=>{ctx.setTransform(cv.width/256,0,0,cv.height/256,0,0);ctx.fillStyle=flavor.background;ctx.fillRect(0,0,256,256);paint(ctx,z,layers,ix!.getIndex(z)??null,rules,{minX:x-16,minY:y-16,maxX:x+272,maxY:y+272},new Point(x,y),false)};
    ix.add(z,layers);draw();t.el.replaceChildren(cv);t.redraw=draw;t.el.dataset.source=kind;
  }
  createTile(c:L.Coords,done:L.DoneCallback){
    const el=document.createElement('div');el.className='v42-basetile';el.dataset.z=String(c.z);
    const t:Tile={el,c,state:'pending',finished:false,disposed:false,retry:()=>{}};this.tiles.set(el,t);const {regional,overview}=views();
    const show=()=>{if(!t.finished&&!t.disposed){t.finished=true;done(undefined,el)}this.schedule()};
    t.retry=()=>{
      t.signal?.abort();const ctrl=new AbortController();t.signal=ctrl;t.state='pending';el.dataset.state='pending';this.schedule();
      const live=()=>!t.disposed&&!ctrl.signal.aborted;
      let detailed=false,preview:Promise<void>|undefined;
      const coarse=()=>preview??=(async()=>{try{const data=await overview.getDisplayTile(c);if(live()&&!detailed){this.render(t,data,'overview');show()}}catch{/* detail can still load */}})();
      const run=async()=>{
        if(this.mode!=='satellite'&&c.z<=6){await this.renderOverview(t,overview,c,live);return}
        if(this.mode==='local'){
          try{const data=await regional.getDisplayTile(c);if(!live())return;if(data.data.size){this.render(t,data,'regional');detailed=true;return}}
          catch{if(!live())return}
        }
        if(!live())return;
        if(this.localOnly){await this.renderOverview(t,overview,c,live);return}
        const sat=this.mode==='satellite',z=sat?Math.min(8,c.z):c.z,factor=2**(c.z-z),tx=Math.floor(c.x/factor),ty=Math.floor(c.y/factor);
        const img=new Image();img.alt='';img.referrerPolicy='strict-origin-when-cross-origin';img.decoding='async';
        await new Promise<void>((resolve,reject)=>{
          const finish=(ok:boolean)=>{clearTimeout(timeout);ctrl.signal.removeEventListener('abort',abort);img.onload=null;img.onerror=null;if(!ok)img.removeAttribute('src');ok?resolve():reject(Error('tile'))};
          const abort=()=>finish(false),timeout=setTimeout(abort,8500);ctrl.signal.addEventListener('abort',abort,{once:true});img.onload=()=>finish(true);img.onerror=abort;img.src=sat?satellite+'/'+z+'/'+ty+'/'+tx+'.jpeg':worldwide+'/'+z+'/'+tx+'/'+ty+'.png';
        });
        if(!live())return;detailed=true;t.redraw=undefined;
        if(factor>1){img.style.width=img.style.height=factor*256+'px';img.style.left=-(c.x%factor)*256+'px';img.style.top=-(c.y%factor)*256+'px'}
        el.replaceChildren(img);el.dataset.source=sat?'satellite':'osm';
      };
      const timer=setTimeout(()=>{if(live()&&!detailed)void coarse()},600);
      void run().then(()=>{if(live()){detailed=true;t.state='ready';el.dataset.state=t.state;show()}}).catch(async()=>{if(live()){t.state='failed';el.dataset.state=t.state;this.schedule();await coarse();if(live())show()}}).finally(()=>clearTimeout(timer));
    };
    queueMicrotask(()=>{if(!t.disposed)t.retry()});return el;
  }
  private async renderOverview(t:Tile,v:View,c:L.Coords,live:()=>boolean){const d=await v.getDisplayTile(c);if(live())this.render(t,d,'overview')}
}
export function addBase(map:L.Map,mode:BaseMode,localOnly=false){if(mode==='satellite'&&map.getZoom()>9)map.setZoom(8);return new AdaptiveLayer(mode,localOnly).addTo(map)}
