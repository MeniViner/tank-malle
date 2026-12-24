// Check every RGB channel until the first nonzero pixel. Alpha is not light.
// No threshold on mean brightness, contrast or the fraction of lit digits.
export function black(data:ArrayLike<number>){
  for(let i=0;i<data.length;i+=4)if(data[i] || data[i+1] || data[i+2])return false;
  return true;
}

export function playbackFrame(total:number,dropped:number){
  const displayed=total-dropped;
  return Number.isSafeInteger(displayed) && displayed>0 ? displayed : NaN;
}
