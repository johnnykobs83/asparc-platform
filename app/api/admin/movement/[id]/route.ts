import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { deleteReport, reportDetail, updateReport } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';
type Ctx = { params: Promise<{ id: string }> };

/** One report with its tests and the suggested (staff-only) program. */
export const GET = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  return json(await reportDetail((await params).id));
});

/** Change the athlete, storage consent or paid offer. */
export const PATCH = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'movement:use');
  return json({ report: await updateReport((await params).id, await readJson(req, 4_000)) });
});

/** Deletes the report, its tests and every stored video, image and PDF. Owner only. */
export const DELETE = handler(async (req, { params }: Ctx) => {
  await requireAdmin(req, 'data:delete');
  await deleteReport((await params).id);
  return json({ ok: true });
});
