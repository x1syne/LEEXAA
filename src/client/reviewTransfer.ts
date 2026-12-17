import { z } from 'zod';
import type { JumpAttempt } from '../shared/contracts';
import type { JumpVideo } from './videoStore';

const coordinate = z.number().min(0).max(1);
const shape = z.object({ id: z.string().max(100), kind: z.enum(['line', 'arrow', 'circle']), x1: coordinate, y1: coordinate, x2: coordinate, y2: coordinate });
const mark = z.object({ id: z.string().max(100), time: z.number().min(0).max(86400), phase: z.string().max(100), comment: z.string().max(1000), shapes: z.array(shape).max(500) });
const attemptSchema = z.object({ id: z.string().max(100), method: z.enum(['reach', 'flight']), jumpType: z.enum(['standing', 'approach']), standingReachCm: z.number().optional(), jumpTouchCm: z.number().optional(), flightTimeS: z.number().optional(), note: z.string().max(1000), occurredAt: z.string().max(100).refine(value => !Number.isNaN(Date.parse(value))), heightCm: z.number().min(0).max(500), calculationVersion: z.string().max(100), protocol: z.string().max(100) });
const manifestSchema = z.object({ version: z.literal(1), name: z.string().max(255), type: z.string().max(100), attempt: attemptSchema, marks: z.array(mark).max(5000) });
const maxVideoSize = 100 * 1024 * 1024;
const maxManifestSize = 2 * 1024 * 1024;
const magic = 'LJ01';

export async function createReviewFile(video: JumpVideo, attempt: JumpAttempt): Promise<Blob> {
  if (video.file.size > maxVideoSize || video.file.size === 0) throw new Error('Размер видео должен быть от 1 байта до 100 МБ');
  const metadata = manifestSchema.parse({ version: 1, name: video.name, type: video.file.type, attempt, marks: video.marks });
  const bytes = new TextEncoder().encode(JSON.stringify(metadata));
  if (bytes.length > maxManifestSize) throw new Error('Слишком много пометок');
  const header = new Uint8Array(8);
  header.set(new TextEncoder().encode(magic));
  new DataView(header.buffer).setUint32(4, bytes.length, false);
  return new Blob([header, bytes, video.file], { type: 'application/octet-stream' });
}

export async function readReviewFile(file: Blob): Promise<JumpVideo> {
  if (file.size < 9 || file.size > maxVideoSize + maxManifestSize + 8) throw new Error('Недопустимый размер файла разбора');
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (new TextDecoder().decode(header.slice(0, 4)) !== magic) throw new Error('Неизвестный формат файла разбора');
  const length = new DataView(header.buffer).getUint32(4, false);
  if (!length || length > maxManifestSize || 8 + length >= file.size || file.size - 8 - length > maxVideoSize) throw new Error('Файл разбора повреждён');
  const manifest = manifestSchema.parse(JSON.parse(await file.slice(8, 8 + length).text()));
  if (manifest.type && !manifest.type.startsWith('video/')) throw new Error('Файл разбора не содержит видео');
  const name = `${manifest.name.slice(0, 220)} · полученный разбор`;
  return { id: crypto.randomUUID(), attemptId: manifest.attempt.id, name, file: file.slice(8 + length, file.size, manifest.type || 'application/octet-stream'), marks: manifest.marks, attemptSnapshot: manifest.attempt };
}
