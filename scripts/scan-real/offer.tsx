// Browser-only companion to the real-worker platform test. No form or persistence.
import {createRoot} from 'react-dom/client';
import {PhotoReader} from '../../src/components/scan/PhotoReader';

export async function measure(){
  if(import.meta.env.MODE!=='e2e')throw Error('local e2e only');
  const node=document.createElement('section');
  document.body.appendChild(node);
  const root=createRoot(node);
  let count=0,started=0,offered=0,confirmed=0,approved=0;
  const rows:number[][]=[];
  const original=window.Worker;
  window.Worker=class {
    onmessage?:(event:MessageEvent)=>void;
    postMessage(){
      if(!count)started=performance.now();
      const data=++count===2?{status:'unreadable',candidates:0}:
        {status:'read',values:{odometer:'174200'},confidence:.8};
      setTimeout(()=>this.onmessage?.(new MessageEvent('message',{data})),30);
    }
    terminate(){}
  } as unknown as typeof Worker;
  try{
    for(let i=0;i<22;i++){
      count=0;
      await new Promise<void>((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('No offer')),5000);
        root.render(<PhotoReader key={i} autoOpen kind="odometer" cloudEnabled={false}
          context={{lastOdometer:174000}}
          onDiagnostic={event=>{
            if(event!=='suggest')return;
            offered=performance.now();
            setTimeout(()=>{
              const button=node.querySelector<HTMLButtonElement>('[role=group] button');
              if(!button){reject(Error('No confirmation control'));return;}
              approved++;
              confirmed=performance.now();
              button.click();
            },100);
          }}
          onRead={v=>{
            clearTimeout(timeout);
            if(approved!==i+1 || count!==3 || !('odometer' in v) || v.odometer!=='174200'){
              reject(Error('Unexpected delivery'));return;
            }
            rows.push([offered-started,confirmed-offered,performance.now()-confirmed]);
            resolve();
          }}/>);
      });
    }
  }finally{root.unmount();node.remove();window.Worker=original;}
  return rows.slice(2);
}
