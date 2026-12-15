import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { db } from '../lib/db';
import { listServices } from '../lib/kb/service';
import { firstNLimit, offerSpots, siteOffer } from '../lib/site/live';
import { addDays, melbourneDate } from '../lib/time/melbourne';
import { freshDb } from './helpers';

describe('Website live numbers', () => {
  beforeEach(() => freshDb());

  it('counts real spots on "first N" offers from paid payments only', async () => {
    assert.equal(firstNLimit('Introductory price for the first 10 athletes. Standard price $990.'), 10);
    assert.equal(firstNLimit('No limit'), null);
    const s = (await listServices())[0];
    const svc = (await db().update('services', s.id, { offer_terms: 'For the first 10 athletes', category: 'performance' }))!;
    await db().insert('payments', { provider_ref: 'cs_1', amount_cents: 77000, status: 'succeeded', service_slug: svc.slug });
    await db().insert('payments', { provider_ref: 'cs_2', amount_cents: 77000, status: 'succeeded', service_slug: svc.slug, refunded_cents: 77000 });
    await db().insert('payments', { provider_ref: 'cs_3', amount_cents: 77000, status: 'failed', service_slug: svc.slug });
    const spots = await offerSpots([svc]);
    assert.deepEqual(spots[svc.slug], { limit: 10, claimed: 1, left: 9 });
  });

  it('shows only a code marked for the website that is valid today', async () => {
    const services = await listServices();
    const today = melbourneDate();
    await db().insert('promo_codes', { code: 'PRIVATE', description: 'Club only', discount_type: 'amount', discount_value: 1000 });
    await db().insert('promo_codes', { code: 'OLDONE', description: 'Ended', discount_type: 'amount', discount_value: 1000, show_on_site: true, ends_on: addDays(today, -1) });
    assert.equal(await siteOffer(services), null);
    await db().insert('promo_codes', { code: 'BUNDOORA20', description: 'First massage', discount_type: 'amount', discount_value: 2000, show_on_site: true, ends_on: addDays(today, 30) });
    const o = (await siteOffer(services))!;
    assert.equal(o.code, 'BUNDOORA20');
    assert.equal(o.text, '$20 off');
  });
});
