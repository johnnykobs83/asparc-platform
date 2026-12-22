import { handler, json, requireAdmin } from '@/lib/http/respond';
import { assignTargets } from '@/lib/training/clients';
import { training } from '@/lib/training/http';

export const dynamic = 'force-dynamic';

/** Who a program can be assigned to: clinic clients, Academy groups, Performance Testing teams and training groups. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'training:use');
  return training(async () => json(await assignTargets()));
});
