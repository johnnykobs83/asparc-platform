import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { createAnalysis, listAnalyses } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Saved movement analyses, newest first. ?customer_id= for one client. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'movement:use');
  const url = new URL(req.url);
  return json({ analyses: await listAnalyses({ customer_id: url.searchParams.get('customer_id'), limit: 200 }) });
});

/** The phone saves an analysis: scored, AI commentary written, upload links returned. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'movement:use');
  return json(await createAnalysis(await readJson(req, 64_000), s), 201);
});
