import { handler, json, requireAdmin } from '@/lib/http/respond';
import { BANK_TRANSFER_OVER_CENTS, bankReady, getBankSettings, listTransfers } from '@/lib/payments/bank-transfer';

export const dynamic = 'force-dynamic';

/** Bank transfers clients said they'd make, newest first, plus the PayID settings. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'revenue:view');
  const settings = await getBankSettings();
  try {
    return json({ ready: true, live: bankReady(settings), over_cents: BANK_TRANSFER_OVER_CENTS, settings, transfers: await listTransfers() });
  } catch (e) {
    if (/bank_transfers|PGRST205|does not exist|42P01/i.test(String(e))) return json({ ready: false, live: false, over_cents: BANK_TRANSFER_OVER_CENTS, settings, transfers: [] });
    throw e;
  }
});
