import {bands} from './bands';
import type {Gray} from './image';
import {printedSale} from './print';
import type {ScanContext} from './read';

// Inverse-map a small rotation or horizontal shear. Local-only scratch
// pixels, never used to create a cloud crop or an independent observation.
function straighten(g:Gray,data:Uint8Array,degrees:number,shear:boolean){
  const {width:w,height:h}=g;
  const a=degrees*Math.PI/180;
  const c=shear?1:Math.cos(a),s=shear?0:Math.sin(a),k=shear?Math.tan(a):-s;
  for(let y=0;y<h;y++){
    const u0=(1-c)*w/2+(y-h/2)*k;
    const v0=h/2-s*w/2+(y-h/2)*c;
    for(let x=0;x<w;x++){
      const u=Math.round(u0+x*c),v=Math.round(v0+x*s);
      data[y*w+x]=u>=0&&u<w&&v>=0&&v<h?g.data[v*w+u]:255;
    }
  }
  return {width:w,height:h,data};
}

// Only on a complete local miss. Two neighboring corrections must agree
// on every printed digit including the unit price. Never infer a decimal.
export function deskewSale(g:Gray,context:ScanContext){
  if(g.data.length>650000)return;
  const rows=bands(g);
  if(rows.length<3||rows.length>9||rows.filter(r=>r.height>=14).length<2)return;
  const data=new Uint8Array(g.data.length);
  let match:ReturnType<typeof printedSale>;
  let confirmed=false;
  for(const shear of [false,true]){
    for(const sign of [-1,1]){
      let refine=false;
      for(let angle=2;angle<=16;angle+=2){
        if(angle%4!==0&&!refine)continue;
        const candidate=printedSale(straighten(g,data,sign*angle,shear),context);
        if(!candidate){refine=false;continue;}
        if(match&&(candidate.values.total!==match.values.total||
          candidate.values.liters!==match.values.liters||candidate.unit!==match.unit))return;
        if(refine)confirmed=true;
        refine=true;
        if(!match||candidate.confidence<match.confidence)match=candidate;
      }
    }
  }
  if(confirmed)return match;
}
