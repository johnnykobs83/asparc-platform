import { z } from 'zod';
import { handler, json, readJson, requireAdmin } from '@/lib/http/respond';
import { training } from '@/lib/training/http';
import { mediaUpload } from '@/lib/training/library';

export const dynamic = 'force-dynamic';

/**
 * Upload a photo or video for an exercise: returns a short-lived link the browser sends the file
 * to (straight to private storage); then PATCH the exercise with the new media list.
 * Licensed or original media only – coaches upload their own.
 */
export const POST = handler(async (req, { params }: { params: Promise<{ id: string }> }) => {
  await requireAdmin(req, 'training:use');
  const id = (await params).id;
  const { content_type } = z.object({ content_type: z.string().max(60) }).parse(await readJson(req, 2_000));
  return training(async () => json(await mediaUpload(id, content_type)));
});
