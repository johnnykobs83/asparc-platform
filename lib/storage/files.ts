import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { env } from '../config/env';
import { fetchWithTimeout } from '../integrations/log';

/**
 * Private file storage for Movement Analysis videos and reports.
 * Production: a private Supabase Storage bucket. Phones upload straight to it
 * with a short-lived signed URL (Vercel can't take large request bodies), and
 * files are only ever read through short-lived signed links.
 * Local/test: files on disk under .data/storage, uploaded through our own route.
 */
export const BUCKET = 'movement';
const supa = () => env.dataBackend === 'supabase';
const headers = () => ({ Authorization: `Bearer ${env.supabaseServiceKey}`, apikey: env.supabaseServiceKey });
const localRoot = () => (env.localDbPath === ':memory:' ? path.join(tmpdir(), 'asparc-test-storage') : path.join(path.dirname(path.resolve(env.localDbPath)), 'storage'));
const safe = (p: string) => {
  if (!/^[a-z0-9][a-z0-9/_.-]{2,200}$/i.test(p) || p.includes('..')) throw new Error('Invalid file path');
  return p;
};

/** A URL the phone can PUT the file to (valid for 2 hours). */
export async function uploadUrl(p: string): Promise<{ url: string; method: 'PUT'; headers: Record<string, string> }> {
  safe(p);
  if (!supa()) return { url: `/api/admin/movement/upload?path=${encodeURIComponent(p)}`, method: 'PUT', headers: {} };
  const res = await fetchWithTimeout(`${env.supabaseUrl}/storage/v1/object/upload/sign/${BUCKET}/${p}`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: '{}', timeoutMs: 15_000 });
  if (!res.ok) throw new Error(`Storage upload link failed (${res.status}): ${(await res.text().catch(() => '')).slice(0, 200)}`);
  const { url } = (await res.json()) as { url: string };
  return { url: `${env.supabaseUrl}/storage/v1${url}`, method: 'PUT', headers: { 'x-upsert': 'true' } };
}

/** A short-lived link to view or download a stored file. */
export async function signedUrl(p: string, expiresIn = 3600, download?: string): Promise<string> {
  safe(p);
  if (!supa()) return `/api/admin/movement/upload?path=${encodeURIComponent(p)}`;
  const res = await fetchWithTimeout(`${env.supabaseUrl}/storage/v1/object/sign/${BUCKET}/${p}`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn }), timeoutMs: 15_000 });
  if (!res.ok) throw new Error(`Storage link failed (${res.status})`);
  const { signedURL } = (await res.json()) as { signedURL: string };
  const url = `${env.supabaseUrl}/storage/v1${signedURL}`;
  return download ? `${url}&download=${encodeURIComponent(download)}` : url;
}

export async function readStored(p: string): Promise<Buffer | null> {
  safe(p);
  if (!supa()) return readFile(path.join(localRoot(), p)).catch(() => null);
  const res = await fetchWithTimeout(`${env.supabaseUrl}/storage/v1/object/${BUCKET}/${p}`, { headers: headers(), timeoutMs: 30_000 });
  if (!res.ok) return null;
  return Buffer.from(await res.arrayBuffer());
}

export async function existsStored(p: string): Promise<boolean> {
  safe(p);
  if (!supa()) return (await readStored(p)) !== null;
  const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
  const name = p.slice(p.lastIndexOf('/') + 1);
  const res = await fetchWithTimeout(`${env.supabaseUrl}/storage/v1/object/list/${BUCKET}`, { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: dir, search: name, limit: 5, offset: 0 }), timeoutMs: 15_000 });
  if (!res.ok) return false;
  const rows = (await res.json()) as { name: string }[];
  return rows.some((x) => x.name === name);
}

/** Local/test backend only: store an uploaded file. */
export async function writeLocal(p: string, bytes: Buffer): Promise<void> {
  safe(p);
  if (supa()) throw new Error('Direct uploads are only used without Supabase');
  const full = path.join(localRoot(), p);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes);
}

export async function removeStored(paths: string[]): Promise<void> {
  const list = paths.filter(Boolean).map(safe);
  if (!list.length) return;
  if (!supa()) {
    for (const p of list) await rm(path.join(localRoot(), p), { force: true });
    return;
  }
  await fetchWithTimeout(`${env.supabaseUrl}/storage/v1/object/${BUCKET}`, { method: 'DELETE', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: list }), timeoutMs: 15_000 });
}
