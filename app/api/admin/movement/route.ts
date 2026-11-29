import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { createReport, listReports } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';

/** Movement Analysis reports (testing sessions), newest first, with their tests. ?customer_id= for one client. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'movement:use');
  const url = new URL(req.url);
  return json({ reports: await listReports({ customer_id: url.searchParams.get('customer_id'), limit: 200 }) });
});

/** Starts a testing session for an athlete; it's saved to their profile straight away. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'movement:use');
  return json({ report: await createReport(await readJson(req, 8_000), s) }, 201);
});
