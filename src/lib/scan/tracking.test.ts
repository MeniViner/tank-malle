// @vitest-environment node
import {expect,it,vi} from 'vitest';
import {decide} from './confirmation';
import {recognizeDisplay} from './engine';
import {blank,drawDigits} from './fixtures';
import {createFrameReader,type ScanFrame} from './tracking';

const last=174000;
function scene(value:string,strength:number,dx=0):ScanFrame {
  const image=blank(960,540,[8,15,24]);
  drawDigits(image,value,334+dx,260,[8+strength,15+strength,24+strength],.4);
  drawDigits(image,'87',620,90,[40,170,255],.5);
  return {...image,kind:'odometer',context:{lastOdometer:last},live:true};
}
const heldOdometer='odo:174200';
const dim=()=>({...scene('174200',6,6),heldOdometer});

it('compares two fresh frames under motion and a contrast drop without automatic recovery',()=>{
  let recovered=0;
  for(const value of ['174200','174380','174845','174255','174460','174534','174987','174298','174799','174589']){
    const read=createFrameReader();
    const a=read(scene(value,150));
    const prior=decide(undefined,a,1,0,80,last).next;
    const second=scene(value,6,6);
    const baseline=recognizeDisplay(second,'odometer',second.context);
    expect(baseline).toMatchObject({status:'unreadable',candidates:0});
    const result=read({...second,heldOdometer:prior?.review?undefined:prior?.signature});
    const decision=decide(prior,result,2,200,280,last);
    expect(decision.action).not.toBe('deliver');
    if(result.status==='read'){
      expect(decision.action).toBe('suggest');
      expect(result.values).toEqual({odometer:value});
      recovered++;
    }
  }
  expect(recovered).toBeGreaterThanOrEqual(6);
},20000);

it('uses the fresh pixels only once and never exports its retry crop',()=>{
  const read=createFrameReader();
  read(scene('174200',150));
  const result=read({...dim(),options:{cloudCrop:true,sample:true}});
  expect(result).toMatchObject({status:'read',review:'uncertain',values:{odometer:'174200'},
    sample:{thumb:null,strips:[],width:960,height:540}});
  expect(result.cloudCrop).toBeUndefined();
  expect(read(dim()).status).toBe('unreadable');
});

it('does not carry an anchor across stills, a reset, history changes, or long delays',()=>{
  for(const overrides of [{live:false},{heldOdometer:undefined},{context:{lastOdometer:174100}},{context:{}}]){
    const read=createFrameReader();
    read(scene('174200',150));
    expect(read({...dim(),...overrides}).status).toBe('unreadable');
    expect(read(dim()).status).toBe('unreadable');
  }
  const read=createFrameReader();
  read(scene('174200',150));
  const clock=vi.spyOn(performance,'now').mockReturnValue(performance.now()+8000);
  try{expect(read(dim()).status).toBe('unreadable');}finally{clock.mockRestore();}
},10000);

it('reacquires a shifted row, respects conflicts, and rejects black frames',()=>{
  const read=createFrameReader();
  const prior=decide(undefined,read(scene('174200',150)),1,0,80,last).next;
  const conflict=read({...scene('174380',6),heldOdometer,options:{cloudCrop:true}});
  expect(decide(prior,conflict,2,200,280,last).action).toBe('conflict');
  expect(conflict.cloudCrop).toBeUndefined();
  read(scene('174200',150));
  const moved=read({...scene('174380',150,-310),heldOdometer});
  expect(moved).toMatchObject({status:'read',values:{odometer:'174380'}});
  expect(decide(prior,moved,2,200,280,last).action).toBe('conflict');
  expect(read({...dim(),...blank(960,540,[0,0,0])})).toMatchObject({status:'unreadable',failure:'invalid'});
});

it('does not invent a reading in an empty scene or propagate a reviewed anchor',()=>{
  const read=createFrameReader();
  read(scene('174200',150));
  expect(read({...dim(),...blank(960,540,[8,15,24])})).toMatchObject({status:'unreadable',candidates:0});
  const ambiguous=read(scene('174255',150));
  expect(ambiguous).toMatchObject({status:'read',review:'uncertain'});
  expect(read({...scene('174255',6,6),heldOdometer:'odo:174255'}).status).toBe('unreadable');
});
