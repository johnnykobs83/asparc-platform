import { handler, json, requireAdmin } from '@/lib/http/respond';
import { clientPrograms } from '@/lib/training/client-programs';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** Every program this client has been sent: Training IQ, testing reports and movement reports. */
export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'clients:view');
  return json({ programs: await clientPrograms((await params).id) });
});
