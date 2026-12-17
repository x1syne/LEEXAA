import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { videoStore } from './videoStore';

describe('local jump video storage', () => {
  it('retains the original video and timestamped annotations on later reads', async () => {
    const id = crypto.randomUUID();
    const file = new Blob(['original'], { type: 'video/mp4' });
    await videoStore.put({ id, attemptId: 'attempt-1', name: 'jump.mp4', file, marks: [] });
    const saved = (await videoStore.list()).find(item => item.id === id)!;
    await videoStore.put({ ...saved, marks: [{ id: 'm1', time: 1.25, phase: 'Отрыв', comment: 'Разгибание', shapes: [{ id: 's1', kind: 'arrow', x1: 0.1, y1: 0.2, x2: 0.4, y2: 0.5 }] }] });
    const restored = (await videoStore.list()).find(item => item.id === id)!;
    expect(await restored.file.text()).toBe('original');
    expect(restored.attemptId).toBe('attempt-1');
    expect(restored.marks[0]).toMatchObject({ time: 1.25, phase: 'Отрыв', comment: 'Разгибание', shapes: [{ kind: 'arrow', x2: 0.4 }] });
    await videoStore.remove(id);
    expect((await videoStore.list()).some(item => item.id === id)).toBe(false);
  });
});
