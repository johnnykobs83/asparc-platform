/**
 * BOOK ONLINE everywhere a client looks: Training IQ, the Members area and every report.
 * Links carry utm tags so Marketing → Results shows bookings that came from the app and reports.
 */
export const bookHref = (source: 'app' | 'training' | 'members' | 'performance-report' | 'movement-report', base = '') => `${base}/book?utm_source=asparc-${source}&utm_medium=app`;

/**
 * A floating BOOK ONLINE button for server-rendered HTML pages (reports, member resources).
 * Self-contained, prefixed CSS so it can't clash with the page; hidden when printing.
 */
export function bookFabHtml(href: string): string {
  const safe = href.replace(/"/g, '&quot;');
  return `<style>.asb-fab{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483000;display:inline-flex;align-items:center;gap:8px;background:#14519C;color:#fff!important;text-decoration:none!important;font:700 15px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.06em;text-transform:uppercase;padding:14px 20px;border-radius:999px;box-shadow:0 10px 28px -8px rgba(20,81,156,.65)}.asb-fab:hover{background:#1a5fb4}.asb-fab svg{width:18px;height:18px}@media print{.asb-fab{display:none!important}}</style><a class="asb-fab" href="${safe}" aria-label="Book online with ASPARC"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>Book online</a>`;
}
