import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { deleteReport, reportDetail, updateOffers } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json(await reportDetail((await params).id));
});

/** Choose which programs (services with a payment link) the athlete can buy from their report. */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'performance:use');
  return json({ report: await updateOffers((await params).id, await readJson(req, 4_000)) });
});

export const DELETE = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'data:delete');
  await deleteReport((await params).id);
  return json({ ok: true });
});
