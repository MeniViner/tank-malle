import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const commit=vi.fn(async()=>{}),write=vi.fn(async()=>{}),set=vi.fn(),wait=vi.fn(async()=>{});
const server=vi.fn(async()=>({exists:():boolean=>true,data:()=>({uid:'alice',kind:'pump',final:null as string|null})}));
const updates: { id: string; data: Record<string, unknown> }[] = [];
const auth = { currentUser: { uid: 'alice' } as { uid: string } | null };
vi.mock('../firebase', () => ({ db: {}, auth }));
vi.mock('../version', () => ({ APP_VERSION: 'test', BUILD_COMMIT:'synthetic' }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, _c: string, id: string) => ({ id:id??"stable" }),waitForPendingWrites:wait,getDocFromServer:server,
  updateDoc: async (ref: { id: string }, data: Record<string, unknown>) => { updates.push({ id: ref.id, data });await write(); },
  collection: () => ({}), getDoc: async () => ({ data: () => undefined }), writeBatch: () => ({ set,commit }),
}));
const { recordScanSample,deliveryCounts,flushScanLabels, scheduleScanLabels } = await import('./samples');

const store = new Map<string, string>();
const entries = [{ id: 'a1', kind: 'pump' as const, outcome: 'read' as const, guess: '287.60|40.000' }];
const saved = { total: '287.6', liters: '40', odometer: '128450' };

beforeEach(() => {
  vi.clearAllMocks(); vi.useFakeTimers(); updates.length = 0; store.clear(); auth.currentUser = { uid: 'alice' };
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: (k: string) => { store.delete(k); } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('scan labels after a save', () => {
  it('are written once the undo window has passed', async () => {
    scheduleScanLabels('alice', entries, saved);
    vi.advanceTimersByTime(5_999); expect(updates).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1); expect(updates).toEqual([{ id: 'a1', data: expect.objectContaining({ final: '287.60|40.000', result: 'match' }) }]);
    expect(store.size).toBe(0);
  });
  it('survive closing the app inside the window: the next start writes them', () => {
    scheduleScanLabels('alice', entries, saved);
    vi.clearAllTimers(); // the page went away
    vi.advanceTimersByTime(60_000);
    expect(updates).toHaveLength(0);
    auth.currentUser = { uid: 'bob' };
    flushScanLabels('bob'); vi.runOnlyPendingTimers(); expect(updates).toHaveLength(0); // another account's start leaves them
    auth.currentUser = { uid: 'alice' };
    flushScanLabels('alice'); vi.runOnlyPendingTimers();
    expect(updates.map(u => u.id)).toEqual(['a1']);
    flushScanLabels('alice'); vi.runOnlyPendingTimers();
    expect(updates).toHaveLength(1);
  });
  it('a reload early in the window waits for the rest of it', () => {
    scheduleScanLabels('alice', entries, saved);
    vi.clearAllTimers(); vi.advanceTimersByTime(2_000);
    flushScanLabels('alice');
    vi.advanceTimersByTime(3_999); expect(updates).toHaveLength(0);
    vi.advanceTimersByTime(1); expect(updates).toHaveLength(1);
  });
  it('signing out or switching accounts inside the window keeps them for the owner\'s next start', () => {
    scheduleScanLabels('alice', entries, saved);
    auth.currentUser = null;
    vi.advanceTimersByTime(6_000); expect(updates).toHaveLength(0);
    auth.currentUser = { uid: 'bob' }; flushScanLabels('bob'); vi.runOnlyPendingTimers(); expect(updates).toHaveLength(0);
    auth.currentUser = { uid: 'alice' }; flushScanLabels('alice'); vi.runOnlyPendingTimers();
    expect(updates.map(u => u.id)).toEqual(['a1']);
  });
  it('an undo withdraws them, also after a reload; an undo that failed writes them', () => {
    const undone = scheduleScanLabels('alice', entries, saved);
    undone.cancel(); vi.clearAllTimers();
    flushScanLabels('alice'); vi.advanceTimersByTime(10_000);
    expect(updates).toHaveLength(0);
    const failed = scheduleScanLabels('alice', entries, saved);
    failed.cancel(); failed.flush(); failed.flush();
    expect(updates).toHaveLength(1);
  });
});

it('deduplicates pending callbacks, keeps the intent offline and removes only on ack',async()=>{
  const gate=deferred();
  write.mockReturnValueOnce(gate.promise);
  scheduleScanLabels('alice',[...entries,...entries],saved);
  scheduleScanLabels('alice',entries,saved);
  await vi.advanceTimersByTimeAsync(6000);
  flushScanLabels('alice');
  await vi.advanceTimersByTimeAsync(60000);
  expect(store.size).toBe(1);expect(write).toHaveBeenCalledTimes(1);
  gate.resolve();await vi.advanceTimersByTimeAsync(0);
  expect(store.size).toBe(0);
});
it('reconciles interrupted SDK writes before replay after restart',async()=>{
  scheduleScanLabels('alice',entries,saved);
  const key='tm.scan-labels.v1',jobs=JSON.parse(store.get(key)!);
  jobs[0].sending=true;store.set(key,JSON.stringify(jobs));
  server.mockResolvedValueOnce({exists:():boolean=>true,data:()=>({uid:'alice',kind:'pump',final:'287.60|40.000'})});
  flushScanLabels('alice');await vi.advanceTimersByTimeAsync(6000);
  expect(wait).toHaveBeenCalledOnce();expect(write).not.toHaveBeenCalled();expect(store.size).toBe(0);
});
it('retries transient errors only and checks the account again',async()=>{
  write.mockRejectedValueOnce({code:'unavailable'});
  scheduleScanLabels('alice',entries,saved);
  await vi.advanceTimersByTimeAsync(6000);
  auth.currentUser={uid:'bob'};await vi.advanceTimersByTimeAsync(5000);
  expect(write).toHaveBeenCalledOnce();expect(store.size).toBe(1);
  auth.currentUser={uid:'alice'};flushScanLabels('alice');await vi.advanceTimersByTimeAsync(0);
  expect(updates.map(x=>x.id)).toEqual(['a1','a1']);expect(store.size).toBe(0);
});
it('isolates permanent rejection from the next label',async()=>{
  write.mockRejectedValueOnce({code:'permission-denied'});
  scheduleScanLabels('alice',[...entries,{...entries[0],id:'a2'}],saved);
  await vi.advanceTimersByTimeAsync(12000);
  expect(updates.map(x=>x.id)).toEqual(['a1','a2']);expect(store.size).toBe(0);
});
it('bounds transient retries and classifies missing parents',async()=>{
  const count=deliveryCounts.exhausted;
  write.mockRejectedValue({code:'unavailable'});
  scheduleScanLabels('alice',entries,saved);
  await vi.advanceTimersByTimeAsync(60000);
  expect(write).toHaveBeenCalledTimes(3);expect(deliveryCounts.exhausted).toBe(count+1);
  write.mockResolvedValue(undefined);
  const missing=deliveryCounts.missing;
  write.mockRejectedValueOnce({code:'not-found'});
  server.mockResolvedValueOnce({exists:()=>false,data:()=>({uid:'alice',kind:'pump',final:null})});
  scheduleScanLabels('alice',entries,saved);await vi.advanceTimersByTimeAsync(12000);
  expect(deliveryCounts.missing).toBe(missing+1);
});
const attempt={kind:'pump' as const,source:'file' as const,frames:1,seconds:1,journal:false,
  result:{status:'unreadable' as const,sample:{guess:null,ms:5,width:10,height:10,confidence:null,strips:[],
    thumb:{width:2,height:2,data:new Uint8Array(4)}}}};
const meta={uid:'alice',session:'s',attempt:1};
it('keeps one parent id across failures and skips failed JPEG encoding',async()=>{
  const count=deliveryCounts.encoding;
  commit.mockRejectedValueOnce({code:'unavailable'});
  const entry=recordScanSample(meta,{...attempt})!;
  expect(entry.id).toBe('stable');
  expect(deliveryCounts.encoding).toBe(count+1);
  await vi.advanceTimersByTimeAsync(3000);
  expect(set.mock.calls.map(c=>c[0].id)).toEqual(['stable','stable']);
  expect(store.size).toBe(0);
});
it('holds labels behind parent creation and respects withdrawal while pending',async()=>{
  const gate=deferred();
  commit.mockReturnValueOnce(gate.promise);
  const entry=recordScanSample(meta,{...attempt})!;
  const job=scheduleScanLabels('alice',[entry],saved);
  await vi.advanceTimersByTimeAsync(9000);
  job.cancel();gate.resolve();await vi.advanceTimersByTimeAsync(0);
  expect(write).not.toHaveBeenCalled();
  commit.mockRejectedValueOnce({code:'permission-denied'});
  const before=deliveryCounts.permission;
  recordScanSample(meta,{...attempt});
  await vi.advanceTimersByTimeAsync(20000);
  expect(deliveryCounts.permission).toBe(before+1);expect(commit).toHaveBeenCalledTimes(2);
});

function deferred(){
  let resolve!:()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  return {promise,resolve};
}

it('deduplicates repeated completion callbacks and persists production evidence',async()=>{
  const event={...attempt,trace:{threshold:.2,response:'failed' as const}};
  const first=recordScanSample(meta,event);
  expect(recordScanSample(meta,event)).toEqual(first);
  expect(recordScanSample({...meta,session:'different'},event)).toBeNull();
  expect(commit).toHaveBeenCalledOnce();
  expect(set.mock.calls[0][1]).toMatchObject({evidence:{v:2,response:'failed',capture:'gallery'}});
  await vi.advanceTimersByTimeAsync(0);
});

it('distinguishes held suspicion from presentation and preserves threshold precision',async()=>{
  const {describe:extract}=await import('./samples');
  for(const confidence of [.4499,.4501]){
    const event={kind:'odometer' as const,source:'camera' as const,frames:1,seconds:1,journal:true,
      trace:{threshold:.45,decision:'hold' as const,reason:'history' as const,response:'cancelled' as const},
      result:{status:'read' as const,values:{odometer:'574000'},confidence}};
    expect(extract(event)).toMatchObject({offered:null,local:'574000',raw:confidence,delivery:'none'});
    expect(extract({...event,trace:{...event.trace,presented:true}}).offered).toBe('574000');
  }
});

it('records assisted OCR evidence without exposing human-confirmed guesses to automatic learning',async()=>{
  const event={kind:'odometer' as const,source:'file' as const,frames:1,seconds:1,journal:true,
    confirmed:true,trace:{threshold:.45,response:'confirmed' as const,presented:true},
    result:{status:'read' as const,values:{odometer:'574000'},confidence:.71}};
  const entry=recordScanSample(meta,event)!;
  expect(entry).toMatchObject({outcome:'unreadable',guess:null,origin:'localConfirmed'});
  expect(set.mock.calls[0][1]).toMatchObject({guess:null,outcome:'unreadable',confidence:null,
    evidence:{response:'confirmed',local:'574000',offered:'574000',delivery:'local'}});
  const provenance={total:'manual' as const,liters:'manual' as const,price:'manual' as const,
    odometer:'localConfirmed' as const,applied:4,multiple:false};
  scheduleScanLabels('alice',[{...entry,provenance}],{odometer:'574000'});
  await vi.advanceTimersByTimeAsync(6000);
  expect(updates[0].data).toMatchObject({final:'574000',result:'manual',provenance});
});
