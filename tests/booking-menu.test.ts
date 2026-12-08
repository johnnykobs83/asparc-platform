import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { groupBookingMenu } from '../lib/bookings/menu';

const svc = (slug: string) => ({ slug, name: slug });

describe('online booking – service menu', () => {
  it('groups services in the owner-set order and leaves out empty groups', () => {
    const services = ['remedial-massage-60', 'personal-training', 'speed-development', 'strength-conditioning', 'remedial-massage-30'].map(svc);
    const groups = groupBookingMenu(services);
    assert.deepEqual(
      groups.map((g) => [g.label, g.services.map((s) => s.slug)]),
      [
        ['Strength and Conditioning', ['strength-conditioning', 'speed-development']],
        ['Personal Training', ['personal-training']],
        ['Remedial Sports Therapy and Rehabilitation', ['remedial-massage-30', 'remedial-massage-60']],
      ],
    );
  });

  it('puts Athletic Profiling under Testing and never hides an unlisted bookable service', () => {
    const groups = groupBookingMenu(['athletic-profiling', 'new-service-from-admin'].map(svc));
    assert.deepEqual(groups.map((g) => g.label), ['Testing', 'Other services']);
    assert.equal(groups[1].services[0].slug, 'new-service-from-admin');
  });
});
