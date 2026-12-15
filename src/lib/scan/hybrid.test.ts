import {describe,it,expect,vi,afterEach} from 'vitest';
import {decode,transcribe} from './cloudReading';
import {classify,gate,hybrid,display,reviewKey} from './hybrid';
import {recognizeDisplay} from './engine';
import {blank,drawDigits,rect} from './fixtures';
import {bands,pumpRows} from './engine/bands';
import {luma} from './engine/image';

const pump=(liters:unknown,price:unknown=null,total:unknown='150.00')=>transcribe('pump',JSON.stringify({total,liters,price}),{});
describe('visual candidate before arithmetic',()=>{
  it('preserves measured decimal precision and asks about contradictions',()=>{
    for(const price of [undefined,null,'7.59']){
      const d=transcribe('pump',JSON.stringify({total:'150.00',liters:'19.765',price}),{pricePerLiter:7.61});
      expect(d).toMatchObject({status:'candidate',candidate:{values:{liters:'19.765'},review:'arithmetic'}});
    }
    expect(pump('19.710','7.61')).toMatchObject({candidate:{values:{liters:'19.710'},review:undefined}});
    expect(pump(' 20,00 ','7,50',' 150,00 ')).toMatchObject({candidate:{values:{total:'150.00',liters:'20.00'}}});
    expect(pump('20.0','7.5','150.0')).toMatchObject({candidate:{review:'precision'}});
    for(const v of ['-20.0','20..00','20.','2e1','20,000','1,000.50','20','20.0000',20,null,{}])
      expect(pump(v).status).not.toBe('candidate');
    expect(pump('0.00').status).toBe('physical');
    expect(pump('20.00','99.00').status).toBe('physical');
    expect(decode('pump','{"total":"1","total":"2","liters":"3"}').status).toBe('schema');
    expect(decode('pump','{').status).toBe('json');
    expect(decode('pump',' ').status).toBe('emptyResponse');
  });
  it('keeps initial digits and guards replacement, history and impossible mileage',()=>{
    for(const odometer of ['574000','000012','173990'])
      expect(transcribe('odometer',JSON.stringify({odometer}),{lastOdometer:174000})).toMatchObject({candidate:{values:{odometer},review:'history'}});
    expect(transcribe('odometer','{"odometer":"0012"}',{})).toMatchObject({candidate:{review:'first'}});
    expect(transcribe('odometer','{"odometer":"3000000"}',{}).status).toBe('physical');
  });
  it('never splices a pair or treats disagreement as automatic',()=>{
    const values={total:'150.00',liters:'19.765'},other={...values,liters:'19.710'};
    expect(hybrid({values},0,other)).toBe('disagreement');
    expect(hybrid({values:other},0,values)).toBe('disagreement');
    expect(hybrid({values,review:'arithmetic'},0,values)).toBe('arithmetic');
    expect(hybrid({values},0,values)).toBeUndefined();
  });
});
const crop={width:64,height:24,data:Uint8Array.from({length:1536},(_,i)=>i%8<4?255:0)};
it('denies invalid input and exposes policy, auth, network and provider outcomes',()=>{
  for(const [patch,reason] of [[{enabled:false},'disabled'],[{account:false},'account'],[{policy:false},'policy'],
    [{consent:false},'consent'],[{online:false},'offline'],[{crop:undefined},'noRegion'],
    [{crop:{...crop,data:new Uint8Array(1536)}},'lowInformation']] as const)
    expect(gate({enabled:true,account:true,online:true,crop,...patch})).toBe(reason);
  for(const [error,expected] of [[{status:429},'rate'],[{status:403},'policy'],[{status:401},'auth'],
    [{code:'RESOURCE_EXHAUSTED'},'quota'],[new TypeError(),'network'],[{name:'TimeoutError'},'timeout'],
    [{name:'AbortError'},'abort'],[{status:502},'provider']] as const)expect(classify(error)).toBe(expected);
});
it('isolates numeric bands without recognition and challenges weak reflected strokes',()=>{
  const im=blank(670,290);drawDigits(im,'174200',80,75);
  rect(im,400,121,40,8,[135,135,135]);
  expect(recognizeDisplay(im,'odometer',{lastOdometer:174000})).toMatchObject({review:'uncertain'});
  const rows=blank(640,400);
  drawDigits(rows,'150.00',110,40,undefined,.5);drawDigits(rows,'19.765',110,140,undefined,.5);
  expect(pumpRows(bands(luma(rows)))).toBeDefined();
  drawDigits(rows,'123456',110,230,undefined,.5);drawDigits(rows,'654321',110,320,undefined,.5);
  expect(pumpRows(bands(luma(rows)))).toBeUndefined();
  expect(recognizeDisplay(rows,'pump',{},{cloudCrop:true}).cloudCrop).toBeUndefined();
});
const mocks=vi.hoisted(()=>({generate:vi.fn(),token:vi.fn(),pilot:true,user:{uid:'fixture',emailVerified:false}}));
vi.mock('../firebase',()=>({app:{},auth:{get currentUser(){return mocks.user;}}}));
vi.mock('../ownerConsole',()=>({getConsoleAccess:async()=>false}));
vi.mock('../native/platform',()=>({nativeBuild:false}));
vi.mock('./cloudPilot',()=>({cloudPilot:true,ownerCloudBuild:false,webAttestationKey:'test'}));
vi.mock('firebase/app-check',()=>({initializeAppCheck:()=>({}),getToken:mocks.token,ReCaptchaEnterpriseProvider:class{}}));
vi.mock('firebase/ai',()=>({Schema:{string:()=>({}),object:()=>({})},ThinkingLevel:{MINIMAL:0},GoogleAIBackend:class{},
  getAI:()=>({}),getGenerativeModel:()=>({generateContent:mocks.generate})}));
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});
it('runs the pilot adapter without sending context, rejects late responses and enforces cooldown',async()=>{
  const {requestReading}=await import('./cloudScan');
  vi.stubGlobal('navigator',{onLine:true});
  vi.stubGlobal('fetch',vi.fn(()=>{throw Error('unexpected network');}));
  vi.stubGlobal('document',{createElement:()=>({getContext:()=>({createImageData:()=>({data:new Uint8Array(6144)}),putImageData(){}}),toDataURL:()=>'data:image/jpeg;base64,AQ=='})});
  const events:string[]=[],ctrl=new AbortController();
  const run=()=>requestReading('pump',crop,{pricePerLiter:7.61,lastOdometer:174000},ctrl.signal,k=>events.push(k));
  mocks.token.mockRejectedValueOnce(Error()).mockResolvedValue({token:'fixture'});
  expect((await run()).status).toBe('appCheck');
  mocks.generate.mockResolvedValueOnce({response:{text:()=>'{"total":"150.00","liters":"19.765","price":"7.59"}'}});
  expect(await run()).toMatchObject({status:'candidate',candidate:{review:'arithmetic'}});
  expect(events).toEqual(['requested','response']);
  expect(JSON.stringify(mocks.generate.mock.calls[0][0])).not.toMatch(/174000|7\.61|19\.765/);
  mocks.generate.mockRejectedValueOnce({customErrorData:{status:429}});
  expect((await run()).status).toBe('rate');
  expect((await run()).status).toBe('rate');
  expect(mocks.generate).toHaveBeenCalledTimes(2);
  mocks.user.uid='second';
  mocks.generate.mockImplementationOnce(async()=>{ctrl.abort();return {response:{text:()=>'{}'}};});
  expect((await run()).status).toBe('abort');
  expect(fetch).not.toHaveBeenCalled();
});
it('carries stricter deployed acceptance across v5 and recovers a small row for review only',async()=>{
  const {compatibleAccept}=await import('./engine/accept');
  for(const version of [5,10])expect(compatibleAccept(version,{odometer:.68,pump:.15})).toEqual({odometer:.68,pump:.2,odometerFirst:.55});
  const im=blank(610,250);drawDigits(im,'174555',80,75,undefined,.09);
  expect(recognizeDisplay(im,'odometer',{lastOdometer:174000})).toMatchObject({status:'read',review:'uncertain',values:{odometer:'174555'}});
});

it('reserves generation for abstentions and suppresses duplicate requests',async()=>{
  const {recoveryPolicy}=await import('./hybrid');
  const base={enabled:true,online:true,usable:true,spent:false,pendingLocal:false,read:false,cooldown:false};
  expect(recoveryPolicy(base)).toBe('request');
  for(const [patch,reason] of [[{read:true},'local'],[{pendingLocal:true},'waitLocal'],[{spent:true},'spent'],
    [{usable:false},'noRegion'],[{cooldown:true},'cooldown'],[{online:false},'offline'],[{enabled:false},'disabled']] as const)
    expect(recoveryPolicy({...base,...patch})).toBe(reason);
});

it('rounds only the visible pump offer and keeps rejections distinct to the agora',()=>{
  const a={total:'150.51',liters:'19.765'},b={...a,total:'150.52'};
  expect(display(a)).toBe('151\u202f₪ · 19.765 ליטר');
  expect(display(b)).toBe(display(a));
  expect(reviewKey(a)).not.toBe(reviewKey(b));
  expect(a.total).toBe('150.51');
});
