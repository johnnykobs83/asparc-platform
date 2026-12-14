import { handler, json, requireAdmin } from '@/lib/http/respond';
import { marketingResults } from '@/lib/marketing/results';

export const dynamic = 'force-dynamic';

export const GET = handler(async (req) => {
  await requireAdmin(req, 'marketing:manage');
  const days = Number(new URL(req.url).searchParams.get('days') ?? 30);
  return json(await marketingResults([7, 14, 30, 42, 90, 365].includes(days) ? days : 30));
});
