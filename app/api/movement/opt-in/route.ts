import { z } from 'zod';
import { handler, json, readJson } from '@/lib/http/respond';
import { optIn } from '@/lib/movement/service';

export const dynamic = 'force-dynamic';

/** From the athlete's report page: opt in to the program, book, or pay for coaching. */
export const POST = handler(async (req) => {
  const body = await readJson<Record<string, unknown>>(req, 4_000);
  const token = z.string().min(10).max(400).parse(body.token);
  return json(await optIn(token, { choice: body.choice }));
});
