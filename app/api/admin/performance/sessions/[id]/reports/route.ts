import { z } from 'zod';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { composeAll, composeReport } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;
type Ctx = { params: Promise<{ id: string }> };

/** Builds (or rebuilds) reports: one athlete with customer_id, or everyone with results. */
export const POST = handler(async (req, { params }: Ctx) => {
  const s = await requireAdmin(req, 'performance:use');
  const { customer_id } = z.object({ customer_id: z.string().uuid().optional() }).parse(await readJson(req, 2_000));
  const id = (await params).id;
  return json(customer_id ? { reports: [await composeReport(id, customer_id, s)] } : await composeAll(id, s), 201);
});
