import {expect,it} from 'vitest';
import {eligible, operational, offeredReading, toSampleRow, type ScanSampleRow} from './sampleStats';

const evidence={v:2,build:'abcdef012345',threshold:.45,capture:'live',response:'auto',decision:'deliver',
  reason:'none',stage:'off',protected:0,local:'174200',raw:.71,recognition:'read',offered:'174200',delivery:'local'} as const;
const provenance={total:'local',liters:'local',price:'derived',odometer:'local',applied:4,multiple:false} as const;
const row=toSampleRow('one',{uid:'u',session:'s',attempt:1,engine:4,kind:'odometer',createdAt:1794000000000,
  outcome:'read',guess:'174200',final:'174200',result:'match',evidence,provenance})!;
const proof={...row,visual:'174200',vehicle:'car',independent:true as const};
it('requires external blinded evidence bound to this task and quarantines ambiguous saves',()=>{
  expect(eligible(row)).toBe(false);
  expect(eligible(row,'car',proof)).toBe(true);
  for(const patch of [{uid:'v'},{session:'t'},{id:'two'},{engine:5},{attempt:2},{vehicle:'other'},{visual:'174201'}])
    expect(eligible(row,'car',{...proof,...patch})).toBe(false);
  for(const patch of [{evidence:undefined},{final:null},{provenance:undefined},{fallback:'miss'},
    {evidence:{...evidence,stage:'generated'}},{evidence:{...evidence,delivery:'cloud'}},
    {evidence:{...evidence,protected:4}},{evidence:{...evidence,response:'abandoned'}},
    ...['derived','protected','unknown','import','restored','cloudConfirmed'].map(odometer=>({provenance:{...provenance,odometer}})),
    {provenance:{...provenance,multiple:true}},{provenance:{...provenance,applied:0}}])
    expect(eligible({...row,...patch} as ScanSampleRow,'car',proof)).toBe(false);
  const manual={...row,final:'174201',provenance:{...provenance,odometer:'manual' as const}};
  expect(eligible(manual,'car',proof)).toBe(false);
  expect(eligible(manual,'car',{...proof,visual:'174201'})).toBe(true);
});
it('reports task denominators and separates assisted, derived and explicit edits',()=>{
  const rows:ScanSampleRow[]=[row,{...row,uid:'other',evidence:undefined,provenance:undefined},
    {...row,final:'174201',provenance:{...provenance,odometer:'manual'}},
    {...row,evidence:{...evidence,delivery:'cloud',response:'confirmed'}},
    {...row,kind:'pump',provenance:{...provenance,liters:'derived'}},
    {...row,final:null,evidence:{...evidence,delivery:'none',response:'cancelled',recognition:'invalid'}}];
  expect(operational(rows)).toEqual({attempts:6,tasks:3,legacy:1,automatic:3,local:3,assisted:1,cloud:1,
    corrected:1,cancelled:1,failed:0,invalid:1,manual:0,derived:1,unknown:1,missing:1,eligible:null});
  console.log('incremental JSON bytes',JSON.stringify({evidence}).length-1,JSON.stringify({provenance}).length-1);
});

it('reconciles every terminal failure and legacy unknown without counting diagnostic dimensions twice',async()=>{
  const {terminalCounts}=await import('./sampleStats');
  const failures=['empty','weak','worker','timeout','invalid','unknown'] as const;
  const rows=failures.map(recognition=>({...row,evidence:{...evidence,recognition,response:'failed' as const,delivery:'none' as const}}));
  expect(operational(rows).failed).toBe(6);
  const t=terminalCounts([...rows,row,{...row,evidence:undefined}]);
  expect(t).toMatchObject({worker:1,timeout:1,invalid:1,empty:1,weak:1,unknown:1,auto:1,legacy:1});
  expect(Object.values(t).reduce((a,b)=>a+b)).toBe(8);
});

it('reports the confirmed offer without treating the human choice as a training guess',()=>{
  const assisted:ScanSampleRow={...row,outcome:'unreadable',guess:null,result:'manual',
    evidence:{...evidence,response:'confirmed',delivery:'cloud'},
    provenance:{...provenance,odometer:'cloudConfirmed'}};
  expect(offeredReading(assisted)).toBe('174200');
  expect(operational([assisted])).toMatchObject({assisted:1,automatic:0,cloud:1,corrected:0});
  expect(eligible(assisted,'car',proof)).toBe(false);
  expect(operational([{...assisted,final:'174201',provenance:{...provenance,odometer:'manual'}}])).toMatchObject({corrected:1});
});
