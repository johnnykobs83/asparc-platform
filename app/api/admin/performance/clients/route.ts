import { handler, json, requireAdmin } from '@/lib/http/respond';
import { searchClients } from '@/lib/performance/service';

export const dynamic = 'force-dynamic';

/** Clients to test: ?q= searches name, email and mobile; empty lists the most recent. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'performance:use');
  const url = new URL(req.url);
  return json({ clients: await searchClients(url.searchParams.get('q'), Number(url.searchParams.get('limit')) || 20) });
});
