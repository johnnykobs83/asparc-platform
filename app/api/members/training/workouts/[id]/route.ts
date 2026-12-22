import { assertSameOrigin, handler, json } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { deleteWorkout, trainingMember } from '@/lib/training/member';

export const dynamic = 'force-dynamic';

/** Remove a session logged by mistake (own logs only). */
export const DELETE = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  assertSameOrigin(req);
  const m = await trainingMember(req);
  const id = (await params).id;
  return training(async () => {
    await deleteWorkout(m, id);
    return json({ ok: true });
  });
});
