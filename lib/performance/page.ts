import { bookFabHtml, bookHref } from '../site/book-cta';
import { env } from '../config/env';
import { escapeHtml as esc } from '../integrations/resend';
import { DOMAINS, REFS } from './catalog';
import type { Band, DomainRubric, Finding } from './evaluate';
import type { reportData } from './service';

type Data = Awaited<ReturnType<typeof reportData>>;

const STATUS: Record<Finding['status'], [string, string]> = { good: ['Good', '#1d8a55'], fair: ['Fair', '#b26a00'], work: ['Work on', '#c2372f'], na: ['Not rated', '#8a96a3'] };
const BAND_COLOUR: Record<Band, string> = { Excellent: '#1d8a55', Good: '#14519c', Fair: '#b26a00', 'Needs work': '#c2372f', 'Not rated': '#8a96a3' };
const fmtDate = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00Z` : d).toLocaleDateString('en-AU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Australia/Melbourne' });
const money = (c: number) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const shortRef = (key: string) => (REFS[key] ?? '').split('.')[0];

const HEAD = (title: string) => `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>${esc(title)} · ASPARC</title><link rel="icon" href="/icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800&family=Barlow:wght@400;600;700&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;background:#f2f5f8;color:#101820;font:16px/1.55 Barlow,system-ui,-apple-system,"Segoe UI",sans-serif}
h1,h2,h3,h4{font-family:"Barlow Condensed","Arial Narrow",sans-serif;text-transform:uppercase;line-height:1;margin:0}
.top{background:#0b2f63;color:#fff;padding:18px 16px 26px}.top .in{max-width:780px;margin:0 auto}
.top img{height:56px;width:auto;background:#fff;border-radius:6px;padding:4px}.top h1{font-size:2.2rem;margin:14px 0 6px}.top p{margin:0;color:#cfe0f5}
main{max-width:780px;margin:-14px auto 0;padding:0 16px 40px}
.card{background:#fff;border:1px solid #d9e1ea;border-radius:16px;padding:18px;margin-bottom:14px;break-inside:avoid}
.card h2{font-size:1.45rem;margin-bottom:12px;color:#14519c}.card h3{font-size:1.15rem;margin:16px 0 6px;color:#0b2f63}
.band{display:inline-block;color:#fff;font-weight:700;border-radius:999px;padding:3px 12px;font-size:.85rem}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-top:12px}
.tile{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;text-decoration:none;color:#101820;background:#f7f9fc;border:1px solid #d9e1ea;border-radius:14px;padding:12px}
.tile b{font-size:.95rem}.tile .tr{font-size:.8rem;color:#566474}
.radar{display:block;margin:6px auto 0;max-width:340px;width:100%}
table{width:100%;border-collapse:collapse}td{padding:9px 6px;border-bottom:1px solid #e3eaf2;vertical-align:top}td small{display:block;color:#566474;font-size:.8rem;font-weight:400}
td.chipcell{width:1%;white-space:nowrap;text-align:right}td.num{text-align:right;font-weight:700;white-space:nowrap}
.chip{color:#fff;border-radius:999px;padding:3px 10px;font-size:.8rem;font-weight:700;white-space:nowrap}
.dhead{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-bottom:6px}
ul.good li::marker{content:"✓  ";color:#1d8a55}ul.work li::marker{content:"→  ";color:#c2372f}ul{padding-left:22px;margin:0}li{margin-bottom:8px}
.muted{color:#566474;font-size:.9rem}.wk{border-left:5px solid #f2a900;padding:4px 0 4px 14px;margin-bottom:14px}.wk h4{font-size:1.2rem}.wk ol{padding-left:20px;margin:8px 0 0}.dose{color:#14519c;font-weight:700}
.offers{display:grid;gap:10px}.offer{border:2px solid #14519c;border-radius:14px;padding:14px}.offer h4{font-size:1.25rem;color:#0b2f63}.offer .price{font:800 1.6rem/1 "Barlow Condensed",sans-serif;color:#14519c;margin:6px 0}.offer .why{display:inline-block;background:#eef3f9;color:#14519c;border-radius:999px;padding:2px 10px;font-size:.8rem;font-weight:700;margin-top:6px}
.btn{display:block;width:100%;border:0;border-radius:12px;padding:15px;font:700 1rem Barlow,system-ui,sans-serif;cursor:pointer;background:#14519c;color:#fff;margin-top:10px;text-align:center;text-decoration:none}
.btn.alt{background:#fff;color:#14519c;border:2px solid #14519c}.btn[disabled]{opacity:.6}
.ok{background:#e7f5ee;color:#14532d;border-radius:12px;padding:12px 14px;margin-top:10px}
details{margin-top:6px}summary{cursor:pointer;font-weight:700;color:#14519c}details ol{font-size:.82rem;color:#566474;padding-left:18px}
label{display:block;font-weight:600;margin:12px 0 4px}input,select{width:100%;padding:11px 12px;border:1px solid #c3cfdc;border-radius:10px;font:inherit;background:#fff}
.check{display:flex;gap:8px;align-items:flex-start;font-weight:400}.check input{width:auto;margin-top:5px}.err{color:#c2372f;font-size:.85rem;margin-top:4px}
footer{text-align:center;color:#566474;font-size:.82rem;padding:10px 16px 30px}
@media print{.top{background:#fff;color:#101820}.top p{color:#566474}.noprint,.btn{display:none!important}body{background:#fff}.card{border-color:#ccc}}
</style></head><body>`;

/** Radar of domain scores (0–100). Needs three or more rated domains to be readable. */
function radar(profile: Partial<Record<string, number>>): string {
  const ds = DOMAINS.filter((d) => typeof profile[d.key] === 'number');
  if (ds.length < 3) return '';
  const cx = 170, cy = 150, R = 105, n = ds.length;
  const pt = (i: number, r: number) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
  const ring = (f: number) => ds.map((_, i) => pt(i, R * f).map((x) => x.toFixed(1)).join(',')).join(' ');
  const shape = ds.map((d, i) => pt(i, (R * (profile[d.key] as number)) / 100).map((x) => x.toFixed(1)).join(',')).join(' ');
  const labels = ds.map((d, i) => { const [x, y] = pt(i, R + 22); return `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}" text-anchor="middle" dominant-baseline="middle" font-size="11" font-family="Barlow,Arial,sans-serif" fill="#334155">${esc(d.name.split(' ')[0])} ${profile[d.key]}</text>`; }).join('');
  return `<svg class="radar" viewBox="0 0 340 300" role="img" aria-label="Profile of domain scores out of 100">${[0.25, 0.5, 0.75, 1].map((f) => `<polygon points="${ring(f)}" fill="none" stroke="#d9e1ea"/>`).join('')}${ds.map((_, i) => { const [x, y] = pt(i, R); return `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#e3eaf2"/>`; }).join('')}<polygon points="${shape}" fill="rgba(20,81,156,.18)" stroke="#14519c" stroke-width="2"/>${labels}</svg>`;
}

function domainSection(d: DomainRubric, i: number): string {
  const f = d.findings.length
    ? `<table>${d.findings.map((x) => `<tr><td><b>${esc(x.label)}</b><small>${esc(x.target)} · ${x.basis === 'research' ? 'research norm' : 'ASPARC target'}</small>${x.progress ? `<small>${esc(x.progress)}</small>` : ''}</td><td>${esc(x.value)}</td><td class="chipcell"><span class="chip" style="background:${STATUS[x.status][1]}">${STATUS[x.status][0]}</span></td></tr>`).join('')}</table>`
    : '';
  const r = d.results.length ? `<h3>${d.findings.length ? 'Tracked against your own results' : 'Your results'}</h3><table>${d.results.map((x) => `<tr><td><b>${esc(x.label)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</td><td class="num">${esc(x.value)}</td></tr>`).join('')}</table>` : '';
  return `<section class="card" id="d-${i}"><div class="dhead"><h2 style="margin:0">${esc(d.name)}</h2>${d.score != null ? `<span class="band" style="background:${BAND_COLOUR[d.band]}">${d.score}/100 · ${esc(d.band)}</span>` : ''}</div>${f}${r}</section>`;
}

/** The athlete's private performance report (from their email link). Self-contained HTML. */
export function reportPage(d: Data, token: string): string {
  const { r, evaluation: ev, narrative: nr } = d;
  const first = r.athlete_name.split(/\s+/)[0];
  const domains = ev.domains;
  const list = (items: string[], cls: string) => (items.length ? `<ul class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">Nothing flagged here.</p>');
  const tiles = domains.map((x, i) => `<a class="tile" href="#d-${i}">${x.score != null ? `<span class="band" style="background:${BAND_COLOUR[x.band]}">${x.score}</span>` : `<span class="band" style="background:#8a96a3">Tracked</span>`}<b>${esc(x.name)}</b><span class="tr">${x.score != null ? esc(x.band) : 'vs your own results'}</span></a>`).join('');
  const why = [...new Map(domains.flatMap((x) => x.research).map((x) => [x.text, `${esc(x.text)} <span class="muted">(${esc(shortRef(x.ref))})</span>`])).values()];
  const refs = [...new Map(domains.flatMap((x) => x.refs).map((x) => [x.key, x.text])).values()];
  const limits = [...new Set(domains.flatMap((x) => x.limits))];
  const opted = !!r.opted_in_at && r.opt_in_choice === 'program';
  const program = d.program ? d.program.map((w) => `<div class="wk"><h4>${esc(w.weeks)}</h4><p class="muted">${esc(w.focus)}</p><ol>${w.items.map((i) => `<li><b>${esc(i.name)}</b> <span class="dose">${esc(i.dose)}</span><br><span class="muted">${esc(i.cue)}</span></li>`).join('')}</ol></div>`).join('') : '';
  const offers = d.offers.length
    ? `<section class="card noprint" id="programs"><h2>Programs for you</h2><p class="muted" style="margin-top:-4px">Coached programs chosen from your results. Pay securely online, then ASPARC will be in touch to book you in.</p><div class="offers">${d.offers.map((o) => `<div class="offer"><h4>${esc(o.name)}</h4><span class="why">${esc(o.reason)}</span><p class="muted" style="margin:8px 0 0">${esc(o.summary)}</p><div class="price">${money(o.price_cents)}${o.price_unit ? ` <span class="muted" style="font:600 .9rem Barlow,sans-serif">${esc(o.price_unit)}</span>` : ''}</div><button class="btn" data-choice="buy" data-service="${esc(o.id)}">Buy ${esc(o.name)}</button></div>`).join('')}</div></section>`
    : '';

  return `${HEAD(`${first}'s performance testing report`)}
<header class="top"><div class="in"><img src="/brand/asparc-logo.jpg" alt="ASPARC"><h1>Performance testing report</h1><p>${esc(r.athlete_name)} · ${esc(d.session?.name ?? 'Testing session')} · ${esc(fmtDate(d.session?.date ?? r.created_at))}</p></div></header>
<main>
<section class="card"><h2>${esc(nr.headline ?? 'Your results')}</h2><p style="margin:0">${esc(nr.summary ?? '')}</p>${radar(ev.profile)}<div class="tiles">${tiles}</div></section>
<section class="card"><h2>What you do well</h2>${list(nr.strengths ?? [], 'good')}</section>
<section class="card"><h2>What to work on</h2>${list((nr.improvements ?? []).length ? nr.improvements : domains.flatMap((x) => x.cons).slice(0, 5), 'work')}</section>
${domains.map(domainSection).join('')}
<section class="card"><h2>Why it matters: the research</h2><ul>${why.map((x) => `<li>${x}</li>`).join('')}</ul></section>
${d.program ? `<section class="card" id="program"><h2>Your 4-week program</h2><p class="muted" style="margin-top:-4px">Shared by your ASPARC coach.</p>${program}<div id="optbox" class="noprint">${opted ? '<p class="ok">You’ve started your program. ASPARC will check in on how it’s going.</p>' : '<button class="btn" data-choice="program">Start my program</button>'}</div></section>` : ''}
${offers}
<section class="card noprint"><h2>Train with ASPARC</h2><p class="muted" style="margin:0">${d.offers.length ? 'Prefer to talk it through first?' : 'Your coach can build you a program from these results.'}</p><a class="btn ${d.offers.length ? 'alt' : ''}" href="${esc(d.book)}" data-choice="book">Book a session with ASPARC</a></section>
<button class="btn alt noprint" onclick="window.print()">Save or print as PDF</button>
<section class="card" style="margin-top:14px"><h2>How this was measured</h2><ul>${limits.map((l) => `<li class="muted">${esc(l)}</li>`).join('')}</ul><details><summary>References</summary><ol>${refs.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></details></section>
</main>
<footer>ASPARC · Australian Sports Performance &amp; Rehabilitation Centre · asparc.com.au<br>General information only, not medical advice.</footer>
<script>
document.querySelectorAll('[data-choice]').forEach(function(b){b.addEventListener('click',function(e){
  var choice=b.getAttribute('data-choice');e.preventDefault();b.setAttribute('disabled','');
  fetch('/api/performance/opt-in',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:${JSON.stringify(token)},choice:choice,service_id:b.getAttribute('data-service')||undefined})})
   .then(function(r){return r.json()}).then(function(j){
     if(j.redirect){location.href=j.redirect;return}
     if(j.error){alert(j.error);b.removeAttribute('disabled');return}
     if(choice==='program'){var o=document.getElementById('optbox');var p=document.createElement('p');p.className='ok';p.textContent='You’ve started your program. ASPARC will check in on how it’s going.';o.insertBefore(p,o.firstChild);b.remove()}
   }).catch(function(){b.removeAttribute('disabled');if(choice==='book')location.href=b.getAttribute('href')});
});});
</script>
${bookFabHtml(bookHref('performance-report', env.siteUrl))}</body></html>`;
}

export function expiredPage(): string {
  return `${HEAD('Report link expired')}<main style="margin-top:40px"><section class="card" style="text-align:center"><img src="/brand/asparc-logo.jpg" alt="ASPARC" style="height:80px"><h2 style="margin-top:12px">This link has expired</h2><p class="muted">Report links are private and expire after 30 days. Ask your ASPARC coach to send you a new one.</p></section></main>${bookFabHtml(bookHref('performance-report', env.siteUrl))}</body></html>`;
}

/** Public sign-up form from a team's link: the athlete (or a parent) adds their own details. */
export function joinPage(team: { name: string; age_group: string | null } | null, token: string): string {
  if (!team) return `${HEAD('Sign-up link not active')}<main style="margin-top:40px"><section class="card" style="text-align:center"><img src="/brand/asparc-logo.jpg" alt="ASPARC" style="height:80px"><h2 style="margin-top:12px">This sign-up link isn’t active</h2><p class="muted">Ask your coach for a new link.</p></section></main>${bookFabHtml(bookHref('performance-report', env.siteUrl))}</body></html>`;
  return `${HEAD(`Join ${team.name}`)}
<header class="top"><div class="in"><img src="/brand/asparc-logo.jpg" alt="ASPARC"><h1>Join ${esc(team.name)}</h1><p>ASPARC performance testing${team.age_group ? ` · ${esc(team.age_group)}` : ''}</p></div></header>
<main><section class="card"><form id="f" novalidate>
<p class="muted" style="margin-top:0">Add your details once so your coach can record your testing results and send you your report. Under 18? A parent or guardian needs to fill this in with you.</p>
<label for="full_name">Athlete’s full name</label><input id="full_name" name="full_name" required autocomplete="name">
<label for="date_of_birth">Date of birth</label><input id="date_of_birth" name="date_of_birth" type="date" required>
<label for="email">Email (your report is sent here)</label><input id="email" name="email" type="email" required autocomplete="email">
<label for="phone">Mobile (optional)</label><input id="phone" name="phone" type="tel" autocomplete="tel">
<label for="sex">Sex (used to compare results with the right norms)</label><select id="sex" name="sex"><option value="">Prefer not to say</option><option value="M">Male</option><option value="F">Female</option></select>
<label for="position">Position (optional)</label><input id="position" name="position" maxlength="40">
<label for="dominant_leg">Preferred kicking leg (optional)</label><select id="dominant_leg" name="dominant_leg"><option value="">–</option><option value="right">Right</option><option value="left">Left</option><option value="both">Both</option></select>
<div id="guardian" hidden><label for="guardian_name">Parent or guardian’s name</label><input id="guardian_name" name="guardian_name" maxlength="120">
<label class="check"><input type="checkbox" name="guardian_consent"> I am the parent or guardian and I consent to ASPARC recording this athlete’s testing results.</label></div>
<label class="check"><input type="checkbox" name="consent_contact" required> ASPARC can contact me about testing and my results.</label>
<label class="check"><input type="checkbox" name="consent_marketing"> Send me ASPARC news and offers (optional).</label>
<input type="text" name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
<p id="err" class="err" role="alert"></p>
<button class="btn" type="submit">Add my details</button>
<p class="muted" style="font-size:.8rem">We only use these details for testing, your report and contacting you about it. No health information is collected here.</p>
</form><div id="done" class="ok" hidden></div></section></main>
<script>
var f=document.getElementById('f'),dob=document.getElementById('date_of_birth'),g=document.getElementById('guardian');
function age(v){if(!v)return null;var d=new Date(v),n=new Date();var a=n.getFullYear()-d.getFullYear();if(n.getMonth()<d.getMonth()||(n.getMonth()===d.getMonth()&&n.getDate()<d.getDate()))a--;return a}
dob.addEventListener('change',function(){var a=age(dob.value);g.hidden=!(a!==null&&a<18)});
f.addEventListener('submit',function(e){e.preventDefault();var fd=new FormData(f),b={token:${JSON.stringify(token)}};
 ['full_name','date_of_birth','email','phone','sex','position','dominant_leg','guardian_name','website'].forEach(function(k){var v=fd.get(k);if(v)b[k]=v});
 b.consent_contact=!!fd.get('consent_contact');b.consent_marketing=!!fd.get('consent_marketing');b.guardian_consent=!!fd.get('guardian_consent');
 var btn=f.querySelector('button');btn.disabled=true;document.getElementById('err').textContent='';
 fetch('/api/performance/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(function(r){return r.json().then(function(j){return{ok:r.ok,j:j}})}).then(function(x){
  if(!x.ok){btn.disabled=false;var m=x.j.error||'Something went wrong';if(x.j.fields){m=Object.values(x.j.fields).join(' ')}document.getElementById('err').textContent=m;return}
  f.hidden=true;var d=document.getElementById('done');d.hidden=false;d.textContent='Thanks! You’re on the '+x.j.team+' list. Your coach will send your report after testing.';
 }).catch(function(){btn.disabled=false;document.getElementById('err').textContent='Couldn’t send. Check your connection and try again.'});
});
</script>${bookFabHtml(bookHref('performance-report', env.siteUrl))}</body></html>`;
}
