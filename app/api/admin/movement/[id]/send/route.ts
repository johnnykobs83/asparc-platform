import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { resendReport } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
type Ctx = { params: Promise<{ id: string }> };

/** A fresh 30-day link (the old one stops working), emailed unless send_email is false. */
export const POST = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  return json(await resendReport((await params).id, await readJson(req)));
});
