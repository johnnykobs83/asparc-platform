/**
 * Performance Testing: the test battery, its protocols and the evidence behind
 * every rating. Plain data (no db, no fs), so the dashboard and the server can
 * both import it.
 *
 * Rules for this file (same as the movement rubric):
 * - A rating is only given where a published norm or range exists for a matching
 *   population and protocol (`basis: 'research'`), or where ASPARC uses a stated
 *   coaching standard informed by the cited research (`basis: 'coaching'`).
 * - Where neither fits the athlete (age, sex, protocol), the test is tracked
 *   against the athlete's own previous results only. Nothing is invented.
 * - Every norm carries its reference key; every reference was read at source
 *   when this file was written (December 2026).
 */

export type Sex = 'M' | 'F';
export type DomainKey = 'speed' | 'power' | 'agility' | 'fitness' | 'mobility' | 'strength' | 'body';
export type Side = 'left' | 'right' | null;

export const DOMAINS: { key: DomainKey; name: string; blurb: string }[] = [
  { key: 'speed', name: 'Speed and acceleration', blurb: 'How quickly you get going and how fast you get.' },
  { key: 'power', name: 'Power', blurb: 'Explosive leg power, both legs and each leg.' },
  { key: 'agility', name: 'Change of direction', blurb: 'Stopping, turning and re-accelerating.' },
  { key: 'fitness', name: 'Fitness', blurb: 'Aerobic fitness and repeated-sprint ability.' },
  { key: 'mobility', name: 'Mobility', blurb: 'Ankle, hip and hamstring range, and left–right balance.' },
  { key: 'strength', name: 'Strength', blurb: 'Maximal leg strength relative to body mass.' },
  { key: 'body', name: 'Growth and body size', blurb: 'Height, body mass and growth-spurt timing.' },
];

export const REFS: Record<string, string> = {
  nowak25: 'Nowak M, Szymanek-Pilarczyk M, Stolarczyk A, Oleksy Ł, Muracki J, Wąsik J. Normative and limit values of speed, endurance and power tests results of young football players. Front Physiol 2025;15:1502694.',
  tomkinson18: 'Tomkinson GR, Carver KD, Atkinson F, et al. European normative values for physical fitness in children and adolescents aged 9–17 years: results from 2 779 165 Eurofit performances representing 30 countries. Br J Sports Med 2018;52(22):1445–1456.',
  tomkinson17: 'Tomkinson GR, Lang JJ, Tremblay MS, et al. International normative 20 m shuttle run values from 1 142 026 children and youth representing 50 countries. Br J Sports Med 2017;51(21):1545–1554.',
  haugen13: 'Haugen TA, Tønnessen E, Seiler S. Anaerobic performance testing of professional soccer players 1995–2010. Int J Sports Physiol Perform 2013;8(2):148–156.',
  mosler16: 'Mosler AB, Crossley KM, Thorborg K, et al. Hip strength and range of motion: normal values from a professional football league. J Sci Med Sport 2017;20(4):339–343.',
  bennell98: 'Bennell K, Talbot R, Wajswelner H, Techovanich W, Kelly D, Hall AJ. Intra-rater and inter-rater reliability of a weight-bearing lunge measure of ankle dorsiflexion. Aust J Physiother 1998;44(3):175–180.',
  hall17: 'Hall EA, Docherty CL. Validity of clinical outcome measures to evaluate ankle range of motion during the weight-bearing lunge test. J Sci Med Sport 2017;20(7):618–621.',
  chisholm12: 'Chisholm MD, Birmingham TB, Brown J, MacDermid J, Chesworth BM. Reliability and validity of a weight-bearing measure of ankle dorsiflexion range of motion. Physiother Can 2012;64(4):347–355.',
  pauole00: 'Pauole K, Madole K, Garhammer J, Lacourse M, Rozenek R. Reliability and validity of the T-test as a measure of agility, leg power, and leg speed in college-aged men and women. J Strength Cond Res 2000;14(4):443–450.',
  bangsbo08: 'Bangsbo J, Iaia FM, Krustrup P. The Yo-Yo intermittent recovery test: a useful tool for evaluation of physical performance in intermittent sports. Sports Med 2008;38(1):37–51.',
  fih_yoyo: 'International Hockey Federation (FIH). Yo-Yo Intermittent Recovery Test Level 1: norms for adult men and women. FIH fitness test standards (fih.hockey).',
  schmitz18: 'Schmitz B, Pfeifer C, Kreitz K, et al. The Yo-Yo intermittent tests: a systematic review and structured compendium of test results. Front Physiol 2018;9:870.',
  suchomel16: 'Suchomel TJ, Nimphius S, Stone MH. The importance of muscular strength in athletic performance. Sports Med 2016;46(10):1419–1449.',
  keiner22: 'Keiner M, Brauner T, Kadlubowski B, Sander A, Wirth K. The influence of maximum squatting strength on jump and sprint performance: a cross-sectional analysis of 492 youth soccer players. Int J Environ Res Public Health 2022;19(10):5835.',
  sanchezmedina17: 'Sánchez-Medina L, Pallarés JG, Pérez CE, Morán-Navarro R, González-Badillo JJ. Estimation of relative load from bar velocity in the full back squat exercise. Sports Med Int Open 2017;1(2):E80–E88.',
  pareja17: 'Pareja-Blanco F, Rodríguez-Rosell D, Sánchez-Medina L, et al. Effects of velocity loss during resistance training on athletic performance, strength gains and muscle adaptations. Scand J Med Sci Sports 2017;27(7):724–735.',
  bishop18: 'Bishop C, Turner A, Read P. Effects of inter-limb asymmetries on physical and sports performance: a systematic review. J Sports Sci 2018;36(10):1135–1144.',
  parkinson21: 'Parkinson AO, Apps CL, Morris JG, Barnett CT, Lewis MGC. The calculation, thresholds and reporting of inter-limb strength asymmetry: a systematic review. J Sports Sci Med 2021;20(4):594–617.',
  kotsifaki21: 'Kotsifaki A, Van Rossom S, Whiteley R, et al. Single leg hop for distance symmetry masks lower limb biomechanics: time to discuss hop distance as decision criterion for return to sport after ACL reconstruction? Br J Sports Med 2022;56(5):249–256.',
  mirkov08: 'Mirkov D, Nedeljkovic A, Kukolj M, Ugarkovic D, Jaric S. Evaluation of the reliability of soccer-specific field tests. J Strength Cond Res 2008;22(4):1046–1050.',
  zagatto09: 'Zagatto AM, Beck WR, Gobatto CA. Validity of the running anaerobic sprint test for assessing anaerobic power and predicting short-distance performances. J Strength Cond Res 2009;23(6):1820–1827.',
  moore15: 'Moore SA, McKay HA, Macdonald H, et al. Enhancing a somatic maturity prediction model. Med Sci Sports Exerc 2015;47(8):1755–1764.',
  cumming17: 'Cumming SP, Lloyd RS, Oliver JL, Eisenmann JC, Malina RM. Bio-banding in sport: applications to competition, talent identification, and strength and conditioning of youth athletes. Strength Cond J 2017;39(2):34–47.',
  vandyk19: 'van Dyk N, Behan FP, Whiteley R. Including the Nordic hamstring exercise in injury prevention programmes halves the rate of hamstring injuries: a systematic review and meta-analysis of 8459 athletes. Br J Sports Med 2019;53:1362–1370.',
  haroy19: 'Harøy J, et al. The Adductor Strengthening Programme prevents groin problems among male football players: a cluster-randomised controlled trial. Br J Sports Med 2019;53(3):145–152.',
  seitz14: 'Seitz LB, Reyes A, Tran TT, Sáez de Villarreal E, Haff GG. Increases in lower-body strength transfer positively to sprint performance: a systematic review with meta-analysis. Sports Med 2014;44(12):1693–1702.',
  ramirez20: 'Ramirez-Campillo R, Castillo D, Raya-González J, et al. Effects of plyometric jump training on jump and sprint performance in young male soccer players: a systematic review and meta-analysis. Sports Med 2020;50(12):2125–2143.',
  malone17: 'Malone S, Roe M, Doran DA, Gabbett TJ, Collins K. High chronic training loads and exposure to bouts of maximal velocity running reduce injury risk in elite Gaelic football. J Sci Med Sport 2017;20(3):250–254.',
  harper18: 'Harper DJ, Kiely J. Damaging nature of decelerations: do we adequately prepare players? BMJ Open Sport Exerc Med 2018;4(1):e000379.',
  fong11: 'Fong CM, Blackburn JT, Norcross MF, McGrath M, Padua DA. Ankle-dorsiflexion range of motion and landing biomechanics. J Athl Train 2011;46(1):5–10.',
  thorborg17: 'Thorborg K, et al. Effect of specific exercise-based football injury prevention programmes on the overall injury rate in football: a systematic review and meta-analysis of the FIFA 11 and 11+ programmes. Br J Sports Med 2017;51:562–571.',
};

// ------------------------------------------------------------------ norms
/** Percentile values for one age (age at last birthday). Keys are percentiles, values are test results. */
export type Centiles = Record<number, number>;
export interface PercentileNorm {
  kind: 'percentile';
  ref: string;
  /** Who the norm describes, shown to the athlete. */
  population: string;
  sex: Sex | 'any';
  byAge: Record<number, Centiles>;
  /** Published norms are research; a coach's own squad table is coaching. Default research. */
  basis?: 'research' | 'coaching';
}
/** A published normal range or an ASPARC standard: good at or beyond `good`, fair at or beyond `fair`. */
export interface CutNorm {
  kind: 'cut';
  ref: string;
  basis: 'research' | 'coaching';
  population: string;
  sex: Sex | 'any';
  minAge?: number;
  maxAge?: number;
  good: number;
  fair: number;
  /** How the target is written for the athlete, e.g. "≥ 10 cm good · 8–10 cm fair". */
  target: string;
}
export type Norm = PercentileNorm | CutNorm;

// Nowak et al. 2025 (Table 2–3): 495 male academy footballers, Poland, 2018–2022, photocells, standing start 20 cm behind the first gate, indoor synthetic surface.
const NOWAK_10M: Record<number, Centiles> = {
  12: { 3: 2.149, 10: 2.102, 25: 2.059, 50: 1.984, 75: 1.928, 90: 1.873, 97: 1.813 },
  13: { 3: 2.192, 10: 2.115, 25: 2.009, 50: 1.935, 75: 1.869, 90: 1.812, 97: 1.769 },
  14: { 3: 2.028, 10: 1.967, 25: 1.9, 50: 1.842, 75: 1.788, 90: 1.746, 97: 1.725 },
  15: { 3: 1.964, 10: 1.937, 25: 1.864, 50: 1.803, 75: 1.764, 90: 1.719, 97: 1.688 },
  16: { 3: 1.965, 10: 1.904, 25: 1.844, 50: 1.788, 75: 1.729, 90: 1.69, 97: 1.651 },
};
const NOWAK_30M: Record<number, Centiles> = {
  12: { 3: 5.292, 10: 5.063, 25: 4.974, 50: 4.862, 75: 4.683, 90: 4.554, 97: 4.395 },
  13: { 3: 5.08, 10: 4.963, 25: 4.809, 50: 4.65, 75: 4.484, 90: 4.352, 97: 4.312 },
  14: { 3: 4.825, 10: 4.663, 25: 4.5, 50: 4.372, 75: 4.282, 90: 4.17, 97: 4.126 },
  15: { 3: 4.617, 10: 4.461, 25: 4.348, 50: 4.268, 75: 4.172, 90: 4.122, 97: 4.093 },
  16: { 3: 4.573, 10: 4.462, 25: 4.315, 50: 4.22, 75: 4.123, 90: 4.046, 97: 3.957 },
};
const NOWAK_SLJ: Record<number, Centiles> = {
  12: { 3: 170, 10: 177, 25: 180, 50: 195, 75: 204, 90: 214, 97: 227 },
  13: { 3: 180, 10: 187, 25: 196, 50: 203, 75: 218, 90: 232, 97: 246 },
  14: { 3: 195, 10: 201, 25: 210, 50: 223, 75: 234, 90: 248, 97: 268 },
  15: { 3: 201, 10: 212, 25: 222, 50: 232, 75: 240, 90: 246, 97: 252 },
  16: { 3: 201, 10: 212, 25: 228, 50: 235, 75: 244, 90: 255, 97: 260 },
};
// Tomkinson et al. 2018 (Eurofit, Tables 3–4): general European population, 9–17 y.
const EURO_SBJ_M: Record<number, Centiles> = { 9: { 10: 107.9, 50: 133.8, 90: 159.5 }, 10: { 10: 115.3, 50: 142.4, 90: 169.3 }, 11: { 10: 123.5, 50: 151.9, 90: 180.2 }, 12: { 10: 131.0, 50: 160.7, 90: 190.3 }, 13: { 10: 138.5, 50: 169.7, 90: 200.9 }, 14: { 10: 148.1, 50: 181.4, 90: 214.6 }, 15: { 10: 157.8, 50: 192.9, 90: 227.9 }, 16: { 10: 164.5, 50: 200.8, 90: 237.0 }, 17: { 10: 168.9, 50: 205.8, 90: 242.7 } };
const EURO_SBJ_F: Record<number, Centiles> = { 9: { 10: 98.4, 50: 123.9, 90: 149.7 }, 10: { 10: 105.9, 50: 132.3, 90: 159.0 }, 11: { 10: 113.3, 50: 140.6, 90: 168.2 }, 12: { 10: 119.0, 50: 147.1, 90: 175.6 }, 13: { 10: 121.9, 50: 150.4, 90: 179.3 }, 14: { 10: 123.7, 50: 152.5, 90: 181.7 }, 15: { 10: 124.9, 50: 153.9, 90: 183.1 }, 16: { 10: 125.6, 50: 154.6, 90: 183.9 }, 17: { 10: 127.2, 50: 156.4, 90: 186.0 } };
const EURO_SR_M: Record<number, Centiles> = { 9: { 10: 8.1, 50: 16.0, 90: 24.3 }, 10: { 10: 8.1, 50: 16.1, 90: 24.5 }, 11: { 10: 8.1, 50: 16.1, 90: 24.5 }, 12: { 10: 8.2, 50: 16.1, 90: 24.6 }, 13: { 10: 8.3, 50: 16.5, 90: 25.2 }, 14: { 10: 9.1, 50: 18.0, 90: 27.5 }, 15: { 10: 10.3, 50: 20.3, 90: 30.9 }, 16: { 10: 11.1, 50: 21.4, 90: 32.4 }, 17: { 10: 11.9, 50: 22.6, 90: 33.9 } };
const EURO_SR_F: Record<number, Centiles> = { 9: { 10: 10.2, 50: 18.6, 90: 27.2 }, 10: { 10: 10.8, 50: 19.2, 90: 27.7 }, 11: { 10: 11.7, 50: 20.1, 90: 28.6 }, 12: { 10: 12.9, 50: 21.4, 90: 30.0 }, 13: { 10: 14.4, 50: 23.1, 90: 31.9 }, 14: { 10: 15.6, 50: 24.5, 90: 33.5 }, 15: { 10: 16.4, 50: 25.4, 90: 34.4 }, 16: { 10: 16.9, 50: 25.9, 90: 34.9 }, 17: { 10: 17.2, 50: 26.1, 90: 35.2 } };
// Tomkinson et al. 2017 (Table 3): 20 m shuttle run laps, 1-min stages from 8.5 km/h.
const SRT_M: Record<number, Centiles> = { 9: { 10: 14, 20: 20, 50: 32, 80: 45, 90: 52 }, 10: { 10: 14, 20: 21, 50: 33, 80: 47, 90: 55 }, 11: { 10: 15, 20: 22, 50: 36, 80: 51, 90: 60 }, 12: { 10: 16, 20: 24, 50: 39, 80: 57, 90: 67 }, 13: { 10: 18, 20: 26, 50: 44, 80: 64, 90: 75 }, 14: { 10: 20, 20: 29, 50: 48, 80: 70, 90: 81 }, 15: { 10: 22, 20: 31, 50: 52, 80: 74, 90: 86 }, 16: { 10: 23, 20: 33, 50: 54, 80: 78, 90: 91 }, 17: { 10: 25, 20: 35, 50: 57, 80: 81, 90: 95 } };
const SRT_F: Record<number, Centiles> = { 9: { 10: 12, 20: 17, 50: 26, 80: 36, 90: 42 }, 10: { 10: 11, 20: 17, 50: 27, 80: 38, 90: 44 }, 11: { 10: 11, 20: 16, 50: 28, 80: 40, 90: 46 }, 12: { 10: 10, 20: 16, 50: 28, 80: 41, 90: 48 }, 13: { 10: 10, 20: 17, 50: 29, 80: 42, 90: 50 }, 14: { 10: 10, 20: 17, 50: 29, 80: 43, 90: 50 }, 15: { 10: 10, 20: 17, 50: 30, 80: 44, 90: 51 }, 16: { 10: 10, 20: 17, 50: 30, 80: 44, 90: 52 }, 17: { 10: 11, 20: 17, 50: 30, 80: 45, 90: 53 } };

const pct = (ref: string, population: string, sex: Sex | 'any', byAge: Record<number, Centiles>): PercentileNorm => ({ kind: 'percentile', ref, population, sex, byAge });

// ------------------------------------------------------------------ the tests
export interface TestDef {
  key: string;
  name: string;
  short: string;
  domain: DomainKey;
  unit: string;
  /** true = a bigger number is better. */
  higher: boolean;
  side: Side;
  /** For left/right tests: the other side's key (for symmetry). */
  pair?: string;
  /** Decimal places to record. */
  dp: number;
  min: number;
  max: number;
  /** Best of trials, or mean, when several trials are entered. */
  trials: 'best' | 'none';
  /** Smallest change ASPARC treats as real (beyond measurement noise), as a % of the value or in units. */
  noise: { pct?: number; abs?: number; basis: 'research' | 'coaching'; ref: string };
  norms: Norm[];
  protocol: { equipment: string; setup: string; procedure: string; scoring: string; errors: string; safety: string };
  /** One sentence the athlete sees: why this quality matters. */
  why: string;
  whyRef?: string;
  /** Program exercises when this test needs work. */
  exercises: string[];
  /** Hidden from the test picker (measured as part of another entry, or an archived custom test). */
  hidden?: boolean;
  /** Built by staff in the dashboard (perf_custom_tests). */
  custom?: boolean;
}

const SPRINT_NOISE = { pct: 2, basis: 'coaching' as const, ref: 'mirkov08' };

export const TESTS: TestDef[] = [
  // ---- body (context for norms and maturity)
  {
    key: 'height_cm', name: 'Standing height', short: 'Height', domain: 'body', unit: 'cm', higher: true, side: null, dp: 1, min: 90, max: 230, trials: 'none',
    noise: { abs: 0.5, basis: 'coaching', ref: 'moore15' }, norms: [],
    protocol: { equipment: 'Stadiometer or wall tape.', setup: 'Barefoot, heels together against the wall, head level.', procedure: 'Take a breath in and stand tall; lower the headboard to the crown.', scoring: 'Nearest 0.1 cm. Measure at the same time of day each time.', errors: 'Shoes on; head tilted; slouching.', safety: '—' },
    why: 'Used with sitting height, age and sex to estimate growth-spurt timing for juniors.', whyRef: 'moore15', exercises: [],
  },
  {
    key: 'sitting_height_cm', name: 'Sitting height', short: 'Sitting ht', domain: 'body', unit: 'cm', higher: true, side: null, dp: 1, min: 40, max: 130, trials: 'none',
    noise: { abs: 0.5, basis: 'coaching', ref: 'moore15' }, norms: [],
    protocol: { equipment: 'Stadiometer and a bench of known height.', setup: 'Sit tall on the bench, hands on thighs, back against the wall.', procedure: 'Measure to the crown, then subtract the bench height.', scoring: 'Head to seat, nearest 0.1 cm (about half of standing height).', errors: 'Forgetting to subtract the bench; slumping.', safety: '—' },
    why: 'Leg-length growth comes first in the growth spurt, so sitting height helps time it.', whyRef: 'moore15', exercises: [],
  },
  {
    key: 'body_mass_kg', name: 'Body mass', short: 'Mass', domain: 'body', unit: 'kg', higher: true, side: null, dp: 1, min: 20, max: 200, trials: 'none',
    noise: { abs: 1, basis: 'coaching', ref: 'suchomel16' }, norms: [],
    protocol: { equipment: 'Calibrated scales.', setup: 'Light clothing, no shoes.', procedure: 'Stand still in the middle of the scales.', scoring: 'Nearest 0.1 kg. Same time of day each time.', errors: 'Shoes or heavy clothing.', safety: '—' },
    why: 'Needed for relative strength and sprint power.', exercises: [],
  },
  // ---- speed
  {
    key: 'sprint_10m', name: '10 m sprint', short: '10 m', domain: 'speed', unit: 's', higher: false, side: null, dp: 2, min: 1.2, max: 4, trials: 'best',
    noise: SPRINT_NOISE,
    norms: [pct('nowak25', 'male academy footballers of your age (Nowak et al. 2025)', 'M', NOWAK_10M)],
    protocol: {
      equipment: 'Electronic timing gates at 0 and 10 m (single-beam gates at hip height), tape measure, cones.',
      setup: 'Standing two-point start with the front foot 20 cm behind the first gate. Same surface and footwear each time.',
      procedure: 'Start in your own time (no rocking or arm swing). Sprint flat out through the 10 m gate. 3 trials, at least 2 min rest.',
      scoring: 'Best time to 0.01 s. Hand timing is not comparable with the norms: use gates.',
      errors: 'Rocking back before the start; standing up too early; easing off before the gate.',
      safety: 'Full warm-up including build-up runs. 15 m clear run-off.',
    },
    why: 'Most sprints in football are short; early acceleration wins first-to-the-ball contests.', whyRef: 'haugen13', exercises: ['wall_drive', 'sled_push', 'split_squat', 'a_skip'],
  },
  {
    key: 'sprint_30m', name: '30 m sprint', short: '30 m', domain: 'speed', unit: 's', higher: false, side: null, dp: 2, min: 3, max: 8, trials: 'best',
    noise: SPRINT_NOISE,
    norms: [pct('nowak25', 'male academy footballers of your age (Nowak et al. 2025)', 'M', NOWAK_30M)],
    protocol: {
      equipment: 'Timing gates at 0, 10 and 30 m.', setup: 'As the 10 m sprint (record the 10 m split from the same run).',
      procedure: 'Sprint flat out through 30 m. 3 trials, 2–3 min rest.', scoring: 'Best time to 0.01 s.',
      errors: 'Decelerating before the last gate; inconsistent start.', safety: 'Full warm-up. 20 m clear run-off.',
    },
    why: 'Combines acceleration with reaching high speed.', whyRef: 'haugen13', exercises: ['wall_drive', 'a_skip', 'wicket', 'flying', 'split_squat'],
  },
  {
    key: 'sprint_40m', name: '40 m sprint', short: '40 m', domain: 'speed', unit: 's', higher: false, side: null, dp: 2, min: 4, max: 10, trials: 'best',
    noise: SPRINT_NOISE, norms: [],
    protocol: {
      equipment: 'Timing gates at 0, 10, 20, 30 and 40 m if possible.', setup: 'As the 10 m sprint.',
      procedure: 'Sprint flat out through 40 m. 2–3 trials, 3 min rest.', scoring: 'Best time to 0.01 s. Splits let us estimate top speed.',
      errors: 'Easing off early.', safety: 'Full warm-up. 25 m clear run-off.',
    },
    why: 'Most players reach top speed between 20 and 40 m.', whyRef: 'haugen13', exercises: ['a_skip', 'wicket', 'flying', 'nordic'],
  },
  {
    key: 'max_velocity', name: 'Top speed', short: 'Top speed', domain: 'speed', unit: 'km/h', higher: true, side: null, dp: 1, min: 10, max: 45, trials: 'best',
    noise: { pct: 2, basis: 'coaching', ref: 'haugen13' }, norms: [],
    protocol: {
      equipment: 'Timing gates 10 m apart after a 20–30 m run-in (flying 10 m), radar, or a validated GPS unit.', setup: 'Flying start: build up over 20–30 m.',
      procedure: 'Hold top speed through the flying zone. 2–3 trials, full recovery.', scoring: 'km/h = 36 ÷ flying 10 m time (s). Best trial.',
      errors: 'Too short a run-in; easing off.', safety: 'Only when fully warmed up; never early in pre-season without build-up.',
    },
    why: 'Regularly touching top speed in training is linked with fewer injuries.', whyRef: 'malone17', exercises: ['flying', 'wicket', 'nordic'],
  },
  // ---- power
  {
    key: 'broad_jump', name: 'Standing broad jump', short: 'Broad jump', domain: 'power', unit: 'cm', higher: true, side: null, dp: 0, min: 50, max: 380, trials: 'best',
    noise: { pct: 3, basis: 'coaching', ref: 'mirkov08' },
    norms: [
      pct('nowak25', 'male academy footballers of your age (Nowak et al. 2025)', 'M', NOWAK_SLJ),
      pct('tomkinson18', 'European boys of your age (Eurofit, Tomkinson et al. 2018)', 'M', EURO_SBJ_M),
      pct('tomkinson18', 'European girls of your age (Eurofit, Tomkinson et al. 2018)', 'F', EURO_SBJ_F),
    ],
    protocol: {
      equipment: 'Tape measure fixed to a non-slip floor; take-off line.', setup: 'Feet shoulder-width, toes behind the line.',
      procedure: 'Swing the arms and jump forward as far as possible, landing on both feet and holding the landing. 3 trials.',
      scoring: 'Take-off line to the back of the nearest heel, to the cm. Best valid trial (falls back = no jump).',
      errors: 'Stepping or falling back; one-foot take-off; measuring to the toes.', safety: 'Non-slip surface; land softly.',
    },
    why: 'A simple, reliable measure of explosive leg power that tracks sprint ability.', whyRef: 'tomkinson18', exercises: ['cmj_ex', 'broad_stick', 'hurdle_hops', 'goblet_squat'],
  },
  {
    key: 'sl_broad_jump_left', name: 'Single-leg broad jump (left)', short: 'SL jump L', domain: 'power', unit: 'cm', higher: true, side: 'left', pair: 'sl_broad_jump_right', dp: 0, min: 20, max: 300, trials: 'best',
    noise: { pct: 4, basis: 'coaching', ref: 'mirkov08' }, norms: [],
    protocol: {
      equipment: 'Tape measure, take-off line.', setup: 'Stand on the test leg, toes behind the line.',
      procedure: 'Jump forward as far as possible off one leg and land on the same leg; hold 2 s. 3 trials each leg.',
      scoring: 'Take-off line to heel, to the cm. Best valid trial (loss of balance = repeat).', errors: 'Touching down with the other foot; not holding the landing.', safety: 'Build up with sub-maximal hops.',
    },
    why: 'Shows how much power each leg produces on its own.', whyRef: 'bishop18', exercises: ['sl_bound', 'hop_hold', 'split_squat'],
  },
  {
    key: 'sl_broad_jump_right', name: 'Single-leg broad jump (right)', short: 'SL jump R', domain: 'power', unit: 'cm', higher: true, side: 'right', pair: 'sl_broad_jump_left', dp: 0, min: 20, max: 300, trials: 'best',
    noise: { pct: 4, basis: 'coaching', ref: 'mirkov08' }, norms: [],
    protocol: {
      equipment: 'Tape measure, take-off line.', setup: 'Stand on the test leg, toes behind the line.',
      procedure: 'Jump forward as far as possible off one leg and land on the same leg; hold 2 s. 3 trials each leg.',
      scoring: 'Take-off line to heel, to the cm. Best valid trial.', errors: 'Touching down with the other foot; not holding the landing.', safety: 'Build up with sub-maximal hops.',
    },
    why: 'Shows how much power each leg produces on its own.', whyRef: 'bishop18', exercises: ['sl_bound', 'hop_hold', 'split_squat'],
  },
  // ---- change of direction
  {
    key: 't_test', name: 'T-test (agility)', short: 'T-test', domain: 'agility', unit: 's', higher: false, side: null, dp: 2, min: 7, max: 20, trials: 'best',
    noise: { pct: 2, basis: 'coaching', ref: 'pauole00' },
    norms: [
      { kind: 'cut', ref: 'pauole00', basis: 'coaching', population: 'adult team-sport athletes (men)', sex: 'M', minAge: 18, good: 10.5, fair: 11.5, target: '≤ 10.5 s good · 10.5–11.5 s fair' },
      { kind: 'cut', ref: 'pauole00', basis: 'coaching', population: 'adult team-sport athletes (women)', sex: 'F', minAge: 18, good: 11.5, fair: 12.5, target: '≤ 11.5 s good · 11.5–12.5 s fair' },
    ],
    protocol: {
      equipment: '4 cones, timing gate at the start/finish, tape measure.',
      setup: 'Cone A start; cone B 9.14 m (10 yd) straight ahead; cones C and D 4.57 m (5 yd) either side of B.',
      procedure: 'Sprint A→B (touch the base), shuffle left to C (touch), shuffle right to D (touch), shuffle back to B (touch), backpedal to A. Face forward, never cross the feet. 3 trials, 2 min rest.',
      scoring: 'Best time to 0.01 s. Crossed feet or a missed cone = no trial.', errors: 'Crossing the feet; not touching the cones; turning the body.', safety: 'Good traction; warm up lateral movement.',
    },
    why: 'Combines acceleration, braking and lateral movement.', whyRef: 'pauole00', exercises: ['decel', 'lateral_bound', 'copenhagen', 'split_squat'],
  },
  // ---- fitness
  {
    key: 'shuttle_20m', name: '20 m shuttle run (beep test)', short: 'Beep test', domain: 'fitness', unit: 'laps', higher: true, side: null, dp: 0, min: 1, max: 200, trials: 'none',
    noise: { abs: 4, basis: 'coaching', ref: 'tomkinson17' },
    norms: [
      pct('tomkinson17', 'boys of your age worldwide (Tomkinson et al. 2017)', 'M', SRT_M),
      pct('tomkinson17', 'girls of your age worldwide (Tomkinson et al. 2017)', 'F', SRT_F),
    ],
    protocol: {
      equipment: 'Flat 20 m lane, cones, the standard audio (1-min stages from 8.5 km/h, +0.5 km/h per stage).', setup: 'Indoor or calm conditions; non-slip surface.',
      procedure: 'Run to the line on each beep. The test ends the second time the athlete fails to reach the line in time.', scoring: 'Completed laps (20 m each).',
      errors: 'Turning before the line; different audio versions (only the 1-min stage version matches the norms).', safety: 'Medical clearance for anyone unwell. Cool down.',
    },
    why: 'Aerobic fitness lets you repeat high-intensity efforts and recover between them.', whyRef: 'tomkinson17', exercises: ['tempo_runs', 'hiit_15_15'],
  },
  {
    key: 'yoyo_ir1', name: 'Yo-Yo Intermittent Recovery Level 1', short: 'Yo-Yo IR1', domain: 'fitness', unit: 'm', higher: true, side: null, dp: 0, min: 40, max: 4000, trials: 'none',
    noise: { pct: 8, basis: 'coaching', ref: 'bangsbo08' },
    norms: [
      { kind: 'cut', ref: 'fih_yoyo', basis: 'coaching', population: 'adult men (published Yo-Yo IR1 rating scale)', sex: 'M', minAge: 16, good: 1520, fair: 1040, target: '≥ 1520 m good · 1040–1520 m fair' },
      { kind: 'cut', ref: 'fih_yoyo', basis: 'coaching', population: 'adult women (published Yo-Yo IR1 rating scale)', sex: 'F', minAge: 16, good: 1000, fair: 680, target: '≥ 1000 m good · 680–1000 m fair' },
    ],
    protocol: {
      equipment: 'Cones at 0, 20 m and a 5 m recovery zone; the official Yo-Yo IR1 audio.', setup: 'Flat grass or indoor surface; same footwear.',
      procedure: '2 × 20 m shuttles at increasing speed with 10 s active recovery (2 × 5 m jog). Ends at the second failure to reach the line.', scoring: 'Total distance (m).',
      errors: 'Starting the recovery jog late; wrong audio level.', safety: 'Maximal test: full warm-up, medical clearance.',
    },
    why: 'Measures the ability to repeat intense running and recover, which is the shape of football.', whyRef: 'bangsbo08', exercises: ['hiit_15_15', 'rsa_reps', 'tempo_runs'],
  },
  {
    key: 'shuttle_300m', name: '300 m shuttle', short: '300 m', domain: 'fitness', unit: 's', higher: false, side: null, dp: 1, min: 40, max: 120, trials: 'none',
    noise: { pct: 3, basis: 'coaching', ref: 'mirkov08' }, norms: [],
    protocol: {
      equipment: 'Cones 50 m apart, stopwatch or gates.', setup: '50 m out-and-back lane.', procedure: '6 × 50 m continuous (3 out-and-backs), touching the line at each turn.',
      scoring: 'Total time to 0.1 s.', errors: 'Short turns; pacing too fast early.', safety: 'Very demanding: full warm-up, monitor recovery.',
    },
    why: 'Anaerobic capacity: holding a hard pace when it hurts.', exercises: ['rsa_reps', 'hiit_15_15'],
  },
  {
    key: 'shuttle_1500m', name: '1500 m shuttle', short: '1500 m', domain: 'fitness', unit: 's', higher: false, side: null, dp: 0, min: 200, max: 900, trials: 'none',
    noise: { pct: 3, basis: 'coaching', ref: 'mirkov08' }, norms: [],
    protocol: {
      equipment: 'Cones, stopwatch.', setup: 'Fixed shuttle course (record the lane length so re-tests match).', procedure: '1500 m of continuous shuttles as fast as possible.',
      scoring: 'Total time to the second.', errors: 'Changing the lane length between tests.', safety: 'Maximal effort: warm up and cool down.',
    },
    why: 'An aerobic benchmark you can repeat on any field.', exercises: ['tempo_runs', 'hiit_15_15'],
  },
  {
    key: 'rast', name: 'RAST (6 × 35 m)', short: 'RAST', domain: 'fitness', unit: 's (mean)', higher: false, side: null, dp: 2, min: 3, max: 12, trials: 'none',
    noise: { pct: 2, basis: 'coaching', ref: 'zagatto09' }, norms: [],
    protocol: {
      equipment: 'Timing gates at 0 and 35 m, a 10 s recovery timer, scales.', setup: 'Weigh the athlete first.',
      procedure: '6 maximal 35 m sprints, each starting 10 s after the last one finished.', scoring: 'Each sprint time. We work out peak and mean power, the fatigue index and the sprint decrement.',
      errors: 'Pacing; late restarts.', safety: 'Maximal: full warm-up, medical clearance.',
    },
    why: 'Repeated-sprint ability: staying fast late in a game.', whyRef: 'zagatto09', exercises: ['rsa_reps', 'hiit_15_15'],
  },
  // ---- mobility
  ...(['left', 'right'] as const).map((s): TestDef => ({
    key: `knee_to_wall_${s}`, name: `Knee-to-wall (${s})`, short: `KTW ${s === 'left' ? 'L' : 'R'}`, domain: 'mobility', unit: 'cm', higher: true, side: s, pair: `knee_to_wall_${s === 'left' ? 'right' : 'left'}`, dp: 1, min: 0, max: 25, trials: 'best',
    noise: { abs: 1.5, basis: 'research', ref: 'chisholm12' },
    norms: [{ kind: 'cut', ref: 'hall17', basis: 'coaching', population: 'healthy adults, who averaged about 10 cm', sex: 'any', good: 10, fair: 8, target: '≥ 10 cm good · 8–10 cm fair' }],
    protocol: {
      equipment: 'Wall, tape measure on the floor at 90° to the wall.', setup: 'Barefoot, test foot along the tape, big toe pointing at the wall.',
      procedure: 'Lunge the knee to the wall over the 2nd toe with the heel down. Move the foot back until the knee only just touches with the heel still down.',
      scoring: 'Big toe to wall, to 0.1 cm. Best of 3 each side.', errors: 'Heel lifting; knee drifting inward; foot turning out.', safety: 'Stop for ankle or knee pain.',
    },
    why: 'Ankle range lets the knee travel forward when you land and squat; limited range is linked with stiffer landings.', whyRef: 'fong11', exercises: ['ankle_mob', 'calf_stretch', 'heel_goblet'],
  })),
  ...(['left', 'right'] as const).map((s): TestDef => ({
    key: `hip_ir_${s}`, name: `Hip internal rotation (${s})`, short: `Hip IR ${s === 'left' ? 'L' : 'R'}`, domain: 'mobility', unit: '°', higher: true, side: s, pair: `hip_ir_${s === 'left' ? 'right' : 'left'}`, dp: 0, min: 0, max: 80, trials: 'best',
    noise: { abs: 5, basis: 'coaching', ref: 'mosler16' },
    norms: [{ kind: 'cut', ref: 'mosler16', basis: 'research', population: 'professional male footballers (normal range 24–40°)', sex: 'M', minAge: 16, good: 28, fair: 24, target: '≥ 28° good · 24–28° fair (pro normal range 24–40°)' }],
    protocol: {
      equipment: 'Goniometer or inclinometer.', setup: 'Seated or supine with the hip and knee at 90°; pelvis held level.',
      procedure: 'Rotate the hip passively (foot out) to the firm end of range without the pelvis moving.', scoring: 'Degrees from vertical, best of 2 each side.',
      errors: 'Pelvis lifting or shifting; measuring in a different position from last time.', safety: 'Stop for groin or hip pain.',
    },
    why: 'Hip rotation lets you turn and change direction; it is a common measure in groin and hip screening.', whyRef: 'mosler16', exercises: ['hip_9090', 'hip_ir_mob', 'copenhagen'],
  })),
  ...(['left', 'right'] as const).map((s): TestDef => ({
    key: `hip_er_${s}`, name: `Hip external rotation (${s})`, short: `Hip ER ${s === 'left' ? 'L' : 'R'}`, domain: 'mobility', unit: '°', higher: true, side: s, pair: `hip_er_${s === 'left' ? 'right' : 'left'}`, dp: 0, min: 0, max: 90, trials: 'best',
    noise: { abs: 5, basis: 'coaching', ref: 'mosler16' },
    norms: [{ kind: 'cut', ref: 'mosler16', basis: 'research', population: 'professional male footballers (normal range 30–47°)', sex: 'M', minAge: 16, good: 34, fair: 30, target: '≥ 34° good · 30–34° fair (pro normal range 30–47°)' }],
    protocol: {
      equipment: 'Goniometer or inclinometer.', setup: 'Seated or supine with the hip and knee at 90°; pelvis held level.',
      procedure: 'Rotate the hip passively (foot in) to the firm end of range.', scoring: 'Degrees from vertical, best of 2 each side.',
      errors: 'Pelvis moving; changing position between tests.', safety: 'Stop for groin or hip pain.',
    },
    why: 'Hip rotation lets you turn and change direction; it is a common measure in groin and hip screening.', whyRef: 'mosler16', exercises: ['hip_9090', 'copenhagen'],
  })),
  ...(['left', 'right'] as const).map((s): TestDef => ({
    key: `hip_abd_${s}`, name: `Hip abduction (${s})`, short: `Hip ABD ${s === 'left' ? 'L' : 'R'}`, domain: 'mobility', unit: '°', higher: true, side: s, pair: `hip_abd_${s === 'left' ? 'right' : 'left'}`, dp: 0, min: 0, max: 90, trials: 'best',
    noise: { abs: 5, basis: 'coaching', ref: 'mosler16' },
    norms: [{ kind: 'cut', ref: 'mosler16', basis: 'research', population: 'professional male footballers (normal range 42–57°)', sex: 'M', minAge: 16, good: 46, fair: 42, target: '≥ 46° good · 42–46° fair (pro normal range 42–57°)' }],
    protocol: {
      equipment: 'Goniometer or inclinometer.', setup: 'Side-lying, bottom leg bent, pelvis vertical.',
      procedure: 'Lift the straight top leg passively into abduction without the pelvis rolling.', scoring: 'Degrees from horizontal, best of 2 each side.',
      errors: 'Pelvis rolling back; hip flexing.', safety: 'Stop for groin pain.',
    },
    why: 'Hip range for wide stances, lunges and cutting.', whyRef: 'mosler16', exercises: ['lateral_lunge', 'copenhagen'],
  })),
  {
    key: 'sit_and_reach', name: 'Sit-and-reach', short: 'Sit & reach', domain: 'mobility', unit: 'cm', higher: true, side: null, dp: 1, min: -20, max: 60, trials: 'best',
    noise: { abs: 2, basis: 'coaching', ref: 'tomkinson18' },
    norms: [
      pct('tomkinson18', 'European boys of your age (Eurofit, Tomkinson et al. 2018)', 'M', EURO_SR_M),
      pct('tomkinson18', 'European girls of your age (Eurofit, Tomkinson et al. 2018)', 'F', EURO_SR_F),
    ],
    protocol: {
      equipment: 'Sit-and-reach box with the feet line at 15 cm (Eurofit scale: reaching the toes = 15 cm).', setup: 'Barefoot, legs straight, soles flat against the box.',
      procedure: 'Reach forward slowly with both hands together and hold 2 s. No bouncing. 2 trials.', scoring: 'Furthest fingertip reach on the box scale, to 0.5 cm. Best trial.',
      errors: 'Bent knees; one hand ahead; bouncing; a box with a different zero.', safety: 'Warm up first.',
    },
    why: 'A general hamstring and lower-back flexibility check.', whyRef: 'tomkinson18', exercises: ['ham_floss', 'nordic'],
  },
  ...(['left', 'right'] as const).map((s): TestDef => ({
    key: `knee_flexion_${s}`, name: `Knee flexion (${s})`, short: `Knee flex ${s === 'left' ? 'L' : 'R'}`, domain: 'mobility', unit: '°', higher: true, side: s, pair: `knee_flexion_${s === 'left' ? 'right' : 'left'}`, dp: 0, min: 60, max: 170, trials: 'best',
    noise: { abs: 5, basis: 'coaching', ref: 'mosler16' }, norms: [],
    protocol: { equipment: 'Goniometer.', setup: 'Prone or supine; same position every time.', procedure: 'Bend the knee passively to the end of range.', scoring: 'Degrees, best of 2 each side.', errors: 'Hip moving; changing position.', safety: 'Stop for knee pain.' },
    why: 'Knee bend for deep squats and decelerating.', exercises: ['quad_stretch'],
  })),
  ...(['left', 'right'] as const).map((s): TestDef => ({
    key: `torso_rotation_${s}`, name: `Seated trunk rotation (${s})`, short: `Trunk rot ${s === 'left' ? 'L' : 'R'}`, domain: 'mobility', unit: '°', higher: true, side: s, pair: `torso_rotation_${s === 'left' ? 'right' : 'left'}`, dp: 0, min: 0, max: 100, trials: 'best',
    noise: { abs: 5, basis: 'coaching', ref: 'mosler16' }, norms: [],
    protocol: { equipment: 'Stick across the shoulders, floor protractor or inclinometer.', setup: 'Seated on a bench, knees together, hips fixed.', procedure: 'Rotate as far as possible keeping the hips still.', scoring: 'Degrees, best of 2 each side.', errors: 'Hips turning; leaning.', safety: 'Stop for back pain.' },
    why: 'Upper-back rotation for kicking, passing and turning.', exercises: ['thoracic_rot'],
  })),
  // ---- strength
  {
    key: 'back_squat_1rm', name: 'Back squat 1RM', short: 'Squat 1RM', domain: 'strength', unit: 'kg', higher: true, side: null, dp: 1, min: 10, max: 400, trials: 'none',
    noise: { pct: 5, basis: 'coaching', ref: 'suchomel16' }, norms: [],
    protocol: {
      equipment: 'Barbell, rack with safeties, plates. Qualified coach spotting.', setup: 'Only for athletes with sound squat technique and a training history. Parallel depth or deeper, same depth every test.',
      procedure: 'Warm-up sets rising in load, then single attempts with 3–5 min rest until the heaviest technically sound rep.', scoring: 'Heaviest successful rep (kg).',
      errors: 'Losing depth; spinal flexion under load.', safety: 'Not for beginners. For juniors and new lifters, use the velocity estimate instead.',
    },
    why: 'Stronger athletes tend to sprint, jump and change direction better.', whyRef: 'suchomel16', exercises: ['back_squat', 'split_squat', 'rdl'],
  },
  {
    key: 'squat_lv', name: 'Back squat load–velocity profile', short: 'Squat VBT', domain: 'strength', unit: 'kg (est. 1RM)', higher: true, side: null, dp: 1, min: 10, max: 400, trials: 'none',
    noise: { pct: 5, basis: 'coaching', ref: 'sanchezmedina17' }, norms: [],
    protocol: {
      equipment: 'Barbell and a validated velocity device (linear encoder or validated app).', setup: 'Same depth and technique as training; maximal intent on every concentric.',
      procedure: '3–5 loads from light (about 1.0 m/s) to heavy (about 0.5 m/s), 1–3 reps each, full rest.', scoring: 'Load and best mean velocity per load. 1RM is estimated where the line reaches 0.32 m/s (the mean velocity at 1RM in the full back squat).',
      errors: 'Not moving every rep as fast as possible; different depth.', safety: 'Sub-maximal: suitable for juniors with good technique.',
    },
    why: 'Estimates maximal strength without a true max lift.', whyRef: 'sanchezmedina17', exercises: ['back_squat', 'split_squat'],
  },
];

export const TEST: Record<string, TestDef> = Object.fromEntries(TESTS.map((t) => [t.key, t]));
export const VISIBLE_TESTS = TESTS.filter((t) => !t.hidden);

/** Velocity at 1RM in the full back squat (Sánchez-Medina et al. 2017: 0.32 ± 0.03 m/s). */
export const SQUAT_MVT = 0.32;

/** Suchomel et al. 2016 relative-strength phases (back squat 1RM ÷ body mass). */
export function strengthPhase(rel: number) {
  return rel >= 2 ? { name: 'Strength reserve', note: 'Squatting at least twice body mass is linked with better sprint and jump performance; extra strength now transfers less directly, so power and speed become the focus.' }
    : rel >= 0.5 ? { name: 'Strength association', note: 'In this range, gains in strength are closely linked with gains in speed and power, so strength training should pay off.' }
    : { name: 'Strength deficit', note: 'Building basic strength and lifting technique is the priority.' };
}

// ------------------------------------------------------------------ exercises
export interface Exercise { name: string; dose: string; cue: string; ref?: string }
export const EXERCISES: Record<string, Exercise> = {
  wall_drive: { name: 'Wall drive', dose: '3 × 5 s each leg', cue: 'Lean from the ankles, push the ground back, drive the knee up.' },
  sled_push: { name: 'Heavy sled push', dose: '4–6 × 10–15 m, full rest', cue: 'Low body angle, fast powerful steps.', ref: 'seitz14' },
  a_skip: { name: 'A-march → A-skip', dose: '2 × 20 m', cue: 'Knee up, toe up, strike down and back under the hips.' },
  wicket: { name: 'Wicket runs', dose: '3–4 × 20–30 m', cue: 'Mini hurdles at stride length; land under the hips.' },
  flying: { name: 'Flying 20 m sprints', dose: '3–5 reps, full recovery, weekly', cue: 'Build over 20 m, then hold top speed relaxed.', ref: 'malone17' },
  split_squat: { name: 'Rear-foot elevated split squat', dose: '3 × 6 each leg, 2× a week', cue: 'Front knee can travel; hips square.', ref: 'seitz14' },
  nordic: { name: 'Nordic hamstring curl', dose: '2 × 4–6, 1–2× a week', cue: 'Lower as slowly as you can; catch with the hands.', ref: 'vandyk19' },
  cmj_ex: { name: 'Countermovement jump', dose: '3 × 5, full recovery', cue: 'Fast dip, drive hips, knees and ankles together, swing the arms.', ref: 'ramirez20' },
  broad_stick: { name: 'Broad jump and stick', dose: '3 × 4', cue: 'Big arm swing, jump long, land soft and hold 2 s.', ref: 'ramirez20' },
  hurdle_hops: { name: 'Hurdle hops', dose: '3 × 5', cue: 'Short, stiff contacts; land quiet, knees over toes.', ref: 'ramirez20' },
  sl_bound: { name: 'Single-leg bounds', dose: '3 × 4 each leg', cue: 'Push long, land on the same leg, stick it.', ref: 'ramirez20' },
  hop_hold: { name: 'Hop and hold', dose: '2 × 5 each leg', cue: 'Quiet landing, knee over toe, hold 2 s.' },
  goblet_squat: { name: 'Goblet squat', dose: '3 × 8, 2–3× a week', cue: 'Sit between the heels, knees over the toes, chest proud.' },
  heel_goblet: { name: 'Heel-elevated goblet squat', dose: '3 × 8, 2× a week', cue: 'Heels on a small plate; let the knees travel forward.' },
  decel: { name: 'Acceleration–deceleration drill', dose: '4–6 × (10 m sprint, stop in 3–5 steps)', cue: 'Lower the hips, short steps, stop under control.', ref: 'harper18' },
  lateral_bound: { name: 'Lateral bound and stick', dose: '3 × 5 each way', cue: 'Push sideways off the outside leg, land and hold.' },
  copenhagen: { name: 'Copenhagen adductor', dose: '2 × 6–10 s each side, 2× a week', cue: 'Top leg on the bench, hips lifted in a straight line.', ref: 'haroy19' },
  tempo_runs: { name: 'Tempo runs', dose: '8–12 × 100 m at 70% with 100 m walk, 1–2× a week', cue: 'Relaxed, smooth running; talk-able at the end of each rep.' },
  hiit_15_15: { name: '15 s on / 15 s off intervals', dose: '2–3 sets of 8 min, 1–2× a week', cue: 'Run hard for 15 s, jog 15 s; keep every rep the same distance.' },
  rsa_reps: { name: 'Repeated sprints', dose: '2 sets of 6 × 30 m, 20 s rest, 4 min between sets', cue: 'Every rep flat out; stop the set if times fall away.' },
  ankle_mob: { name: 'Knee-to-wall ankle mobilisation', dose: '2 × 10 each side, daily', cue: 'Heel down, drive the knee over the toes to the wall.', ref: 'fong11' },
  calf_stretch: { name: 'Calf stretch (straight and bent knee)', dose: '2 × 30 s each, daily', cue: 'Back heel stays down; hold and breathe.', ref: 'fong11' },
  hip_9090: { name: '90/90 hip switches', dose: '2 × 8 each side, daily', cue: 'Sit tall, rotate both knees side to side without using the hands.' },
  hip_ir_mob: { name: 'Hip internal-rotation lift-offs', dose: '2 × 8 each side', cue: 'In 90/90, lift the back foot and knee off the floor slowly.' },
  lateral_lunge: { name: 'Lateral lunge', dose: '3 × 6 each side', cue: 'Sit back into one hip, other leg straight, chest up.' },
  ham_floss: { name: 'Active straight-leg raise', dose: '2 × 10 each side, daily', cue: 'Lift the straight leg as high as you can control, lower slowly.' },
  quad_stretch: { name: 'Couch stretch', dose: '2 × 30 s each side, daily', cue: 'Back knee against the wall, squeeze the glute, tall trunk.' },
  thoracic_rot: { name: 'Open-book rotation', dose: '2 × 8 each side, daily', cue: 'Side-lying, knees stacked; rotate the top arm open and follow it with the eyes.' },
  back_squat: { name: 'Back squat', dose: '3–4 × 3–6 at 75–85% 1RM, 2× a week; stop each set when bar speed drops about 20%', cue: 'Brace, controlled descent, drive up as fast as possible.', ref: 'pareja17' },
  rdl: { name: 'Romanian deadlift', dose: '3 × 6–8, 2× a week', cue: 'Soft knees, hips back, bar slides down the thighs.' },
  warmup: { name: 'Injury-prevention warm-up (FIFA 11+ / Perform+)', dose: 'Before every session', cue: 'Full routine, every session.', ref: 'thorborg17' },
};

/** Purchasable programs (services) matched to each domain, by service slug, most specific first. */
export const DOMAIN_SERVICES: Record<Exclude<DomainKey, 'body'>, string[]> = {
  speed: ['speed-development', 'individual-high-performance-6-week'],
  power: ['power-development', 'strength-conditioning'],
  agility: ['agility-change-of-direction', 'football-physical-preparation'],
  fitness: ['football-physical-preparation', 'individual-high-performance-6-week'],
  mobility: ['individual-athlete-development', 'strength-conditioning'],
  strength: ['strength-conditioning', 'power-development'],
};
/** Always worth offering: the flagship program, and the Academy for under-19s. */
export const FLAGSHIP_SERVICE = 'individual-high-performance-6-week';
export const JUNIOR_SERVICE = 'performance-academy';
