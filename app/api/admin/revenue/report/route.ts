import { can } from '@/lib/auth/rbac';
import { reportCsv, revenueReport } from '@/lib/finance/revenue-report';
import { handler, json, requireAdmin } from '@/lib/http/respond';

export const dynamic = 'force-dynamic';

/**
 * Revenue by day / week / month / year / financial year, by area and payment method.
 * ?period=day|week|month|year|fy&from=YYYY-MM-DD&to=YYYY-MM-DD&area=all|clinic|academy|clubs|other&method=all|cash|card|online|bank_transfer
 * &format=csv downloads the transactions. Club invoices are included for the owner only (Club Billing is owner-only).
 */
export const GET = handler(async (req) => {
  const s = await requireAdmin(req, 'revenue:view');
  const q = Object.fromEntries(new URL(req.url).searchParams);
  const report = await revenueReport(q, { includeClubs: can(s.role, 'finance:manage') });
  if (q.format === 'csv') {
    return new Response(reportCsv(report), {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="asparc-revenue-${report.from}-to-${report.to}.csv"`,
        'Cache-Control': 'no-store',
      },
    });
  }
  return json(report, 200, { 'Cache-Control': 'no-store' });
});
