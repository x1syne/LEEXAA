import { describe, expect, it } from 'vitest';
import { nextFrameTime } from './frameNavigation';
describe('frame timestamp navigation', () => {
  it('moves through actual frame timestamps, including variable intervals', () => {
    const frames = [0, 0.04, 0.1, 0.14];
    expect(nextFrameTime(frames, 0.04, 1)).toBe(0.1);
    expect(nextFrameTime(frames, 0.1, -1)).toBe(0.04);
    expect(nextFrameTime(frames, 0, -1)).toBe(0);
    expect(nextFrameTime(frames, 0.14, 1)).toBe(0.14);
  });
});
