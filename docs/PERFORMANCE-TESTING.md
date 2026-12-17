# Performance Testing

Admin → **Performance Testing** (`/admin/performance`). This section replaces the Base44 "Peak Athlete Flow" app. Its features were rebuilt here. **No Base44 data was migrated**: 8 of its 11 athletes were seeded samples, and its 42 results were trial entries. Its benchmarks were fixed numbers with no source, and its research library was seeded with citations that could not be verified.

It works like Movement Analysis. Results are rated by a fixed rubric. A narrative is written from those ratings. Staff choose a program and share it. The athlete gets a 30-day private link to their report. The report can also offer programs to buy.

## Workflow

1. **Athletes & teams.**
   - Add athletes. Each athlete is an existing client, or a new client created on the spot.
   - Optionally put athletes in a team.
   - Record **sex** and **date of birth**. Without them, results are compared only with the athlete's own previous tests, because the norms are specific to age and sex.
   - A team can open a **sign-up link** (`/join/<token>`). Athletes enter their own details.
     - Under-18s need a parent or guardian's name and consent.
     - The athlete is matched to an existing client by email.
     - Staff get an `academy_enquiry` notification.
2. **New testing session.**
   - Pick a team or individual athletes.
   - Pick tests from a preset (junior battery, senior battery, mobility screen) or tick them one by one.
3. **Results grid.** Each cell takes one of:
   - one value;
   - several trials separated by commas (the best is kept);
   - for RAST, the six sprint times;
   - for squat VBT, `load@velocity` pairs (estimated 1RM at 0.32 m/s).

   Values outside a test's plausible range are rejected. Clearing a cell removes the result.
4. **Build reports.** Builds or rebuilds one report per athlete:
   - domain scores and ratings;
   - progress since the athlete's last session;
   - a suggested 4-week program (staff only);
   - suggested programs to buy.
5. **Report drawer.** Staff can:
   - change which programs are offered (only services that are *available*, have an *approved* price and a payment link);
   - share the program, optionally by email;
   - email or copy a fresh 30-day link.
6. **Athlete's report** (`/report/performance/<token>`), which shows:
   - summary, radar chart and domain tiles;
   - each result with its norm and source;
   - left–right symmetry and progress;
   - the shared program, with a **Start** button;
   - **Programs for you**, with **Buy** buttons that go to Stripe;
   - a **Book** button, print to PDF, limits and references.

   Each choice the athlete makes notifies staff (`qualified_lead`) and is recorded on the report.
7. **Squad overview.**
   - Each athlete's latest results across sessions, with a domain profile.
   - "Priorities": results rated *work on*.
   - Top-10 leaderboards per test.
   - The squad's average profile.

## Tests you build (Tests & evidence → Build a test)

Staff can add any test they run. A built test then appears everywhere a built-in test does: the test picker, the results grid, reports, the squad view, leaderboards and athletes' profiles. The builder asks for:

1. **The test**
   - name and a short label for the results grid;
   - the quality it measures;
   - unit and decimal places;
   - whether higher or lower is better;
   - a plausible range (typos outside it are rejected);
   - best-of-trials or one value;
   - optionally, separate left and right sides. These get a left–right comparison in reports: LSI for power tests, otherwise the difference compared with the smallest real change.
2. **Protocol**
   - equipment, set-up, procedure, scoring, common errors and safety;
   - a sentence for the athlete on why the test matters.
3. **Smallest real change**, in units or %. Smaller changes are reported as measurement noise. Add a source if the measurement error is published; otherwise it is labelled an ASPARC standard.
4. **Benchmarks** (optional; the first that fits the athlete's sex and age is used):
   - *Cut-offs:* a good value and a fair value, with an optional age range.
   - *Percentile table:* rows by age with P10–P90 (P50 plus at least one other required). At or above P50 is good, P25–P50 fair, below that work on.
   - Each benchmark is either **Research** or an **ASPARC target**:
     - Research needs its source and the population it describes. Both are printed on reports and in the reference list.
     - An ASPARC target needs no source and is labelled as such everywhere.
   - With no benchmark, athletes are tracked against their own previous results.
   - The form checks the benchmarks:
     - good must be on the better side of fair;
     - percentiles must run the right way;
     - every value must sit inside the plausible range.
   - **Try a result** previews how a value is rated for a given age and sex.
5. **Program exercises**, suggested when the test needs work.

**Duplicate** (on any test in the list, or in its protocol view) opens the builder pre-filled from the original under "(copy)". You rename it, change what's different and build it as a new test; the original isn't touched. For example, copy the countermovement jump, rename it "Single-leg countermovement jump", tick left and right sides, edit the procedure and the range, and build it.
- Copying one of your own tests copies its benchmarks too, with a prompt to check they still apply.
- Copying a built-in test copies its protocol, range, noise, sides and program exercises, but not its published norms: those only apply to the exact test and population they were measured on.
- RAST and the squat load–velocity profile can't be copied, because their values come from special calculators.

Once results use a test, its unit, direction and left/right setting are locked, so earlier results aren't misread. Name, protocol, benchmarks and the other settings can still change. A test with results can't be deleted. Archive it instead: it's hidden from new sessions, and its results stay readable. Deleting is owner-only and is only possible before any results exist. Built tests are stored in `perf_custom_tests` (migration `20261218000023`), and results use the test's key (`x_…`, plus `_left` / `_right`).

## Picking clients to test

New testing session → **Clients to test** searches the whole client database by name, email, mobile, sport or club. With an empty search it lists the most recent clients. A team session includes the team's active athletes plus any other clients picked. Clients can also be added to an open session the same way. Anyone tested is given a testing profile automatically, so they appear under Athletes & teams and on the squad view, and their results land on their client profile. A missing sex can be set straight from the results grid. Opening **Start a testing session** from a client's profile starts a new session with that client already picked (`/admin/performance?test_client=<id>`).

## Results on the client profile

The client profile (Admin → Clients → a client) is organised into tabs:

- **Overview**: details, a performance snapshot (latest domain scores, strengths, priorities, last tested), a movement analysis snapshot, health-form status, next visit and the latest note.
- **Testing results**
- **Movement analysis**
- **Bookings & payments**
- **Health form**
- **Notes**

Every result is stored against the client (`perf_results.customer_id`). The **Testing results** tab shows:

- their testing profile (sex, team, position, kicking leg, status), editable there;
- domain scores from their latest results;
- every test with its latest value, rating, and change since the previous result (judged against the test's noise);
- the full dated history per test, including invalid and pain-flagged trials;
- their reports, with links.

The same panel appears in the athlete drawer under Athletes & teams. It is backed by `GET /api/admin/performance/athletes/:customerId`.

## How results are rated (`lib/performance/evaluate.ts`)

Each result is rated in one of three ways:

- **Research norm, percentiles.** Used where a published table matches the athlete's age, sex and the test method. *Good* means at or above P50. *Fair* means P25–P50 (or the lowest published centile below that). Below that it is *work on*.
- **Research normal range or ASPARC target (cut-offs).** Each is labelled `research` or `coaching` on screen. Coaching targets are stated as ASPARC standards informed by the cited paper, never as population norms.
- **No matching norm.** The result is tracked against the athlete's own previous results. A change counts only when it is bigger than the test's measurement noise. Every noise threshold is labelled; all are ASPARC standards except knee-to-wall, which is published (MDC about 1.5 cm, Chisholm 2012).

Domain score = points as a percentage (good 2, fair 1, work on 0). Bands: Excellent ≥ 85, Good ≥ 70, Fair ≥ 50, otherwise Needs work.

### Extra checks

- **Left–right symmetry.**
  - Single-leg broad jump uses the limb symmetry index. Good is ≥ 90 % (Kotsifaki 2021). Fixed injury-risk cut-offs are *not* used, because the evidence doesn't support them (Bishop 2018; Parkinson 2021).
  - For range-of-motion tests, a difference bigger than measurement noise is flagged *fair*.
- **Strength.**
  - Relative squat strength is rated by Suchomel 2016 phases: < 0.5× body mass is a deficit, 0.5–2.0× is the association phase, > 2.0× is strength reserve. Adults only.
  - Under-18s are not rated (Keiner 2022: none of 492 youth players exceeded 2.0×).
  - Load–velocity profiles use 0.32 m/s as the velocity at 1RM for the full back squat (Sánchez-Medina 2017). Base44 used 0.15.
- **RAST.** Peak and mean power = mass × 35² / time³, plus fatigue decrement (Zagatto 2009).
- **Maturity.** If height, sitting height and body mass are entered, the athlete's maturity offset is shown. Youth reports carry a caveat about early and late developers (Cumming 2017).

### Norms in use

| Test | Norm | Who it applies to |
|---|---|---|
| 10 m, 30 m sprint | Nowak 2025 percentiles (P3–P97) | Male youth footballers aged 12–16. Photocells, start 20 cm behind the gate. |
| Standing broad jump | Nowak 2025, then Eurofit (Tomkinson 2018) | Male footballers 12–16, then boys or girls 9–17 |
| Sit-and-reach | Eurofit (Tomkinson 2018), toes = 15 cm | Boys or girls 9–17 |
| 20 m shuttle run | Tomkinson 2017 | Boys or girls 9–17 |
| Hip IR, ER, ABD | Mosler 2016/17 normal ranges | Professional male footballers, 16+ |
| Knee-to-wall | ASPARC target ≥ 10 cm good, ≥ 8 cm fair (healthy adults averaged about 10 cm; Hall & Docherty 2017) | All |
| T-test | ASPARC target informed by Pauole 2000 | Adults 18+ |
| Yo-Yo IR1 | ASPARC target from the published FIH rating scale | 16+ |
| Others (40 m, top speed, SL broad jump, 300 m / 1500 m shuttles, RAST, knee flexion, torso rotation, squat) | Athlete's own progress only | — |

The norms are in code (`lib/performance/catalog.ts`), so nobody can change them by accident. Admin → Test library & evidence shows each test's protocol, its norms and the full reference list. `tests/performance.test.ts` checks that every reference and exercise exists, and that every percentile table runs in the right direction.

## Programs to buy

Each report gets up to three suggested services:

- up to two matched to the weakest domains (`DOMAIN_SERVICES` in `catalog.ts`);
- then Performance Academy (under 18) or the Individual 6-Week High-Performance Program.

Only purchasable services are suggested or accepted. **Buy** checks that the service is on that athlete's report, records the click and notifies staff. It then redirects to the service's Stripe payment link. Payment itself is confirmed by Stripe and the existing payments flow, not by this page.

## Data and privacy

- Tables (migration `20261218000022_performance_testing.sql`): `perf_teams`, `perf_athletes`, `perf_sessions`, `perf_results`, `perf_reports`.
- Row-level security is on for all five tables. Anonymous access is denied. Admins can read and write.
- Deleting is owner-only (`data:delete`). Everyone else on staff has `performance:use`.
- Report links are signed (HMAC) and last 30 days. A fresh link invalidates the previous one.
- The program stays hidden from the athlete until staff share it.
- The sign-up form collects no health information.
- `/report` and `/join` are `noindex` and disallowed in `robots.txt`.

## Going live

1. Apply `supabase/migrations/20261218000022_performance_testing.sql` and `20261218000023_perf_custom_tests.sql` to the Supabase project. Until they're applied, the section shows a message asking for them.
2. Deploy.
3. Optional: set `OPENAI_API_KEY` for AI-written summaries. Without it, a summary is written from the ratings.
