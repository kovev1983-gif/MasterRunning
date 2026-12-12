import {useEffect,type RefObject} from 'react';
import L from 'leaflet';
import type {MapActivity} from './domain/activity-map';
import {heatCells,heatInk,maxHeatRuns,type Pixel} from './domain/heat';

const cellSize = 10, radius = 14, padding = 64;

function heatBrush(runs: number, ratio: number) {
  const brush=document.createElement('canvas');
  brush.width=brush.height=Math.ceil(2*radius*ratio);
  const ctx=brush.getContext('2d');
  if (!ctx) return brush;
  const {rgb,opacity}=heatInk(runs), mid=brush.width/2;
  const fade=ctx.createRadialGradient(mid,mid,mid*.16,mid,mid,mid);
  for (const [pos,alpha] of [[0,1],[.28,.86],[.63,.40],[1,0]]) {
    fade.addColorStop(pos,'rgba('+rgb.join(',')+','+alpha*opacity+')');
  }
  ctx.fillStyle=fade;
  ctx.fillRect(0,0,brush.width,brush.height);
  return brush;
}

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
    const brushes=new Map<number,HTMLCanvasElement>();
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
      if(pixelRatio!==ratio){brushes.clear();pixelRatio=ratio;coverage=undefined}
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
      const cells=heatCells(tracks,w,h,cellSize,[origin.x,origin.y]);
      for(const [key,count] of [...cells].sort((a,b)=>a[1]-b[1])){
        const band=Math.min(count,maxHeatRuns);
        let brush=brushes.get(band);
        if(!brush){brush=heatBrush(band,ratio);brushes.set(band,brush)}
        const [col,row]=key.split(',').map(Number);
        ctx.drawImage(brush,(col+.5)*cellSize-origin.x-radius,(row+.5)*cellSize-origin.y-radius,2*radius,2*radius);
      }
    };
    const schedule=()=>{if(!raf) raf=requestAnimationFrame(paint)};
    schedule();m.on('move zoom resize viewreset',schedule);
    return ()=>{m.off('move zoom resize viewreset',schedule);cancelAnimationFrame(raf);canvas.remove()};
  },[map,rows]);
  return null;
}
