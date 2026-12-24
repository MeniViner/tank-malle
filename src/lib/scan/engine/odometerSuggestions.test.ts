import { describe, expect, it } from 'vitest';
import type { OdometerRead, Word } from './read';
import { odometerSuggestions } from './odometerSuggestions';

function row(digits:string, alternatives:Record<number,{digit:string;p:number}[]> = {}): OdometerRead {
  const word = { digits, dot:null, fit:.95, cells:[...digits].map((digit,i)=>({
    fit:.95, options:[{digit,p:.8},...(alternatives[i]??[])]
  })) } as Word;
  return {word,text:digits,value:Number(digits),confidence:.5};
}
describe('review-only odometer choices',()=>{
  it('uses a visually supported third digit to recover a plausible nearby reading',()=>{
    expect(odometerSuggestions([row('129456',{2:[{digit:'8',p:.5}]})],128100)).toEqual(['129456','128456']);
    expect(odometerSuggestions([row('139456',{1:[{digit:'2',p:.5}]})],129100)).toEqual(['129456']);
  });
  it('never invents an unsupported digit, truncates a row, or uses no history',()=>{
    expect(odometerSuggestions([row('138456')],128100)).toEqual([]);
    expect(odometerSuggestions([row('28456')],128100)).toEqual([]);
    expect(odometerSuggestions([row('129456')],null)).toEqual([]);
    expect(odometerSuggestions([row('138456',{1:[{digit:'2',p:.05}]})],128100)).toEqual([]);
  });
  it('deduplicates, limits to three, and rejects reversed or implausibly distant readings',()=>{
    expect(odometerSuggestions([row('128400'),row('128400'),row('128500'),row('128600'),row('128700'),row('127999'),row('140000')],128200)).toEqual(['128400','128500','128600']);
  });
});
