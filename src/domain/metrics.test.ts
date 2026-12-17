import { describe, expect, it } from 'vitest';
import { calcJump, goalProgress, volumeKgReps } from './metrics';
import type { JumpInput, PerformedSet } from '../shared/contracts';

const reach: JumpInput = {
  method: 'reach', jumpType: 'approach', standingReachCm: 240,
  jumpTouchCm: 312, note: '',
};

describe('calcJump', () => {
  it('calculates jump-and-reach in centimetres and identifies its protocol', () => {
    expect(calcJump(reach)).toEqual({
      heightCm: 72, calculationVersion: 'reach-v1', protocol: 'reach-approach-v1',
    });
  });

  it('uses the standing reach recorded in each attempt', () => {
    const previous = calcJump({ ...reach, standingReachCm: 236, jumpTouchCm: 308 });
    const current = calcJump(reach);
    expect(current.heightCm - previous.heightCm).toBe(0);
  });

  it('uses real flight time in seconds and converts metres to centimetres', () => {
    const result = calcJump({ method: 'flight', jumpType: 'standing', flightTimeS: 0.65, note: '' });
    expect(result.heightCm).toBeCloseTo(51.7913703125, 10);
    expect(result.calculationVersion).toBe('flight-v1');
    expect(result.protocol).toBe('flight-standing-v1');
  });

  it('keeps standing and approach test protocols distinct', () => {
    expect(calcJump({ ...reach, jumpType: 'standing' }).protocol).not.toBe(calcJump(reach).protocol);
  });

  it('allows a zero difference between valid reach measurements', () => {
    expect(calcJump({ ...reach, jumpTouchCm: 240 }).heightCm).toBe(0);
  });

  it.each([undefined, NaN, Infinity, -1, 0, 501])('rejects invalid standing reach %s', standingReachCm => {
    expect(() => calcJump({ ...reach, standingReachCm })).toThrow();
  });

  it.each([undefined, NaN, Infinity, 239, 501])('rejects invalid jump touch %s', jumpTouchCm => {
    expect(() => calcJump({ ...reach, jumpTouchCm })).toThrow();
  });

  it.each([undefined, NaN, Infinity, -1, 0, 2.01, 650])('rejects invalid or wrongly scaled flight time %s', flightTimeS => {
    expect(() => calcJump({ method: 'flight', jumpType: 'standing', flightTimeS, note: '' })).toThrow();
  });

  it('rejects unknown runtime method and jump type', () => {
    expect(() => calcJump({ ...reach, method: 'unknown' } as unknown as JumpInput)).toThrow();
    expect(() => calcJump({ ...reach, jumpType: 'unknown' } as unknown as JumpInput)).toThrow();
  });
});

describe('goalProgress', () => {
  it('measures progress from baseline rather than dividing current by goal', () => {
    expect(goalProgress(308, 312, 320)).toBeCloseTo(1 / 3, 12);
  });

  it('preserves regression and overshoot for the caller', () => {
    expect(goalProgress(308, 304, 320)).toBeCloseTo(-1 / 3, 12);
    expect(goalProgress(308, 326, 320)).toBe(1.5);
  });

  it.each([[308, 312, 308], [308, 312, 300], [NaN, 312, 320], [308, Infinity, 320], [-1, 312, 320]])(
    'rejects invalid baseline/current/target %s/%s/%s', (baseline, current, target) => {
      expect(() => goalProgress(baseline, current, target)).toThrow();
    },
  );
});

describe('volumeKgReps', () => {
  const set: PerformedSet = { exerciseVersionId: 'v1', setIndex: 0, reps: 6, loadKg: 80 };

  it('sums external load multiplied by repetitions in kg·reps', () => {
    expect(volumeKgReps([set, { ...set, setIndex: 1, reps: 5, loadKg: 82.5 }])).toBe(892.5);
  });

  it('accepts empty workouts and bodyweight recorded as zero external load', () => {
    expect(volumeKgReps([])).toBe(0);
    expect(volumeKgReps([{ ...set, loadKg: 0 }])).toBe(0);
  });

  it.each([{ reps: -1 }, { reps: 1.5 }, { reps: Infinity }, { reps: 10001 }, { loadKg: -1 }, { loadKg: NaN }, { loadKg: 2001 }])(
    'rejects invalid load or repetitions %j', invalid => {
      expect(() => volumeKgReps([{ ...set, ...invalid }])).toThrow();
    },
  );
});
