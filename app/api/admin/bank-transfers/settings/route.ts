import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { saveBankSettings } from '@/lib/payments/bank-transfer';

export const dynamic = 'force-dynamic';

/** The PayID / bank details clients pay to. Owner only – it decides where client money goes. */
export const PUT = handler(async (req) => {
  const s = await requireAdmin(req, 'finance:manage');
  return json({ settings: await saveBankSettings(await readJson(req), s.email) });
});
