import assert from 'node:assert/strict';
import { existsSync, statSync } from 'node:fs';
import { describe, it } from 'node:test';
import { REELS, reelPoster, reelShare, reelsFor, reelVideo } from '../lib/site/reels';

describe('website reels', () => {
  it('every reel has its video and still, small enough for a phone', () => {
    for (const r of REELS) {
      const v = `public${reelVideo(r)}`;
      const p = `public${reelPoster(r)}`;
      assert.ok(existsSync(v), v);
      assert.ok(existsSync(p), p);
      assert.ok(existsSync(`public${reelShare(r)}`), `${r.id} share image`);
      assert.ok(statSync(v).size < 8_000_000, `${v} is too big`);
      assert.ok(statSync(p).size < 150_000, `${p} is too big`);
    }
  });
  it('ids are unique and each page has a reel', () => {
    assert.equal(new Set(REELS.map((r) => r.id)).size, REELS.length);
    for (const p of ['home', 'club', 'speed'] as const) assert.ok(reelsFor(p).length > 0, p);
  });
});
