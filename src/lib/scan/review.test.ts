import { expect,it } from 'vitest';
import { reviewReason,decide } from './confirmation';
import { parseCloudReading } from './cloudReading';
import { readingKey } from './sampleStats';
import { savedOrigins } from './provenance';
import { typeReceiptField } from '../receipt';

it('requires review of jumps, historical readings, short first readings and ambiguous observations',()=>{
  for(const [odometer,last,review] of [['574000',174000,undefined],['173999',174000,undefined],
    ['1234',0,undefined],['174100',174000,'rival'],['174200',174000,'uncertain']] as const){
    const values={odometer},result={status:'read' as const,values,confidence:.98,review};
    expect(reviewReason(values,last,review)).not.toBe('none');
    expect(decide(decide(undefined,result,1,10,50,last).next,result,2,80,100,last).action).toBe('suggest');
  }
  expect(reviewReason({odometer:'574000'},570000)).toBe('none');
  expect(reviewReason({odometer:'574000'},0)).toBe('none');
});

it('reproduces the disputed arithmetic without inferring historical user actions',()=>{
  const state=typeReceiptField({pricePerLiter:'7.61',totalCost:'',liters:'',authored:[]},'totalCost','150.00');
  expect(readingKey('pump',{total:state.totalCost,liters:state.liters})).toBe('150.00|19.710');
  expect(savedOrigins(state,{total:'manual'},'unknown')).toMatchObject({liters:'derived',price:'suggested'});
  const authored=typeReceiptField(state,'liters','19.765');
  expect(savedOrigins(authored,{liters:'manual'},'restored')).toMatchObject({liters:'manual',price:'derived',total:'restored'});
  const parse=(liters:string,price:string|null)=>parseCloudReading('pump',JSON.stringify({total:'150.00',liters,price}),{});
  for(const price of [null,'7.59'])expect(parse('19.765',price)).toBeNull();
  expect(parse('19.710','7.61')).toEqual({total:'150.00',liters:'19.710'});
});
