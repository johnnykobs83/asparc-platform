import { z } from 'zod';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { runReviewRequests, saveReviewSettings, sendReviewRequest } from '@/lib/marketing/reviews';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Save review-request settings. */
export const PUT = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  return json({ settings: await saveReviewSettings(await readJson(req), s.email) });
});

/** { appointment_id } sends one now; { run: true } sends everything that's due. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'marketing:manage');
  const b = z.union([z.object({ appointment_id: z.string().uuid() }), z.object({ run: z.literal(true) })]).parse(await readJson(req));
  if ('run' in b) return json(await runReviewRequests());
  return json({ request: await sendReviewRequest(b.appointment_id, s.email) }, 201);
});
