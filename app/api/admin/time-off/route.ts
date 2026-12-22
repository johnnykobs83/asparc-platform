import { addTimeOff, listTimeOff } from '@/lib/bookings/time-off';
import { error, handler, json, readJson, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/** Upcoming time off (leave, sick days, clinic closures), each with any bookings that clash. */
export const GET = handler(async (req) => {
  await requireAdmin(req);
  try {
    return json({ ready: true, time_off: await listTimeOff() });
  } catch (e) {
    if (/practitioner_time_off|PGRST205|does not exist|42P01/i.test(String(e))) return json({ ready: false, time_off: [] });
    throw e;
  }
});

/** Block out days, a week or part of a day. Any staff member can (e.g. to mark themselves sick). */
export const POST = handler(async (req) => {
  const s = await requireAdmin(req, 'bookings:write');
  try {
    return json(await addTimeOff(await readJson(req), s.email), 201);
  } catch (e) {
    if ((e as { status?: number }).status === 404) return error('Practitioner not found', 404);
    throw e;
  }
});
