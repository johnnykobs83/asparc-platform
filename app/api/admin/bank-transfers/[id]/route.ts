import { z } from 'zod';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { cancelTransfer, markReceived } from '@/lib/payments/bank-transfer';

export const dynamic = 'force-dynamic';

const Body = z.object({ action: z.enum(['received', 'cancel']), note: z.string().trim().max(300).optional() });

/** Tick a transfer off once the money is in the bank (records the payment), or cancel it. */
export const POST = handler(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const s = await requireAdmin(req, 'revenue:view');
  const { id } = await ctx.params;
  const b = Body.parse(await readJson(req));
  if (b.action === 'received') return json(await markReceived(id, s.email));
  return json({ transfer: await cancelTransfer(id, b.note ?? null) });
});
