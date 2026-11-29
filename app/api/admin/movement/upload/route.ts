import { env } from '@/lib/config/env';
import { error, handler, json, requireAdmin } from '@/lib/http/respond';
import { readStored, writeLocal } from '@/lib/storage/files';

export const dynamic = 'force-dynamic';

/**
 * Local/test storage only. In production the phone uploads straight to the
 * private Supabase bucket with a signed link, and this route answers 404.
 */
export const PUT = handler(async (req) => {
  if (env.dataBackend === 'supabase') return error('Not found', 404);
  await requireAdmin(req, 'movement:use');
  const p = new URL(req.url).searchParams.get('path') ?? '';
  const form = await req.formData();
  const file = [...form.values()].find((v): v is File => typeof v === 'object' && v !== null && 'arrayBuffer' in v);
  if (!file) return error('No file', 400);
  await writeLocal(p, Buffer.from(await file.arrayBuffer()));
  return json({ ok: true });
});

export const GET = handler(async (req) => {
  if (env.dataBackend === 'supabase') return error('Not found', 404);
  const p = new URL(req.url).searchParams.get('path') ?? '';
  const bytes = await readStored(p);
  if (!bytes) return error('Not found', 404);
  const type = p.endsWith('.pdf') ? 'application/pdf' : p.endsWith('.jpg') ? 'image/jpeg' : p.endsWith('.webm') ? 'video/webm' : 'video/mp4';
  return new Response(new Uint8Array(bytes), { headers: { 'Content-Type': type, 'Cache-Control': 'private, no-store' } });
});
