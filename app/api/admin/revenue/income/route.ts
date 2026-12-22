import { addIncome } from '@/lib/finance/revenue-report';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/** Record one-off income with no booking, invoice or online payment behind it. */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'revenue:view');
  try {
    return json({ income: await addIncome(await readJson(req), s.email) }, 201);
  } catch (e) {
    if (/other_income|PGRST205|42P01|does not exist/i.test(String(e))) return json({ error: 'Recording other income needs one database update first. Ask Claude to apply the booking payments migration.' }, 503);
    throw e;
  }
});
