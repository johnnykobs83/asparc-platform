import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { GET as movementGET } from '../app/admin/tools/movement/route';
import { SECTIONS } from '../components/admin/sections-config';
import { can } from '../lib/auth/rbac';
import { adminCookie, freshDb, req } from './helpers';

describe('movement analysis tool', () => {
  beforeEach(() => freshDb());

  it('needs a staff sign-in', async () => {
    const r = await movementGET(req('/admin/tools/movement'));
    assert.equal(r.status, 307);
    assert.equal(r.headers.get('location'), '/admin/login?next=%2Fadmin%2Ftools%2Fmovement');
  });

  it('every staff role can open it, and it is private and uncached', async () => {
    for (const role of ['owner', 'manager', 'staff'] as const) {
      assert.ok(can(role, 'movement:use'));
      const r = await movementGET(req('/admin/tools/movement', { cookie: await adminCookie(role) }));
      assert.equal(r.status, 200, role);
      assert.equal(r.headers.get('cache-control'), 'private, no-store');
      assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
      const html = await r.text();
      assert.ok(html.includes('Movement Analysis') && html.includes('id="consent"'), 'the page asks for filming consent');
      assert.ok(html.includes('pose_landmarker_full') && html.includes('href="/admin/movement"'));
    }
  });

  it('has its own dashboard section', () => {
    assert.ok(SECTIONS.some((s) => s.key === 'movement' && s.label === 'Movement Analysis'));
  });
});
