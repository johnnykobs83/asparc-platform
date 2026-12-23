import { ImportBatch, checkImport, importBatch } from '@/lib/clients/import';
import { HttpError, handler, json, readJson, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Bulk client import (Cliniko). The dashboard maps the export in the browser and sends up to 250 rows at a time.
 * action "check": who is already in ASPARC. action "import": add the new ones with their history note.
 */
export const POST = handler(async (req) => {
  const session = await requireAdmin(req, 'clients:import');
  const body = ImportBatch.safeParse(await readJson(req, 1_500_000));
  if (!body.success) throw new HttpError(422, 'Send between 1 and 250 rows at a time.');
  if (body.data.action === 'check') return json(await checkImport(body.data.rows));
  try {
    return json(await importBatch(body.data.rows, { id: session.sub, name: session.name ?? session.email }, body.data.tag));
  } catch (e) {
    if (e instanceof Error && /external_ref|tags/.test(e.message)) throw new HttpError(503, 'Client import needs one database step first (migrations 20261223000028 and 000029).');
    throw e;
  }
});
