import {createFrameReader,type ScanFrame} from './tracking';

const read=createFrameReader();
self.onmessage = (event: MessageEvent<ScanFrame>) => {
  try { self.postMessage(read(event.data)); }
  catch { self.postMessage({ status: 'unreadable', failure: 'worker' }); }
};
