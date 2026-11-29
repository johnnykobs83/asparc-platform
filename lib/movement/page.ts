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

function ring(score: number | null, band: Rubric['band']): string {
  const c = 2 * Math.PI * 52, v = score == null ? 0 : score / 100, col = BAND_COLOUR[band];
  return `<svg viewBox="0 0 130 130" width="130" height="130" role="img" aria-label="Movement rating ${score ?? 'not rated'} out of 100"><circle cx="65" cy="65" r="52" fill="none" stroke="#e3eaf2" stroke-width="12"/><circle cx="65" cy="65" r="52" fill="none" stroke="${col}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 65 65)"/><text x="65" y="66" text-anchor="middle" font-family="Barlow Condensed,Arial Narrow,sans-serif" font-weight="800" font-size="40" fill="#101820">${score ?? '–'}</text><text x="65" y="88" text-anchor="middle" font-family="Barlow,Arial,sans-serif" font-weight="600" font-size="12" fill="#566474">out of 100</text></svg>`;
}

function metricBlock(m: NonNullable<Rubric['headline_metric']>): string {
  return `<div style="min-width:130px;text-align:center;background:#eef3f9;border-radius:16px;padding:14px 12px"><div style="font:800 2.6rem/1 'Barlow Condensed','Arial Narrow',sans-serif;color:#14519c">${m.value}<span style="font-size:1.1rem"> ${esc(m.unit)}</span></div><div class="muted" style="margin-top:4px">${esc(m.label)}</div></div>`;
}

/** The athlete's private report page (opened from their email link). Self-contained HTML. */
export function reportPage(d: Data, token: string): string {
  const { a, rubric: rb, narrative: nr } = d;
  const date = new Date(a.created_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Melbourne' });
  const first = a.athlete_name.split(/\s+/)[0];
  const opted = !!a.opted_in_at;
  const findings = rb.findings
    .map((f) => `<tr><td><b>${esc(f.label)}</b><small>${esc(f.target)}${f.basis === 'research' ? ' · research norm' : ' · ASPARC target'}</small></td><td>${esc(f.value)}</td><td><span class="chip" style="background:${STATUS[f.status][1]}">${STATUS[f.status][0]}</span></td></tr>`)
    .join('');
  const list = (items: string[], cls: string) => (items.length ? `<ul class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Nothing flagged here.</p>');
  const program = rb.program
    .map((w) => `<div class="wk"><h4>${esc(w.weeks)}</h4><p class="muted">${esc(w.focus)}</p><ol>${w.items.map((i) => `<li><b>${esc(i.name)}</b> <span class="dose">${esc(i.dose)}</span><br><span class="muted">${esc(i.cue)}</span></li>`).join('')}</ol></div>`)
    .join('');
  const why = rb.findings.filter((f) => f.status !== 'na').map((f) => `<li>${esc(f.why)} <span class="muted">(${esc((rb.refs.find((r) => r.key === f.ref)?.text ?? '').split('.')[0])})</span></li>`).join('');
  const research = rb.research.map((x) => `<li>${esc(x.text)}</li>`).join('');
  const media = d.video
    ? `<video controls playsinline preload="metadata" ${d.frame ? `poster="${esc(d.frame)}"` : ''} src="${esc(d.video)}"></video>`
    : d.frame
      ? `<img src="${esc(d.frame)}" alt="Key frame from your movement analysis">`
      : '';
  const paid = d.paid ? `<button class="btn alt" data-choice="paid">Coached program with ASPARC${d.paid.price_cents ? ` · $${(d.paid.price_cents / 100).toFixed(0)}` : ''}</button>` : '';
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(first)}'s movement analysis · ASPARC</title><link rel="icon" href="/icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Barlow:wght@400;600;700&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f5f8;color:#101820;font:16px/1.55 Barlow,system-ui,-apple-system,"Segoe UI",sans-serif}
h1,h2,h3,h4{font-family:"Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase;line-height:1;margin:0}
.top{background:#0b2f63;color:#fff;padding:18px 16px 26px}.top .in{max-width:760px;margin:0 auto}
.top img{height:56px;width:auto;background:#fff;border-radius:6px;padding:4px}
.top h1{font-size:2.2rem;margin:14px 0 6px}.top p{margin:0;color:#cfe0f5}
main{max-width:760px;margin:-14px auto 0;padding:0 16px 40px}
.card{background:#fff;border:1px solid #d9e1ea;border-radius:16px;padding:18px;margin-bottom:14px}
.card h2{font-size:1.45rem;margin-bottom:12px;color:#14519c}
.score{display:flex;gap:18px;align-items:center;flex-wrap:wrap}.score h3{font-size:1.6rem;margin-bottom:6px}
.band{display:inline-block;color:#fff;font-weight:700;border-radius:999px;padding:3px 12px;font-size:.9rem;margin-bottom:8px}
video,.card img{width:100%;border-radius:12px;background:#0b1119;display:block}
table{width:100%;border-collapse:collapse}td{padding:10px 6px;border-bottom:1px solid #e3eaf2;vertical-align:top}td small{display:block;color:#566474;font-size:.8rem}
.chip{color:#fff;border-radius:999px;padding:3px 10px;font-size:.8rem;font-weight:700;white-space:nowrap}
ul.good li::marker{content:"✓  ";color:#1d8a55}ul.work li::marker{content:"→  ";color:#c2372f}ul{padding-left:22px;margin:0}li{margin-bottom:8px}
.muted{color:#566474;font-size:.9rem}.wk{border-left:5px solid #f2a900;padding:4px 0 4px 14px;margin-bottom:14px}.wk h4{font-size:1.2rem}.wk ol{padding-left:20px;margin:8px 0 0}.dose{color:#14519c;font-weight:700}
.btn{display:block;width:100%;border:0;border-radius:12px;padding:15px;font:700 1rem Barlow,system-ui,sans-serif;cursor:pointer;background:#14519c;color:#fff;margin-top:10px;text-align:center;text-decoration:none}
.btn.alt{background:#fff;color:#14519c;border:2px solid #14519c}.btn[disabled]{opacity:.6}
.ok{background:#e7f5ee;color:#14532d;border-radius:12px;padding:12px 14px;margin-top:10px}
details{margin-top:6px}summary{cursor:pointer;font-weight:700;color:#14519c}details ol{font-size:.82rem;color:#566474;padding-left:18px}
footer{text-align:center;color:#566474;font-size:.82rem;padding:10px 16px 30px}
</style></head><body>
<header class="top"><div class="in"><img src="/brand/asparc-logo.jpg" alt="ASPARC"><h1>${esc(rb.name)} analysis</h1><p>${esc(a.athlete_name)} · ${esc(date)} · ${a.movement === 'posture' ? 'Standing posture' : a.view === 'side' ? 'Side-on view' : 'Front-on view'}</p></div></header>
<main>
<section class="card score">${rb.score == null && rb.headline_metric ? metricBlock(rb.headline_metric) : ring(rb.score, rb.band)}<div style="flex:1;min-width:220px">${rb.score == null && rb.headline_metric ? '' : `<span class="band" style="background:${BAND_COLOUR[rb.band]}">${esc(rb.band)}</span>`}<h3>${esc(nr.headline)}</h3><p style="margin:0">${esc(nr.summary)}</p></div></section>
${(rb.results ?? []).length ? `<section class="card"><h2>Your results</h2><table>${rb.results.map((r) => `<tr><td><b>${esc(r.label)}</b>${r.note ? `<small>${esc(r.note)}</small>` : ''}</td><td style="text-align:right;font-weight:700;white-space:nowrap">${esc(r.value)}</td></tr>`).join('')}</table></section>` : ''}
${d.history.length ? `<section class="card"><h2>Your progress</h2><table>${[...d.history, { date: a.created_at, score: a.score, band: a.band, metric: rb.headline_metric ? `${rb.headline_metric.value}${rb.headline_metric.unit ? ' ' + rb.headline_metric.unit : ''}` : null, metric_label: rb.headline_metric?.label ?? null, now: true }].map((h) => `<tr><td>${esc(new Date(h.date).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Australia/Melbourne' }))}${'now' in h ? ' <b>(this test)</b>' : ''}</td><td style="text-align:right">${h.metric ? esc(h.metric) : h.score == null ? '–' : `${h.score}/100`}</td></tr>`).join('')}</table></section>` : ''}
${media ? `<section class="card"><h2>${a.movement === 'posture' ? 'Your posture' : 'Your movement'}</h2>${media}<p class="muted" style="margin:8px 0 0">${a.movement === 'posture' ? 'Your posture photos with alignment lines and joint angles.' : d.video ? 'Slow-motion replay with your joint angles.' : 'Key moment with your joint angles.'}</p></section>` : ''}
<section class="card"><h2>What you do well</h2>${list(nr.strengths, 'good')}</section>
<section class="card"><h2>What to work on</h2>${list(nr.improvements.length ? nr.improvements : rb.cons, 'work')}</section>
${findings ? `<section class="card"><h2>${a.movement === 'posture' ? 'Your alignment' : 'Your technique'}</h2><table>${findings}</table></section>` : ''}
<section class="card"><h2>Why it matters: the research</h2><ul>${why}${research}</ul></section>
${rb.program.length ? `<section class="card" id="program"><h2>Your 4-week program</h2>${program}
<div id="optbox">${opted ? '<p class="ok">You’re opted in. ASPARC will be in touch to help you get started.</p>' : '<button class="btn" data-choice="program">Opt in to my program</button>'}
<a class="btn alt" href="${esc(d.book)}" data-choice="book">Book a session with ASPARC</a>${paid}</div></section>` : ''}
${d.pdf ? `<a class="btn alt" href="${esc(d.pdf)}">Download the PDF report</a>` : ''}
<section class="card" style="margin-top:14px"><h2>How this was measured</h2><ul>${rb.limits.map((l) => `<li class="muted">${esc(l)}</li>`).join('')}</ul>
<details><summary>References</summary><ol>${rb.refs.map((r) => `<li>${esc(r.text)}</li>`).join('')}</ol></details></section>
</main>
<footer>ASPARC · Australian Sports Performance &amp; Rehabilitation Centre · asparc.com.au<br>General information only, not medical advice.</footer>
<script>
document.querySelectorAll('[data-choice]').forEach(function(b){b.addEventListener('click',function(e){
  var choice=b.getAttribute('data-choice');e.preventDefault();b.setAttribute('disabled','');
  fetch('/api/movement/opt-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:${JSON.stringify(token)},choice:choice})})
   .then(function(r){return r.json()}).then(function(j){
     if(j.redirect){location.href=j.redirect;return}
     if(choice==='program'){var o=document.getElementById('optbox');var p=document.createElement('p');p.className='ok';p.textContent='You’re opted in. ASPARC will be in touch to help you get started.';o.insertBefore(p,o.firstChild);b.remove()}
   }).catch(function(){b.removeAttribute('disabled');if(choice==='book')location.href=b.getAttribute('href')});
});});
</script>
</body></html>`;
}

export function expiredPage(): string {
  return `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Report link expired · ASPARC</title>
<style>body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#F2F5F8;color:#101820;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px}main{max-width:440px;background:#fff;border-radius:14px;padding:32px;text-align:center}img{height:80px}h1{font-size:22px;color:#14519C;text-transform:uppercase}p{color:#4b5563;line-height:1.5}</style></head>
<body><main><img src="/brand/asparc-logo.jpg" alt="ASPARC"><h1>This link has expired</h1><p>Report links are private and expire after ${30} days. Ask your ASPARC coach to send you a new one.</p></main></body></html>`;
}
