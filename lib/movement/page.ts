import { bookFabHtml, bookHref } from '../site/book-cta';
import { env } from '../config/env';
import { escapeHtml as esc } from '../integrations/resend';
import type { reportData } from './service';
import type { Finding, Rubric } from './rubric';

type Data = Awaited<ReturnType<typeof reportData>>;

const STATUS: Record<Finding['status'], [string, string]> = {
  good: ['Good', '#1d8a55'],
  fair: ['Fair', '#b26a00'],
  work: ['Work on', '#c2372f'],
  na: ['Not assessed', '#8a96a3'],
};
const BAND_COLOUR: Record<Rubric['band'], string> = { Excellent: '#1d8a55', Good: '#14519c', Fair: '#b26a00', 'Needs work': '#c2372f', 'Not rated': '#8a96a3' };
const fmtDate = (iso: string, long = true) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: long ? 'long' : 'short', year: 'numeric', timeZone: 'Australia/Melbourne' });

function ring(score: number | null, band: Rubric['band'], size = 130): string {
  const c = 2 * Math.PI * 52, v = score == null ? 0 : score / 100, col = BAND_COLOUR[band];
  return `<svg viewBox="0 0 130 130" width="${size}" height="${size}" role="img" aria-label="Rating ${score ?? 'not rated'} out of 100"><circle cx="65" cy="65" r="52" fill="none" stroke="#e3eaf2" stroke-width="12"/><circle cx="65" cy="65" r="52" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 65 65)"/><text x="65" y="66" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="800" font-size="40" fill="#101820">${score ?? '–'}</text><text x="65" y="88" text-anchor="middle" font-family="Barlow,Arial,sans-serif" font-weight="600" font-size="12" fill="#566474">out of 100</text></svg>`;
}
function metricBlock(m: NonNullable<Rubric['headline_metric']>): string {
  return `<div class="metric"><div class="mv">${m.value}<span> ${esc(m.unit)}</span></div><div class="muted">${esc(m.label)}</div></div>`;
}
/** The test's tile in the overview: score ring, or its headline number. */
const tile = (rb: Rubric, href: string) =>
  `<a class="tile" href="${href}">${rb.score == null && rb.headline_metric ? metricBlock(rb.headline_metric) : ring(rb.score, rb.band, 96)}<b>${esc(rb.name)}</b>${rb.score != null ? `<span class="band" style="background:${BAND_COLOUR[rb.band]}">${esc(rb.band)}</span>` : ''}</a>`;

/** The athlete's private report page (opened from their email link). Self-contained HTML. */
export function reportPage(d: Data, token: string): string {
  const { r, narrative: nr } = d;
  const first = r.athlete_name.split(/\s+/)[0];
  const rbs = d.tests.map((t) => t.rubric);
  const one = d.tests.length === 1 ? rbs[0] : null;
  const title = one ? `${one.name} analysis` : 'Testing report';
  const list = (items: string[], cls: string) => (items.length ? `<ul class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Nothing flagged here.</p>');
  const refText = (key: string) => (rbs.flatMap((rb) => rb.refs).find((x) => x.key === key)?.text ?? '').split('.')[0];

  const sections = d.tests
    .map((t, i) => {
      const rb = t.rubric, a = t.a;
      const media = t.video
        ? `<video controls playsinline preload="metadata" ${t.frame ? `poster="${esc(t.frame)}"` : ''} src="${esc(t.video)}"></video>`
        : t.frame
          ? `<img src="${esc(t.frame)}" alt="${esc(rb.name)}: key frame with joint angles">`
          : '';
      const caption = a.movement === 'posture' ? 'Your posture photos with alignment lines and joint angles.' : t.video ? 'Slow-motion replay with your joint angles.' : 'Key moment with your joint angles.';
      const results = (rb.results ?? []).length
        ? `<h3>Results</h3><table class="res">${rb.results.map((x) => `<tr><td><b>${esc(x.label)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</td><td class="num">${esc(x.value)}</td></tr>`).join('')}</table>`
        : '';
      const views = (rb.views ?? []).length
        ? `<h3>Measurements by view</h3><div class="views">${rb.views!.map((v) => `<div class="view"><h4>${esc(v.name)}</h4><table>${v.measures.map((m) => `<tr><td>${esc(m.label)}</td><td class="num">${esc(m.value)}</td></tr>`).join('')}</table></div>`).join('')}</div>`
        : '';
      const findings = rb.findings.length
        ? `<h3>${a.movement === 'posture' ? 'Alignment' : 'Technique'}</h3><table class="fnd">${rb.findings.map((f) => { const [main, ...rest] = f.value.split(' ('); return `<tr><td><b>${esc(f.label)}</b><small>${esc(f.target)}${f.basis === 'research' ? ' · research norm' : ' · ASPARC target'}</small></td><td>${esc(main)}${rest.length ? `<small>(${esc(rest.join(' ('))}</small>` : ''}</td><td class="chipcell"><span class="chip" style="background:${STATUS[f.status][1]}">${STATUS[f.status][0]}</span></td></tr>`; }).join('')}</table>`
        : '';
      const hist = t.history.length
        ? `<h3>Your progress</h3><table>${[...t.history, { date: a.created_at, score: a.score, metric: rb.headline_metric ? `${rb.headline_metric.value}${rb.headline_metric.unit ? ' ' + rb.headline_metric.unit : ''}` : null, now: true }].map((h) => `<tr><td>${esc(fmtDate(h.date, false))}${'now' in h ? ' <b>(this test)</b>' : ''}</td><td class="num">${h.metric ? esc(h.metric) : h.score == null ? '–' : `${h.score}/100`}</td></tr>`).join('')}</table>`
        : '';
      const head = one ? '' : `<div class="thead">${rb.score == null && rb.headline_metric ? metricBlock(rb.headline_metric) : ring(rb.score, rb.band, 84)}<div><h2 style="margin:0 0 4px">${esc(rb.name)}</h2>${rb.score != null ? `<span class="band" style="background:${BAND_COLOUR[rb.band]}">${esc(rb.band)}</span>` : ''}</div></div>`;
      return `<section class="card" id="test-${i + 1}">${head}${media ? `${one ? `<h2>${a.movement === 'posture' ? 'Your posture' : 'Your movement'}</h2>` : ''}${media}<p class="muted" style="margin:8px 0 0">${caption}</p>` : ''}${results}${views}${findings}${hist}</section>`;
    })
    .join('');

  const cite = (text: string, ref: string) => [text, `${esc(text)} <span class="muted">(${esc(refText(ref))})</span>`] as const;
  const why = [...new Map([...rbs.flatMap((rb) => rb.findings.filter((f) => f.status !== 'na').map((f) => cite(f.why, f.ref))), ...rbs.flatMap((rb) => rb.research.map((x) => cite(x.text, x.ref)))]).values()];
  const refs = [...new Map(rbs.flatMap((rb) => rb.refs).map((x) => [x.key, x.text])).values()];
  const limits = [...new Set(rbs.flatMap((rb) => rb.limits))];
  const program = d.program
    ? d.program.map((w) => `<div class="wk"><h4>${esc(w.weeks)}</h4><p class="muted">${esc(w.focus)}</p><ol>${w.items.map((i) => `<li><b>${esc(i.name)}</b> <span class="dose">${esc(i.dose)}</span><br><span class="muted">${esc(i.cue)}</span></li>`).join('')}</ol></div>`).join('')
    : '';
  const opted = !!r.opted_in_at && r.opt_in_choice === 'program';
  const paid = d.paid ? `<button class="btn alt" data-choice="paid">Coached program with ASPARC${d.paid.price_cents ? ` · $${(d.paid.price_cents / 100).toFixed(0)}` : ''}</button>` : '';
  const head = one
    ? `<section class="card score">${one.score == null && one.headline_metric ? metricBlock(one.headline_metric) : ring(one.score, one.band)}<div style="flex:1;min-width:220px">${one.score == null && one.headline_metric ? '' : `<span class="band" style="background:${BAND_COLOUR[one.band]}">${esc(one.band)}</span>`}<h3>${esc(nr.headline ?? '')}</h3><p style="margin:0">${esc(nr.summary ?? '')}</p></div></section>`
    : `<section class="card"><h3>${esc(nr.headline ?? '')}</h3><p>${esc(nr.summary ?? '')}</p><div class="tiles">${rbs.map((rb, i) => tile(rb, `#test-${i + 1}`)).join('')}</div></section>`;

  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(first)}'s ${one ? 'movement analysis' : 'testing report'} · ASPARC</title><link rel="icon" href="/icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Barlow:wght@400;600;700&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f5f8;color:#101820;font:16px/1.55 Barlow,system-ui,-apple-system,"Segoe UI",sans-serif}
h1,h2,h3,h4{font-family:"Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase;line-height:1;margin:0}
.top{background:#0b2f63;color:#fff;padding:18px 16px 26px}.top .in{max-width:760px;margin:0 auto}
.top img{height:56px;width:auto;background:#fff;border-radius:6px;padding:4px}
.top h1{font-size:2.2rem;margin:14px 0 6px}.top p{margin:0;color:#cfe0f5}
main{max-width:760px;margin:-14px auto 0;padding:0 16px 40px}
.card{background:#fff;border:1px solid #d9e1ea;border-radius:16px;padding:18px;margin-bottom:14px}
.card h2{font-size:1.45rem;margin-bottom:12px;color:#14519c}.card h3{font-size:1.15rem;margin:16px 0 6px;color:#0b2f63}.card>h3:first-child{margin-top:0;font-size:1.5rem}
.score{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.score h3{font-size:1.6rem;margin:0 0 6px!important}
.band{display:inline-block;color:#fff;font-weight:700;border-radius:999px;padding:3px 12px;font-size:.85rem;margin:6px 0}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-top:12px}
.tile{display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;text-decoration:none;color:#101820;background:#f7f9fc;border:1px solid #d9e1ea;border-radius:14px;padding:12px}
.metric{min-width:110px;text-align:center;background:#eef3f9;border-radius:14px;padding:12px 10px}.metric .mv{font:800 2.2rem/1 "Barlow Condensed","Arial Narrow",sans-serif;color:#14519c}.metric .mv span{font-size:1rem}
.views{display:grid;grid-template-columns:1fr 1fr;gap:10px}@media (max-width:560px){.views{grid-template-columns:1fr}}.view{background:#f7f9fc;border:1px solid #d9e1ea;border-radius:12px;padding:10px 12px}.view h4{font-size:1.05rem;color:#14519c;margin-bottom:4px}.view td{font-size:.88rem;padding:6px 4px}
.thead{display:flex;gap:14px;align-items:center;margin-bottom:12px}
video,.card img{width:100%;border-radius:12px;background:#0b1119;display:block}
table{width:100%;border-collapse:collapse}td{padding:9px 6px;border-bottom:1px solid #e3eaf2;vertical-align:top}td small{display:block;color:#566474;font-size:.8rem}td.num{text-align:right;font-weight:700}
table.res td:first-child{width:60%}table.res td.num{padding-left:12px}
table.fnd td:first-child{width:40%}table.fnd td:nth-child(2){font-weight:600}td small{font-weight:400}td.chipcell{width:1%;white-space:nowrap;text-align:right}
@media (max-width:560px){table.fnd,table.fnd tbody{display:block}table.fnd tr{display:grid;grid-template-columns:1fr auto;column-gap:10px;border-bottom:1px solid #e3eaf2;padding:8px 0}table.fnd td{border:0;padding:2px 6px;width:auto!important}table.fnd td:nth-child(2){grid-column:1/-1;grid-row:2;padding-top:4px}table.fnd td.chipcell{grid-column:2;grid-row:1}}
.chip{color:#fff;border-radius:999px;padding:3px 10px;font-size:.8rem;font-weight:700;white-space:nowrap}
ul.good li::marker{content:"✓  ";color:#1d8a55}ul.work li::marker{content:"→  ";color:#c2372f}ul{padding-left:22px;margin:0}li{margin-bottom:8px}
.muted{color:#566474;font-size:.9rem}.wk{border-left:5px solid #f2a900;padding:4px 0 4px 14px;margin-bottom:14px}.wk h4{font-size:1.2rem}.wk ol{padding-left:20px;margin:8px 0 0}.dose{color:#14519c;font-weight:700}
.btn{display:block;width:100%;border:0;border-radius:12px;padding:15px;font:700 1rem Barlow,system-ui,sans-serif;cursor:pointer;background:#14519c;color:#fff;margin-top:10px;text-align:center;text-decoration:none}
.btn.alt{background:#fff;color:#14519c;border:2px solid #14519c}.btn[disabled]{opacity:.6}
.ok{background:#e7f5ee;color:#14532d;border-radius:12px;padding:12px 14px;margin-top:10px}
details{margin-top:6px}summary{cursor:pointer;font-weight:700;color:#14519c}details ol{font-size:.82rem;color:#566474;padding-left:18px}
footer{text-align:center;color:#566474;font-size:.82rem;padding:10px 16px 30px}
</style></head><body>
<header class="top"><div class="in"><img src="/brand/asparc-logo.jpg" alt="ASPARC"><h1>${esc(title)}</h1><p>${esc(r.athlete_name)} · ${esc(fmtDate(r.created_at))}${one ? '' : ` · ${d.tests.length} tests`}</p></div></header>
<main>
${head}
<section class="card"><h2>What you do well</h2>${list(nr.strengths ?? [], 'good')}</section>
<section class="card"><h2>What to work on</h2>${list((nr.improvements ?? []).length ? nr.improvements : rbs.flatMap((rb) => rb.cons).slice(0, 5), 'work')}</section>
${sections}
<section class="card"><h2>Why it matters: the research</h2><ul>${why.map((x) => `<li>${x}</li>`).join('')}</ul></section>
${d.program ? `<section class="card" id="program"><h2>Your 4-week program</h2><p class="muted" style="margin-top:-4px">Shared by your ASPARC coach.</p>${program}
<div id="optbox">${opted ? '<p class="ok">You’ve started your program. ASPARC will check in on how it’s going.</p>' : '<button class="btn" data-choice="program">Start my program</button>'}</div></section>` : ''}
<section class="card"><h2>Train with ASPARC</h2><p class="muted" style="margin:0">${d.program ? 'Want a coach to take you through it?' : 'Your coach can build you a training program from these results.'}</p>
<a class="btn" href="${esc(d.book)}" data-choice="book">Book a session with ASPARC</a>${paid}</section>
${d.pdf ? `<a class="btn alt" href="${esc(d.pdf)}">Download the PDF report</a>` : ''}
<section class="card" style="margin-top:14px"><h2>How this was measured</h2><ul>${limits.map((l) => `<li class="muted">${esc(l)}</li>`).join('')}</ul>
<details><summary>References</summary><ol>${refs.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details></section>
</main>
<footer>ASPARC · Australian Sports Performance &amp; Rehabilitation Centre · asparc.com.au<br>General information only, not medical advice.</footer>
<script>
document.querySelectorAll('[data-choice]').forEach(function(b){b.addEventListener('click',function(e){
  var choice=b.getAttribute('data-choice');e.preventDefault();b.setAttribute('disabled','');
  fetch('/api/movement/opt-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:${JSON.stringify(token)},choice:choice})})
   .then(function(r){return r.json()}).then(function(j){
     if(j.redirect){location.href=j.redirect;return}
     if(choice==='program'){var o=document.getElementById('optbox');var p=document.createElement('p');p.className='ok';p.textContent='You’ve started your program. ASPARC will check in on how it’s going.';o.insertBefore(p,o.firstChild);b.remove()}
   }).catch(function(){b.removeAttribute('disabled');if(choice==='book')location.href=b.getAttribute('href')});
});});
</script>
${bookFabHtml(bookHref('movement-report', env.siteUrl))}</body></html>`;
}

export function expiredPage(): string {
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Report link expired · ASPARC</title>
<style>body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#F2F5F8;color:#101820;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}main{max-width:440px;background:#fff;border-radius:14px;padding:32px;text-align:center}img{height:80px}h1{font-size:22px;color:#14519C;text-transform:uppercase}p{color:#4b5563;line-height:1.5}</style></head>
<body><main><img src="/brand/asparc-logo.jpg" alt="ASPARC"><h1>This link has expired</h1><p>Report links are private and expire after ${30} days. Ask your ASPARC coach to send you a new one.</p></main>${bookFabHtml(bookHref('movement-report', env.siteUrl))}</body></html>`;
}
