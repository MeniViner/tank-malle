import type {Gray,RGBA} from './image';

export type Band={x:number;y:number;width:number;height:number};
// Local only. Find rows from repeated high-contrast transitions without decoding a glyph.
// Split large gaps so dashboard controls cannot bridge two displays.
export function bands(g:Gray):Band[]{
  const {width:w,height:h,data}=g,step=Math.max(1,Math.ceil(Math.max(w,h)/1400));
  const out:Band[]=[];
  let row:Band|undefined;
  for(let y=step;y<h-step;y+=step){
    let first=0,last=0,n=0,best=0,left=0,right=0;
    for(let x=step;x<w;x+=step){
      if(Math.abs(data[y*w+x]-data[y*w+x-step])<32)continue;
      if(!n||x-last>Math.max(10,w*.095)){first=x;n=0;}
      last=x;
      if(++n>best){best=n;left=first;right=x;}
    }
    if(best<6||best>40||right-left<30||right-left>w*.85)continue;
    if(row&&y-row.y-row.height<=Math.max(4,row.width*.065)&&
      Math.abs((left+right)-(row.x*2+row.width))<row.width*.55){
      const end=Math.max(right,row.x+row.width);
      row.x=Math.min(row.x,left);row.width=end-row.x;row.height=y+step-row.y;
    }else{
      row={x:left,y,width:right-left,height:step};out.push(row);
    }
  }
  return out.filter(r=>r.height>=7&&r.width>=r.height*1.45&&r.width<=r.height*9&&
    r.x>step&&r.y>step&&r.x+r.width<w-step&&r.y+r.height<h-step);
}

// Retry one small isolated row at a second scale. Never export these pixels.
export function magnify(image:RGBA,r:Band){
  const pad=Math.ceil(r.height*.3);
  const width=2*(r.width+2*pad),height=2*(r.height+2*pad);
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const i=Math.min(image.width-1,Math.max(0,r.x-pad+(x>>1)));
    const j=Math.min(image.height-1,Math.max(0,r.y-pad+(y>>1)));
    for(let c=0;c<4;c++)data[(y*width+x)*4+c]=image.data[(j*image.width+i)*4+c];
  }
  return {data,width,height};
}

// A second segmentation removes weak strokes (e.g. a reflected horizontal bar).
// A different complete interpretation can veto automatic delivery, never replace it.
export function strongInk(strip:Gray,light:boolean){
  let lo=255,hi=0;
  for(const x of strip.data){lo=Math.min(lo,x);hi=Math.max(hi,x);}
  if(hi-lo<40)return;
  const threshold=lo+(hi-lo)*(light?.53:.47);
  return {...strip,data:strip.data.map(x=>light?(x>threshold?x:lo):(x<threshold?x:hi))};
}

// Local grouping only. A single headline, widely separated controls and two
// competing sales cannot define one pump. Only the original ROI can be sent.
export function pumpRows(rows:Band[]){
  if(rows.length!==2&&rows.length!==3)return;
  const [a,b,c]=rows;
  const aligned=(x:Band,y:Band)=>{
    const gap=y.y-x.y-x.height;
    return gap>=0&&gap<=x.height*2&&Math.abs(x.x+x.width/2-y.x-y.width/2)<x.width*.45;
  };
  if(!aligned(a,b)||Math.abs(a.height-b.height)>.4*a.height||c&&!aligned(b,c))return;
  return {a,b,c};
}

// On a uniformly tinted LCD, a neutral reflection can complete an otherwise
// different glyph. Only retry when both background and ink have very stable
// colour and a small minority of dark strokes have lost that tint.
export function tintRetry(image:RGBA,g:Gray,r:Band):RGBA|undefined{
  if(r.height<32||r.width*r.height>400000)return;
  const x=Math.max(0,r.x-r.height),y=Math.max(0,r.y-r.height);
  const width=Math.min(image.width-x,r.width+2*r.height),height=Math.min(image.height-y,3*r.height);
  let lo=255,hi=0;
  for(let j=r.y;j<r.y+r.height;j++)for(let i=r.x;i<r.x+r.width;i++){
    const v=g.data[j*g.width+i];lo=Math.min(lo,v);hi=Math.max(hi,v);
  }
  if(hi-lo<90)return;
  const tint=(p:number)=>image.data[p+1]-(image.data[p]+image.data[p+2])/2;
  let dark=0,light=0,neutral=0,positive=0,negative=0;
  for(let j=r.y;j<r.y+r.height;j++)for(let i=r.x;i<r.x+r.width;i++){
    const p=j*g.width+i,v=(g.data[p]-lo)/(hi-lo),t=tint(p*4);
    if(v<.7){dark++;if(Math.abs(t)<4)neutral++;}
    else light++;
    if(t>=8)positive++;
    if(t<=-8)negative++;
  }
  if(light<dark||dark<100||neutral<dark*.015||neutral>dark*.2||
    Math.max(positive,negative)<(dark+light)*.9)return;
  const data=new Uint8ClampedArray(width*height*4);
  for(let j=0;j<height;j++)for(let i=0;i<width;i++){
    const p=(j+y)*g.width+i+x,q=(j*width+i)*4;
    data[q]=data[q+1]=data[q+2]=Math.abs(tint(p*4))<4?hi:g.data[p];data[q+3]=255;
  }
  return {data,width,height};
}
