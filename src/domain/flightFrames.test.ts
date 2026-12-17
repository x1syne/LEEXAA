import {it,expect} from 'vitest';
import {timing,frameAt} from './flightFrames';

it('uses original variable timestamps independently of approach and playback rate',()=>{
  const frames=[0,.04,.12,.19,.32,.49,.59];
  expect(timing(frames,{start:0,up:2,down:6}).duration).toBe(.47);
  expect(timing(frames,{up:2,down:6}).duration).toBe(.47);
  expect(frameAt(frames,.31)).toBe(3);
  expect(frameAt(frames,.32)).toBe(4);
});
it('rejects reversed, missing and out-of-range markers',()=>{
  for(const p of [{up:1},{start:1,up:0,down:2},{up:2,down:1},{up:0,down:3},{up:0,down:7}])
    expect(timing([0,.1,.25,3],p).error).toBeTruthy();
});
