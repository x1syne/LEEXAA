import { describe, expect, it } from 'vitest';
import { createReviewFile, readReviewFile } from './reviewTransfer';
import type { JumpAttempt } from '../shared/contracts';
const attempt: JumpAttempt = { id: 'a', method: 'reach', jumpType: 'approach', standingReachCm: 240, jumpTouchCm: 310, note: '', occurredAt: '2026-12-01T10:00:00Z', heightCm: 70, calculationVersion: 'reach-v1', protocol: 'reach-approach-v1' };
describe('review transfer', () => {
  it('round trips the video, attempt and trainer notes', async () => {
    const result = await readReviewFile(await createReviewFile({ id: 'v', attemptId: 'a', name: 'jump.webm', file: new Blob(['video'], { type: 'video/webm' }), marks: [{ id: 'm', time: 1, phase: 'Отрыв', comment: 'Смотри на стопу', shapes: [] }] }, attempt));
    expect(await result.file.text()).toBe('video');
    expect(result.attemptSnapshot).toMatchObject({ heightCm: 70, jumpType: 'approach' });
    expect(result.marks[0].comment).toBe('Смотри на стопу');
  });
  it('rejects invalid files without importing', async () => {
    await expect(readReviewFile(new Blob(['random']))).rejects.toThrow();
  });
});
