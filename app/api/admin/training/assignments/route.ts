import { handler, json, requireAdmin } from '@/lib/http/respond';
import { listAssignments } from '@/lib/training/clients';
import { training } from '@/lib/training/http';
import { listReportPrograms } from '@/lib/training/sent';

export const dynamic = 'force-dynamic';

/** Who is on which program, their current week and when they last logged a session – plus programs sent from testing reports. */
export const GET = handler(async (req) => {
  await requireAdmin(req, 'training:use');
  return training(async () => json({ assignments: await listAssignments(), report_programs: await listReportPrograms() }));
});
