export type Shape = { id: string; kind: 'line' | 'arrow' | 'circle'; x1: number; y1: number; x2: number; y2: number };
export type Mark = { id: string; time: number; phase: string; comment: string; shapes: Shape[] };
import type { JumpAttempt } from '../shared/contracts';
export type JumpVideo = { ownerId?:string; id: string; attemptId: string; name: string; file: Blob; marks: Mark[]; attemptSnapshot?: JumpAttempt };

const databaseName = 'lyokha-jump-video';
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('videos', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('videos', mode);
    const request = action(tx.objectStore('videos'));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onerror = () => { db.close(); reject(tx.error); };
    tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Операция отменена')); };
  });
}
export const videoStore = {
  list: () => transaction<JumpVideo[]>('readonly', store => store.getAll()),
  put: (video: JumpVideo) => transaction<IDBValidKey>('readwrite', store => store.put(video)),
  remove: (id: string) => transaction<undefined>('readwrite', store => store.delete(id)),
};
