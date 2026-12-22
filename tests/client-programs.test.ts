import assert from 'node:assert/strict';
import { test } from 'node:test';
import { db } from '../lib/db';
import { clientPrograms } from '../lib/training/client-programs';
import { listReportPrograms, toPhases } from '../lib/training/sent';
import { memberReports } from '../lib/members/reports';
import { bookFabHtml, bookHref } from '../lib/site/book-cta';
import { freshDb } from './helpers';

const PHASES = [{ weeks: 'Weeks 1–2', focus: 'Foundations', items: [{ id: 'x', name: 'Goblet squat', dose: '3 × 8', cue: 'Chest proud' }, { bogus: true }] }];

test('every program a client was sent appears on their profile, whatever the source', async () => {
  freshDb();
  const repo = db();
  const c = await repo.insert('customers', { full_name: 'Jimmy Foley', email: 'jimmy@example.com' } as never);
  const other = await repo.insert('customers', { full_name: 'Someone Else', email: 'else@example.com' } as never);
  const prog = await repo.insert('training_programs', { name: 'Off-season block', description: null, goals: [], weeks: 6, structure: { days: [], phases: [], activities: [] }, is_template: false, template_id: null, archived: false, created_by: 'coach@asparc' } as never);
  await repo.insert('training_assignments', { program_id: prog.id, customer_id: c.id, start_date: '2026-12-01', status: 'active', created_by: 'coach@asparc' } as never);
  await repo.insert('perf_reports', { session_id: '00000000-0000-4000-8000-000000000001', customer_id: c.id, athlete_name: 'Jimmy Foley', status: 'ready', program: [], program_shared: PHASES, program_shared_at: '2026-12-18T11:27:02Z', program_shared_by: 'kobiela.john@gmail.com', viewed_at: '2026-12-18T11:27:18Z', opt_in_choice: 'program' } as never);
  await repo.insert('movement_reports', { customer_id: c.id, athlete_name: 'Jimmy Foley', status: 'ready', program: [], program_shared: PHASES, program_shared_at: '2026-12-17T10:00:00Z', program_shared_by: 'staff@asparc' } as never);
  await repo.insert('movement_reports', { customer_id: c.id, athlete_name: 'Jimmy Foley', status: 'ready', program: [], program_shared: null, program_shared_at: null } as never);
  await repo.insert('perf_reports', { session_id: '00000000-0000-4000-8000-000000000001', customer_id: other.id, athlete_name: 'Someone Else', status: 'ready', program: [], program_shared: PHASES, program_shared_at: '2026-12-19T00:00:00Z' } as never);

  const list = await clientPrograms(c.id);
  assert.deepEqual(list.map((p) => p.source).sort(), ['movement', 'performance', 'training_iq']);
  const perf = list.find((p) => p.source === 'performance')!;
  assert.equal(perf.status, 'started');
  assert.equal(perf.sent_by, 'kobiela.john@gmail.com');
  assert.equal(perf.phases![0].items.length, 1, 'malformed items are dropped');
  assert.equal(list.find((p) => p.source === 'movement')!.status, 'not opened');
  assert.equal(list.find((p) => p.source === 'training_iq')!.name, 'Off-season block');

  const all = await listReportPrograms();
  assert.equal(all.length, 3);
  assert.equal(all[0].client_name, 'Someone Else', 'newest first');
});

test('toPhases tolerates junk', () => {
  assert.deepEqual(toPhases(null), []);
  assert.deepEqual(toPhases([{ items: 'no' }]), [{ weeks: undefined, focus: undefined, items: [] }]);
});

test('members see their own ready reports only', async () => {
  freshDb();
  const repo = db();
  const c = await repo.insert('customers', { full_name: 'A', email: 'a@example.com' } as never);
  await repo.insert('perf_reports', { session_id: '00000000-0000-4000-8000-000000000001', customer_id: c.id, athlete_name: 'A', status: 'ready', program: [], share_nonce: 'n1', share_expires_at: new Date(Date.now() + 86400000).toISOString() } as never);
  await repo.insert('perf_reports', { session_id: '00000000-0000-4000-8000-000000000001', customer_id: c.id, athlete_name: 'A', status: 'draft', program: [] } as never);
  await repo.insert('movement_reports', { customer_id: c.id, athlete_name: 'A', status: 'ready', program: [], share_nonce: 'n2', share_expires_at: '2020-01-01T00:00:00Z' } as never);
  const r = await memberReports({ customer_id: c.id });
  assert.equal(r.length, 2);
  assert.ok(r.find((x) => x.kind === 'performance')!.url?.includes('/report/performance/'));
  assert.equal(r.find((x) => x.kind === 'movement')!.url, null, 'expired link not offered');
  assert.deepEqual(await memberReports({ customer_id: null }), []);
});

test('book online links are tagged and escaped', () => {
  assert.equal(bookHref('training'), '/book?utm_source=asparc-training&utm_medium=app');
  const html = bookFabHtml('https://x.test/book?a="b"');
  assert.ok(html.includes('Book online') && html.includes('&quot;b&quot;') && !html.includes('"b"'));
});
