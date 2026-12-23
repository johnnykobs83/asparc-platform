import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST } from '../app/api/admin/clients/import/route';
import { mapCliniko, parseCsv, splitEmergency, tidyName, formatPhone } from '../lib/clients/cliniko';
import { db } from '../lib/db';
import { adminCookie, freshDb, req } from './helpers';

const PATIENTS = `\uFEFFPatient ID,First Name,Last Name,Preferred First Name,Date of Birth,Email,Address1,Address2,Address3,Suburb,State,Postcode,Emergency Contact,Mobile Phones,Home Phones,Work Phones,Other Phones,Accepts email marketing,Created At,Last Appointment,Medical Alerts,Medicare Number
101,JANE,smith,,1990-02-03,Jane@Example.com,"1 Main St, Unit 2",,,Bundoora,VIC,3083,"Tom (husband) - 0411 222 333","=""0400 111 222""","=""""","=""""","=""""",true,2016-01-01 10:00:00 +1100,2023-05-01 09:00:00 +1000,Asthma,1234
102,Kid,Smith,,2015-13-40,jane@example.com,,,,,,,,"=""""","=""9464 1238""","=""""","=""""",false,2017-01-01 10:00:00 +1100,2019-01-01 09:00:00 +1100,,
104,Brother,Smith,,,,,,,,,,,"=""0400 111 222""","=""""","=""""","=""""",true,2018-01-01 10:00:00 +1100,,,
"=""837977672515585890""",Long,Id,,,long@example.com,,,,,,,,"=""""","=""""","=""""","=""""",true,2018-01-01 10:00:00 +1100,,,
103,Already,Here,,,,,,,,,,,"=""0499 000 111""","=""""","=""""","=""""",true,2018-01-01 10:00:00 +1100,,,
`;
const ATTENDEES = `Patient ID,Start Time,Appointment Type,Practitioner,Arrived,Cancellation Time,Note
"=""837977672515585890""",2023-05-01 09:00:00 +1000,Follow Up,John Kobiela,true,,
101,2023-05-01 09:00:00 +1000,Follow Up - Remedial Massage (approx. 30min),John Kobiela,true,,private note
101,2023-04-01 09:00:00 +1100,Follow Up - Remedial Massage (approx. 30min),John Kobiela,,2023-03-30 10:00:00 +1100,
999,2023-04-01 09:00:00 +1100,Other,Someone,true,,
`;

test('Cliniko exports map to clean client records without health details', () => {
  const m = mapCliniko(parseCsv(PATIENTS), parseCsv(ATTENDEES), '23 Dec 2026');
  assert.equal(m.clients.length, 5);
  const long = m.clients.find((c) => c.full_name === 'Long Id')!;
  assert.equal(long.external_ref, 'cliniko:837977672515585890', 'long Cliniko IDs are unwrapped');
  assert.equal(long.visits, 1);
  const [jane, kid] = m.clients;
  assert.equal(jane.full_name, 'Jane Smith');
  assert.equal(jane.email, 'jane@example.com');
  assert.equal(jane.phone, '0400 111 222');
  assert.equal(jane.address, '1 Main St, Unit 2, Bundoora VIC 3083');
  assert.deepEqual([jane.emergency_contact_name, jane.emergency_contact_phone], ['Tom (husband)', '0411 222 333']);
  assert.equal(jane.consent_marketing, true);
  assert.match(jane.note, /Visits: 1 attended .*1 cancelled/);
  assert.doesNotMatch(jane.note, /Asthma|1234|private note/);
  assert.equal(kid.email, null, 'shared family email stays with the most recently seen');
  assert.equal(kid.shared_email_with, 'Jane Smith');
  assert.equal(kid.date_of_birth, null, 'impossible dates dropped');
  assert.equal(kid.phone, '9464 1238', 'home phone used when there is no mobile');
  assert.equal(kid.consent_marketing, false, 'said no in Cliniko');
  assert.equal(m.unlinkedAppointments, 1);
});

test('helpers', () => {
  assert.equal(tidyName('O\'BRIEN-SMITH ,'), "O'Brien-Smith");
  assert.equal(formatPhone('="+61 412 345 678"'), '0412 345 678');
  assert.deepEqual(splitEmergency('0432 457 308 - Mum'), ['Mum', '0432 457 308']);
  assert.deepEqual(splitEmergency('Dad'), ['Dad', null]);
});

test('import skips people already in ASPARC, is owner/manager only and safe to re-run', async () => {
  freshDb();
  await db().insert('customers', { full_name: 'Existing', phone: '0499000111', email: 'x@example.com' } as never);
  const rows = mapCliniko(parseCsv(PATIENTS), parseCsv(ATTENDEES), '23 Dec 2026').clients.map(({ visits, last_visit, shared_email_with, ...r }) => { void visits; void last_visit; void shared_email_with; return r; });

  const staff = await POST(req('/api/admin/clients/import', { body: { action: 'import', rows }, cookie: await adminCookie('staff') }));
  assert.equal(staff.status, 403);

  const check = await (await POST(req('/api/admin/clients/import', { body: { action: 'check', rows }, cookie: await adminCookie('owner') }))).json();
  assert.deepEqual(check.matches.map((m: { full_name: string; by: string }) => [m.full_name, m.by]), [['Already Here', 'mobile']]);

  const first = await (await POST(req('/api/admin/clients/import', { body: { action: 'import', rows, tag: 'Body Tune' }, cookie: await adminCookie('owner') }))).json();
  assert.equal(first.imported, 4, 'family members sharing a mobile each come across');
  const jane = await db().findOne('customers', { email: 'jane@example.com' });
  assert.ok(jane && jane.consent_marketing && jane.external_ref === 'cliniko:101');
  assert.deepEqual(jane!.tags, ['Body Tune']);
  const notes = await db().list('client_notes', { eq: { customer_id: jane!.id } });
  assert.equal(notes.length, 1);
  assert.match(notes[0].body, /patient ID 101/);

  const again = await (await POST(req('/api/admin/clients/import', { body: { action: 'import', rows }, cookie: await adminCookie('manager') }))).json();
  assert.equal(again.imported, 0, 'nothing duplicated on a second run');
  assert.equal((await db().list('customers', { limit: 100 })).length, 5);

  const lonely = { ...rows[0], external_ref: 'cliniko:555', email: null, phone: null };
  const r3 = await (await POST(req('/api/admin/clients/import', { body: { action: 'import', rows: [lonely] }, cookie: await adminCookie('owner') }))).json();
  assert.equal(r3.imported, 0);
  assert.equal(r3.skipped[0].by, 'no email or phone');
});
