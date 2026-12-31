import { execFile } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { readFrame } from './changes.mjs';
import { discover } from './discover.mjs';
import { annotate } from './annotations.mjs';

const exec = promisify(execFile);
const script = fileURLToPath(new URL('./vision-ocr.swift', import.meta.url));

export async function appleVision(path, languages = []) {
  if (process.platform !== 'darwin') throw new Error('Apple Vision requires macOS; use annotate for external OCR observations');
  if (languages.some(lang => !/^[a-z]{2,3}(-[a-zA-Z]{2,4})*$/.test(lang))) throw new Error('Invalid OCR language');
  const { stdout } = await exec('swift', [script, resolve(path), ...languages], {
    timeout: 120000, maxBuffer: 8 * 1024 * 1024,
  });
  return JSON.parse(stdout);
}

export async function recognize(path, provider = appleVision, reader = readFrame) {
  const [frame, observations] = await Promise.all([reader(path), provider(path)]);
  if (!Array.isArray(observations)) throw new Error('Expected OCR observation array');
  for (const { confidence } of observations) {
    if (confidence != null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) {
      throw new Error('Expected OCR confidence between 0 and 1');
    }
  }
  const result = annotate(discover(frame), observations);
  const review = result.unresolved.map((_, index) => ({ reason: 'UNRESOLVED', index }));
  for (const candidate of result.candidates) {
    if (candidate.labelStatus === 'CONFLICT') review.push({ reason: 'CONFLICT', id: candidate.id });
    else if (candidate.evidence.some(e => e.confidence == null || e.confidence < 0.8)) {
      review.push({ reason: 'LOW_OR_UNKNOWN_CONFIDENCE', id: candidate.id });
    }
  }
  return { ...result, review, textSummary: { detected: observations.length,
    associated: observations.length - result.unresolved.length, unresolved: result.unresolved.length } };
}
