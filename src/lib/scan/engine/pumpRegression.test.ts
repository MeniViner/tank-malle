// @vitest-environment node
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { decide } from '../confirmation';
import { recognizeDisplay } from './index';

it('requires review of the exact frozen pump pair for stills and repeated frames without opening a new upload', async () => {
  const {data,info:{width,height}} = await sharp('scripts/scan-real/case4/pump.png')
    .ensureAlpha().raw().toBuffer({resolveWithObject:true});
  expect(createHash('sha256').update(data).digest('hex')).toBe(
    'cfc56654ecb68057abf4b36222e3dac492e0d463f30812a72c43b89d81091348');
  for (const context of [{}, {tankCapacity:45,pricePerLiter:7.61}, {tankCapacity:45,pricePerLiter:7.59}]) {
    const result = recognizeDisplay({data,width,height}, 'pump', context, {sample:true,cloudCrop:true});
    expect(result.status).toBe('read');
    if (result.status === 'read') {
      expect(result.values).toEqual({total:'150.00',liters:'19.765'});
      expect(result.review).toBeTruthy();
    }
    expect(result.cloudCrop).toBeUndefined();
    const first = decide(undefined,result,1,0,150,0,0);
    expect(decide(first.next,result,2,330,480,0,330).action).not.toBe('deliver');
  }
});

it('rectifies rotated and sheared three-row sales only for explicit review',async()=>{
  for(const prefix of ['','linux-'])for(const name of ['tilt','skew','partial','controls']){
    const {data,info:{width,height}}=await sharp('scripts/scan-real/frozen/'+prefix+name+'.png')
      .ensureAlpha().raw().toBuffer({resolveWithObject:true});
    const r=recognizeDisplay({width,height,data},'pump',{},{sample:true,cloudCrop:true});
    if(name==='partial'||name==='controls'){
      expect(r.status).toBe('unreadable');
      continue;
    }
    const values=name==='tilt'?{total:'287.60',liters:'40.000'}:{total:'150.00',liters:'19.765'};
    expect(r).toMatchObject({status:'read',values,review:name==='tilt'?'uncertain':'arithmetic',
      sample:{guess:values,strips:[],thumb:null}});
    expect(r.cloudCrop).toBeUndefined();
    const held=decide(undefined,r,1,0,200,0);
    expect(held.action).toBe('hold');
    expect(decide(held.next,r,2,300,500,0).action).toBe('suggest');
  }
},20000);

it('does not pair a clipped total with the unit price across a visible volume row',async()=>{
  const {data:src,info}=await sharp('scripts/scan-real/frozen/cut.png').ensureAlpha().raw().toBuffer({resolveWithObject:true});
  // Area downsampling by 2.5. Each half-pixel contributes equal weight.
  const width=info.width*2/5, height=info.height*2/5;
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)for(let c=0;c<4;c++){
    let sum=0;
    for(let j=0;j<5;j++)for(let i=0;i<5;i++)
      sum+=src[(Math.floor((5*y+j)/2)*info.width+Math.floor((5*x+i)/2))*4+c];
    data[(y*width+x)*4+c]=Math.round(sum/25);
  }
  for(const context of [{},{pricePerLiter:7.19,tankCapacity:50}]){
    const result=recognizeDisplay({data,width,height},'pump',context,{cloudCrop:true});
    expect(result.status).toBe('unreadable');
    expect(result.cloudCrop).toBeUndefined();
    const first=decide(undefined,result,1,0,50,0);
    expect(decide(first.next,result,2,100,150,0).action).not.toBe('deliver');
  }
});
