import { handler, json, requireAdmin } from '@/lib/http/respond';
import { listReports } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  const u = new URL(req.url);
  return json({ reports: await listReports({ customer_id: u.searchParams.get('customer_id'), session_id: u.searchParams.get('session_id') }) });
});
