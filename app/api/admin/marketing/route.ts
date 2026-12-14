import { handler, json, requireAdmin } from '@/lib/http/respond';
import { marketingOverview } from '@/lib/marketing/admin';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await requireAdmin(req, 'marketing:manage');
  return json(await marketingOverview());
});
