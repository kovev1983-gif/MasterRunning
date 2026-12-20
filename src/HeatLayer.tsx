import {useEffect,type RefObject} from 'react';
import L from 'leaflet';
import type {MapActivity} from './domain/activity-map';
import {heatStrokes,heatInk,maxHeatRuns,type Pixel} from './domain/heat';

const cellSize = 8, padding = 64;
const lineWidth = (runs: number) => 2.8 + .8 * (runs-1)/(maxHeatRuns-1);

export function HeatLayer({map,rows}:{map:RefObject<L.Map|null>;rows:MapActivity[]}) {
  useEffect(()=>{
    const m=map.current;
    if (!m) return;
    const canvas=document.createElement('canvas');
    canvas.className='route-heat-layer leaflet-zoom-hide';
    canvas.setAttribute('aria-hidden','true');
    const ctx=canvas.getContext('2d');
    if (!ctx) return;
    m.getPanes().overlayPane.append(canvas);
    let raf=0, zoom=NaN, pixelRatio=0, coverage:L.Bounds|undefined;
    let tracks:Pixel[][][]=[];

    const paint=()=>{
      raf=0;
      const view=m.getPixelBounds(), size=m.getSize();
      if(!size.x||!size.y)return;
      const currentZoom=m.getZoom(),ratio=Math.min(window.devicePixelRatio||1,2);
      if(zoom!==currentZoom){
        zoom=currentZoom;
        tracks=rows.flatMap(r=>r.heatAllowed && r.route ? [r.route.map(seg=>seg.map(pt=>{
          const p=m.project(pt,currentZoom);
          return [p.x,p.y] as Pixel;
        }))] : []);
        coverage=undefined;
      }
      if(pixelRatio!==ratio){pixelRatio=ratio;coverage=undefined}
      // World-pixel cells stay fixed to the streets as the Leaflet pane moves.
      if(coverage?.contains(view)){
        L.DomUtil.setPosition(canvas,coverage.getTopLeft().subtract(m.getPixelOrigin()));
        return;
      }
      coverage=L.bounds(view.getTopLeft().subtract([padding,padding]),view.getBottomRight().add([padding,padding]));
      const origin=coverage.getTopLeft(),{x:w,y:h}=coverage.getSize();
      canvas.style.width=w+'px';canvas.style.height=h+'px';
      canvas.width=Math.ceil(w*ratio);canvas.height=Math.ceil(h*ratio);
      ctx.setTransform(ratio,0,0,ratio,0,0);
      L.DomUtil.setPosition(canvas,origin.subtract(m.getPixelOrigin()));
      const paths=new Map<number,Path2D>();
      heatStrokes(tracks,w,h,cellSize,[origin.x,origin.y],(band,x0,y0,x1,y1)=>{
        let path=paths.get(band);
        if(!path){path=new Path2D();paths.set(band,path)}
        path.moveTo(x0,y0);path.lineTo(x1,y1);
      });
      ctx.lineCap='round';
      ctx.lineJoin='round';
      const bands=[...paths].sort((a,b)=>a[0]-b[0]);
      // A restrained warm edge separates the lines from road labels and buildings.
      for(const [band,path] of bands){
        ctx.lineWidth=lineWidth(band)+1.1;
        ctx.strokeStyle='rgba(255,177,35,.25)';
        ctx.stroke(path);
      }
      for(const [band,path] of bands){
        const {rgb,opacity}=heatInk(band);
        ctx.lineWidth=lineWidth(band);
        ctx.strokeStyle='rgba('+rgb.join(',')+','+Math.max(.86,opacity)+')';
        ctx.stroke(path);
      }
    };
    const schedule=()=>{if(!raf) raf=requestAnimationFrame(paint)};
    schedule();m.on('move zoom resize viewreset',schedule);
    return ()=>{m.off('move zoom resize viewreset',schedule);cancelAnimationFrame(raf);canvas.remove()};
  },[map,rows]);
  return null;
}
