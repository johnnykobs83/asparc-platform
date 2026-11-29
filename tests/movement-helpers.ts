import assert from 'node:assert/strict';
import { POST as createPOST } from '../app/api/admin/movement/route';
import { POST as testPOST } from '../app/api/admin/movement/[id]/tests/route';
import { POST as composePOST } from '../app/api/admin/movement/[id]/compose/route';
import { POST as finalizePOST } from '../app/api/admin/movement/[id]/finalize/route';
import { GET as reportGET } from '../app/report/movement/[token]/route';
import { ctx, req } from './helpers';

/** A testing session for one client: add analysed tests, then finish to get the athlete's report page. */
export async function movementSession(cookie: string, customerId: string) {
  const r = await createPOST(req('/api/admin/movement', { cookie, body: { customer_id: customerId, storage_consent: false } }));
  assert.equal(r.status, 201);
  const { report } = (await r.json()) as { report: { id: string } };
  return {
    id: report.id,
    add: async (summary: unknown) => {
      const t = await testPOST(req('/x', { cookie, body: { summary } }), ctx(report.id));
      assert.equal(t.status, 201);
      return (await t.json()) as { test: { id: string; created_at: string }; history: unknown[]; rubric: { results: { label: string; value: string }[] } };
    },
    finishHtml: async () => {
      await composePOST(req('/x', { cookie, body: {} }), ctx(report.id));
      const fin = (await (await finalizePOST(req('/x', { cookie, body: {} }), ctx(report.id))).json()) as { link: string };
      return (await reportGET(req('/r'), { params: Promise.resolve({ token: fin.link.split('/report/movement/')[1] }) })).text();
    },
  };
}
