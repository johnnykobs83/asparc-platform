import { z } from 'zod';

/**
 * Movement Analysis rubric: turns the measured angles into a rating, strengths,
 * areas to improve and a 4-week program. Deterministic on purpose, so the same
 * movement always gets the same score and every comment can be traced to a
 * criterion and its evidence. The AI only rewrites these findings in plain
 * language (lib/movement/narrative.ts); it never invents scores or claims.
 *
 * Targets marked `basis: 'research'` come from published norms; `basis: 'coaching'`
 * targets are ASPARC coaching standards informed by the cited research.
 */

export const MOVEMENTS = ['squat', 'run', 'land', 'slsq', 'hinge', 'custom'] as const;
export type MovementKey = (typeof MOVEMENTS)[number];
export const MOVEMENT_NAMES: Record<MovementKey, string> = {
  squat: 'Squat / lunge',
  run: 'Running / sprinting',
  land: 'Landing / drop jump',
  slsq: 'Single-leg squat',
  hinge: 'Hip hinge (RDL)',
  custom: 'Movement',
};

const num = z.number().finite().min(-360).max(360).nullable();
export const MovementSummary = z.object({
  movement: z.enum(MOVEMENTS),
  view: z.enum(['side', 'front']),
  duration_s: z.number().min(0).max(60),
  quality: z.number().min(0).max(1),
  side: z
    .object({
      peakKnee: num,
      peakHip: num,
      trunkAtPeak: num,
      shinAtPeak: num,
      ankleAtPeak: num,
      meanTrunk: num,
      strikes: z.array(z.object({ shin: z.number(), knee: z.number(), trunk: z.number() })).max(40).default([]),
    })
    .partial()
    .optional(),
  front: z.object({ maxFppaL: num, maxFppaR: num, maxPelvis: num, maxTrunkSide: num }).partial().optional(),
});
export type MovementSummary = z.infer<typeof MovementSummary>;

export const REFS: Record<string, string> = {
  hartmann13: 'Hartmann H, Wirth K, Klusemann M. Analysis of the load on the knee joint and vertebral column with changes in squatting depth and weight load. Sports Med 2013;43(10):993–1008.',
  fry03: 'Fry AC, Smith JC, Schilling BK. Effect of knee position on hip and knee torques during the barbell squat. J Strength Cond Res 2003;17(4):629–633.',
  fong11: 'Fong CM, Blackburn JT, Norcross MF, McGrath M, Padua DA. Ankle-dorsiflexion range of motion and landing biomechanics. J Athl Train 2011;46(1):5–10.',
  herrington10: 'Herrington L, Munro A. Drop jump landing knee valgus angle; normative data in a physically active population. Phys Ther Sport 2010;11(2):56–59.',
  crossley11: 'Crossley KM, Zhang WJ, Schache AG, Bryant A, Cowan SM. Performance on the single-leg squat task indicates hip abductor muscle function. Am J Sports Med 2011;39(4):866–873.',
  krosshaug16: 'Krosshaug T, Steffen K, Kristianslund E, et al. The vertical drop jump is a poor screening test for ACL injuries in female elite soccer and handball players: a prospective cohort study of 710 athletes. Am J Sports Med 2016;44(4):874–883.',
  leppanen17: 'Leppänen M, Pasanen K, Kujala UM, et al. Stiff landings are associated with increased ACL injury risk in young female basketball and floorball players. Am J Sports Med 2017;45(2):386–393.',
  dellavilla20: 'Della Villa F, Buckthorpe M, Grassi A, et al. Systematic video analysis of ACL injuries in professional male football (soccer). Br J Sports Med 2020;54(23):1423–1432.',
  donnellfink15: 'Donnell-Fink LA, Klara K, Collins JE, et al. Effectiveness of knee injury and anterior cruciate ligament tear prevention programs: a meta-analysis. PLoS One 2015;10(12):e0144063.',
  morin12: 'Morin J-B, Bourdin M, Edouard P, et al. Mechanical determinants of 100-m sprint running performance. Eur J Appl Physiol 2012;112(11):3921–3930.',
  wille14: 'Wille CM, Lenhart RL, Wang S, Thelen DG, Heiderscheit BC. Ability of sagittal kinematic variables to estimate ground reaction forces and joint kinetics in running. J Orthop Sports Phys Ther 2014;44(10):825–830.',
  chumanov12: 'Chumanov ES, Schache AG, Heiderscheit BC, Thelen DG. Hamstrings are most susceptible to injury during the late swing phase of sprinting. Br J Sports Med 2012;46(2):90.',
  vandyk19: 'van Dyk N, Behan FP, Whiteley R. Including the Nordic hamstring exercise in injury prevention programmes halves the rate of hamstring injuries: a systematic review and meta-analysis of 8459 athletes. Br J Sports Med 2019;53:1362–1370.',
  haroy19: 'Harøy J, et al. The Adductor Strengthening Programme prevents groin problems among male football players: a cluster-randomised controlled trial. Br J Sports Med 2019;53(3):145–152.',
  thorborg17: 'Thorborg K, et al. Effect of specific exercise-based football injury prevention programmes on the overall injury rate in football: a systematic review and meta-analysis of the FIFA 11 and 11+ programmes. Br J Sports Med 2017;51:562–571.',
  seitz14: 'Seitz LB, Reyes A, Tran TT, Sáez de Villarreal E, Haff GG. Increases in lower-body strength transfer positively to sprint performance: a systematic review with meta-analysis. Sports Med 2014;44(12):1693–1702.',
  wade23: 'Wade L, Needham L, Evans M, et al. Examination of 2D frontal and sagittal markerless motion capture: implications for markerless applications. PLoS One 2023.',
};

export const EXERCISES: Record<string, { name: string; dose: string; cue: string; ref?: string }> = {
  ankle_mob: { name: 'Knee-to-wall ankle mobilisation', dose: '2 × 10 each side, daily', cue: 'Heel down, drive the knee over the toes to the wall.', ref: 'fong11' },
  calf_stretch: { name: 'Calf stretch (straight and bent knee)', dose: '2 × 30 s each, daily', cue: 'Back heel stays down; hold, breathe, no bouncing.', ref: 'fong11' },
  goblet_squat: { name: 'Goblet squat', dose: '3 × 8, 2–3× a week', cue: 'Sit between the heels, knees track over the toes, chest proud.' },
  heel_goblet: { name: 'Heel-elevated goblet squat', dose: '3 × 8, 2× a week', cue: 'Heels on a small plate; lets the knees travel and the trunk stay tall.' },
  tempo_squat: { name: 'Tempo squat (3 s down)', dose: '3 × 6, 2× a week', cue: 'Control the descent; keep the bar or hands over mid-foot.' },
  box_squat: { name: 'Box squat to depth', dose: '3 × 8, 2× a week', cue: 'Touch the box softly at parallel, then drive up.' },
  side_plank_abd: { name: 'Side plank with top-leg lift', dose: '3 × 8 each side, 2–3× a week', cue: 'Hips high and square; lift the top leg slowly.', ref: 'crossley11' },
  band_walk: { name: 'Banded lateral walk', dose: '3 × 10 steps each way', cue: 'Knees out over the toes, pelvis level, small steps.', ref: 'crossley11' },
  sl_box_squat: { name: 'Single-leg squat to box (mirror)', dose: '3 × 6 each leg, 2–3× a week', cue: 'Knee over the second toe, hips level, chest tall.', ref: 'crossley11' },
  drop_stick: { name: 'Drop and stick', dose: '3 × 5, 2× a week', cue: 'Land on the balls of the feet, bend hips and knees together, freeze for 2 s.', ref: 'leppanen17' },
  hop_hold: { name: 'Hop and hold', dose: '2 × 5 each leg', cue: 'Quiet landing, knee over toe, hold 2 s.', ref: 'donnellfink15' },
  warmup: { name: 'Injury-prevention warm-up (FIFA 11+ / Perform+)', dose: 'Before every session', cue: 'Full routine, every session.', ref: 'thorborg17' },
  dowel_hinge: { name: 'Dowel hip hinge', dose: '2 × 10, daily in week 1', cue: 'Dowel touches head, upper back and tailbone; push the hips back.' },
  rdl: { name: 'Romanian deadlift', dose: '3 × 8, 2× a week', cue: 'Soft knees, hips back, bar slides down the thighs.' },
  nordic: { name: 'Nordic hamstring curl', dose: '2 × 4–6, 1–2× a week', cue: 'Lower as slowly as you can; catch with the hands.', ref: 'vandyk19' },
  copenhagen: { name: 'Copenhagen adductor', dose: '2 × 6–10 s each side, 2× a week', cue: 'Top leg on the bench, hips lifted in a straight line.', ref: 'haroy19' },
  a_skip: { name: 'A-march → A-skip', dose: '2 × 20 m', cue: 'Knee up, toe up, strike down and back under the hips.' },
  wicket: { name: 'Wicket runs', dose: '3–4 × 20–30 m', cue: 'Mini hurdles set to stride length; land under the hips.', ref: 'wille14' },
  wall_drive: { name: 'Wall drive', dose: '3 × 5 s each leg', cue: 'Lean from the ankles, push the ground back.', ref: 'morin12' },
  side_plank: { name: 'Side plank', dose: '3 × 20–30 s each side', cue: 'Straight line head to heels; brace.' },
};

export type Status = 'good' | 'fair' | 'work' | 'na';
export interface Finding {
  key: string;
  label: string;
  value: string;
  target: string;
  basis: 'research' | 'coaching';
  status: Status;
  why: string;
  ref: string;
  strength: string;
  improve: string;
  exercises: string[];
}

const r = (v: number | null | undefined) => (v == null || !isFinite(v) ? null : Math.round(v));
const grade = (v: number | null, good: (x: number) => boolean, fair: (x: number) => boolean): Status => (v == null ? 'na' : good(v) ? 'good' : fair(v) ? 'fair' : 'work');

function kneeLine(s: MovementSummary, task: 'landing' | 'squat'): Finding[] {
  const f = s.front ?? {};
  const L = r(f.maxFppaL), R = r(f.maxFppaR);
  const worst = L == null && R == null ? null : Math.max(L ?? -99, R ?? -99);
  const asym = L != null && R != null ? Math.abs(L - R) : null;
  const out: Finding[] = [
    {
      key: 'knee_line', label: 'Knee alignment (inward collapse)', value: worst == null ? 'not measured' : `L ${L ?? '–'}° · R ${R ?? '–'}°`,
      target: '≤ 10° good · 10–15° fair · > 15° needs work', basis: 'research',
      status: grade(worst, (x) => x <= 10, (x) => x <= 15),
      why: `In active adults, knee valgus angles of about 3–8° (men) and 7–13° (women) are typical when landing. A single 2D screen can't predict injury, so we use it to guide training, not to label risk.`,
      ref: 'herrington10',
      strength: 'Knees track well over the toes, with little inward collapse.',
      improve: 'The knee drifts inward under load. Building hip strength and single-leg control helps the knee stay over the second toe.',
      exercises: ['side_plank_abd', 'band_walk', 'sl_box_squat', task === 'landing' ? 'drop_stick' : 'goblet_squat'],
    },
    {
      key: 'knee_sym', label: 'Left–right symmetry', value: asym == null ? 'not measured' : `${asym}° difference`,
      target: '≤ 5° good · 5–10° fair · > 10° needs work', basis: 'research', status: grade(asym, (x) => x <= 5, (x) => x <= 10),
      why: 'Knee alignment should be similar on both sides in healthy, active people.', ref: 'herrington10',
      strength: 'Both knees behave similarly: good left–right symmetry.',
      improve: 'One knee collapses more than the other. Extra single-leg work on the weaker side should close the gap.',
      exercises: ['sl_box_squat', 'hop_hold'],
    },
  ];
  return out;
}

function pelvisTrunk(s: MovementSummary): Finding[] {
  const f = s.front ?? {};
  const p = r(f.maxPelvis == null ? null : Math.abs(f.maxPelvis)), t = r(f.maxTrunkSide == null ? null : Math.abs(f.maxTrunkSide));
  return [
    {
      key: 'pelvis', label: 'Pelvis level', value: p == null ? 'not measured' : `${p}° max tilt`, target: '≤ 5° good · 5–10° fair', basis: 'coaching',
      status: grade(p, (x) => x <= 5, (x) => x <= 10),
      why: 'Single-leg squat quality (trunk, pelvis, hip and knee control) reflects hip abductor function.', ref: 'crossley11',
      strength: 'The pelvis stays level: good hip control.',
      improve: 'The pelvis drops or hitches. Hip abductor strength (side planks, banded walks) supports a level pelvis.',
      exercises: ['side_plank_abd', 'band_walk'],
    },
    {
      key: 'trunk_side', label: 'Trunk side lean', value: t == null ? 'not measured' : `${t}° max`, target: '≤ 5° good · 5–10° fair', basis: 'coaching',
      status: grade(t, (x) => x <= 5, (x) => x <= 10),
      why: 'Trunk position is one of the five criteria used to rate single-leg squat performance.', ref: 'crossley11',
      strength: 'The trunk stays tall and stacked over the hips.',
      improve: 'The trunk leans sideways to find balance. Trunk and hip strength help you stay stacked.',
      exercises: ['side_plank', 'sl_box_squat'],
    },
  ];
}

function squatSide(s: MovementSummary, single = false): Finding[] {
  const d = s.side ?? {};
  const knee = r(d.peakKnee), trunk = r(d.trunkAtPeak), shin = r(d.shinAtPeak), ankle = r(d.ankleAtPeak);
  const diff = trunk != null && shin != null ? Math.abs(trunk - shin) : null;
  const depth: Finding = single
    ? {
        key: 'depth', label: 'Depth', value: knee == null ? 'not measured' : `${knee}° knee bend`, target: '≥ 60° good · 45–60° fair', basis: 'coaching',
        status: grade(knee, (x) => x >= 60, (x) => x >= 45), why: 'Single-leg squat depth with control shows usable single-leg strength.', ref: 'crossley11',
        strength: 'Good single-leg depth with control.', improve: 'Limited single-leg depth. Build up with box squats to a lower box each week.', exercises: ['sl_box_squat', 'goblet_squat'],
      }
    : {
        key: 'depth', label: 'Squat depth', value: knee == null ? 'not measured' : `${knee}° knee bend`, target: '≥ 110° good · 80–110° fair · < 80° needs work', basis: 'coaching',
        status: grade(knee, (x) => x >= 110, (x) => x >= 80),
        why: 'Deep squats don’t raise injury risk to the knee’s passive tissues when coached and progressed well, and partial squats need heavier loads to train the legs.', ref: 'hartmann13',
        strength: 'Reaches good depth: the full range trains the hips and knees together.',
        improve: 'Depth is limited. Ankle mobility and box squats to a set depth will build the range safely.',
        exercises: ['ankle_mob', 'box_squat', 'heel_goblet'],
      };
  const out: Finding[] = [depth];
  out.push({
    key: 'balance', label: 'Trunk and shin balance', value: diff == null ? 'not measured' : `trunk ${trunk}° · shin ${shin}°`, target: 'within 10° good · 10–20° fair', basis: 'coaching',
    status: grade(diff, (x) => x <= 10, (x) => x <= 20),
    why: 'Stopping the knees travelling forward shifts load to the hips and lower back, with about ten times the hip torque. A trunk roughly parallel to the shin shares the load.', ref: 'fry03',
    strength: 'Trunk and shins work together, keeping the load balanced over mid-foot.',
    improve: (trunk ?? 0) > (shin ?? 0)
      ? 'The trunk folds forward more than the shins travel, so the hips and lower back do more of the work. Let the knees travel forward and keep the chest proud.'
      : 'The knees travel well forward while the trunk stays very upright, so the knees take more of the load. Sit the hips back a little more.',
    exercises: (trunk ?? 0) > (shin ?? 0) ? ['heel_goblet', 'ankle_mob', 'tempo_squat'] : ['box_squat', 'dowel_hinge'],
  });
  out.push({
    key: 'ankle', label: 'Ankle range (shin travel)', value: shin == null ? 'not measured' : `${shin}° shin angle${ankle != null ? ` · ${ankle}° dorsiflexion` : ''}`, target: '≥ 30° good · 20–30° fair', basis: 'coaching',
    status: grade(shin, (x) => x >= 30, (x) => x >= 20),
    why: 'More ankle dorsiflexion range goes with more knee bend and smaller landing forces.', ref: 'fong11',
    strength: 'Good ankle range lets the knees travel and the trunk stay tall.',
    improve: 'Ankle range looks limited, which can push the trunk forward or lift the heels. Daily ankle mobility and calf stretching help.',
    exercises: ['ankle_mob', 'calf_stretch', 'heel_goblet'],
  });
  return out;
}

function landSide(s: MovementSummary): Finding[] {
  const d = s.side ?? {};
  const knee = r(d.peakKnee), hip = r(d.peakHip);
  return [
    {
      key: 'soft', label: 'Landing softness (knee bend)', value: knee == null ? 'not measured' : `${knee}° peak knee bend`, target: '≥ 80° good · 60–80° fair · < 60° stiff', basis: 'coaching',
      status: grade(knee, (x) => x >= 80, (x) => x >= 60),
      why: 'Stiff landings, with less knee bend and higher landing force, were linked to higher ACL injury risk in young athletes.', ref: 'leppanen17',
      strength: 'Soft landing: the knees bend well to absorb force.',
      improve: 'The landing is stiff. Practise quiet landings that bend the hips and knees together and stick for 2 seconds.',
      exercises: ['drop_stick', 'hop_hold', 'warmup'],
    },
    {
      key: 'hips', label: 'Hip involvement', value: hip == null ? 'not measured' : `${hip}° peak hip bend`, target: '≥ 60° good · 40–60° fair', basis: 'coaching',
      status: grade(hip, (x) => x >= 60, (x) => x >= 40),
      why: 'Sharing the landing between hips and knees spreads the load. Prevention programmes that train landing technique cut ACL injuries by about half.', ref: 'donnellfink15',
      strength: 'The hips help absorb the landing, sharing the load with the knees.',
      improve: 'The hips do little of the work. Sit the hips back as you land, like the start of a squat.',
      exercises: ['drop_stick', 'goblet_squat', 'rdl'],
    },
  ];
}

function runSide(s: MovementSummary): Finding[] {
  const d = s.side ?? {};
  const trunk = r(d.meanTrunk), drive = r(d.peakHip), strikes = d.strikes ?? [];
  const shinIC = strikes.length ? Math.round(strikes.reduce((a, b) => a + b.shin, 0) / strikes.length) : null;
  return [
    {
      key: 'posture', label: 'Running posture (trunk lean)', value: trunk == null ? 'not measured' : `${trunk}° average forward lean`, target: '0–15° good at speed · 15–25° fair', basis: 'coaching',
      status: grade(trunk, (x) => x >= -2 && x <= 15, (x) => x >= -5 && x <= 25),
      why: 'Faster sprinters orient their push more horizontally. Lean from the ankles to accelerate, then run tall at top speed.', ref: 'morin12',
      strength: 'Tall, stable running posture.',
      improve: (trunk ?? 0) > 15 ? 'A lot of forward lean for top-speed running, often from bending at the waist. Run tall and lean from the ankles only when accelerating.' : 'Leaning back slightly, which works against pushing forward. Run tall with a slight forward lean.',
      exercises: ['wall_drive', 'a_skip', 'side_plank'],
    },
    {
      key: 'drive', label: 'Knee drive (front-side mechanics)', value: drive == null ? 'not measured' : `${drive}° peak hip flexion`, target: '≥ 55° good · 40–55° fair', basis: 'coaching',
      status: grade(drive, (x) => x >= 55, (x) => x >= 40),
      why: 'In late swing the hamstrings are under the most strain as the shin whips forward, so a strong, controlled front-side action and hamstring strength go together.', ref: 'chumanov12',
      strength: 'Good knee drive and front-side mechanics.',
      improve: 'Limited knee drive. A-skips and wicket runs build front-side mechanics; Nordics protect the hamstrings as speed rises.',
      exercises: ['a_skip', 'wicket', 'nordic'],
    },
    {
      key: 'strike', label: 'Foot strike (overstriding)', value: shinIC == null ? 'mark foot strikes to assess' : `${shinIC}° shin angle at contact`, target: '≥ −5° good (shin near vertical) · −5 to −12° fair', basis: 'coaching',
      status: grade(shinIC, (x) => x >= -5, (x) => x >= -12),
      why: 'How far the foot lands in front of the body helps predict braking impulse in running.', ref: 'wille14',
      strength: 'The foot lands close to under the body: little braking.',
      improve: 'The foot reaches out in front of the knee at contact, which brakes each step. Cue "strike down and back"; wicket runs help.',
      exercises: ['wicket', 'a_skip'],
    },
  ];
}

function hingeSide(s: MovementSummary): Finding[] {
  const d = s.side ?? {};
  const hip = r(d.peakHip), knee = r(d.peakKnee), shin = r(d.shinAtPeak);
  return [
    {
      key: 'hinge', label: 'Hip hinge range', value: hip == null ? 'not measured' : `${hip}° peak hip bend`, target: '≥ 70° good · 50–70° fair', basis: 'coaching',
      status: grade(hip, (x) => x >= 70, (x) => x >= 50), why: 'A good hinge loads the hamstrings and glutes; strong hamstrings are protective in football.', ref: 'vandyk19',
      strength: 'Good hinge range from the hips.', improve: 'The hinge is short. Practise pushing the hips back with a dowel before adding load.', exercises: ['dowel_hinge', 'rdl', 'nordic'],
    },
    {
      key: 'knees', label: 'Soft knees (not a squat)', value: knee == null ? 'not measured' : `${knee}° knee bend`, target: '10–35° good · 35–50° fair', basis: 'coaching',
      status: grade(knee, (x) => x >= 10 && x <= 35, (x) => x <= 50), why: 'In a hinge the movement comes from the hips; too much knee bend turns it into a squat and shifts the load.', ref: 'fry03',
      strength: 'Knees stay softly bent: the hips do the work.', improve: 'Too much knee bend: keep the shins near vertical and push the hips back.', exercises: ['dowel_hinge', 'rdl'],
    },
    {
      key: 'shin', label: 'Shin position', value: shin == null ? 'not measured' : `${shin}° from vertical`, target: 'within 10° of vertical', basis: 'coaching',
      status: grade(shin == null ? null : Math.abs(shin), (x) => x <= 10, (x) => x <= 18), why: 'Keeping the shins near vertical keeps the bar close to the legs over mid-foot.', ref: 'fry03',
      strength: 'Shins stay near vertical and the bar stays close.', improve: 'The shins tilt forward: think "hips back" rather than "down".', exercises: ['dowel_hinge'],
    },
  ];
}

export interface Rubric {
  movement: MovementKey;
  name: string;
  score: number | null;
  band: 'Excellent' | 'Good' | 'Fair' | 'Needs work' | 'Not rated';
  findings: Finding[];
  pros: string[];
  cons: string[];
  research: { text: string; ref: string }[];
  program: { weeks: string; focus: string; items: { id: string; name: string; dose: string; cue: string; ref?: string }[] }[];
  refs: { key: string; text: string }[];
  limits: string[];
}

const RESEARCH: Record<MovementKey, { text: string; ref: string }[]> = {
  squat: [
    { text: 'Deep squats didn’t raise injury risk to passive knee tissues with good technique and gradual loading.', ref: 'hartmann13' },
    { text: 'Blocking the knees behind the toes cut knee torque by about 22% but raised hip torque about tenfold.', ref: 'fry03' },
  ],
  slsq: [
    { text: 'Rated single-leg squat quality (trunk, pelvis, hip, knee) reflects hip abductor strength and timing.', ref: 'crossley11' },
    { text: 'Knee valgus angles of 3–8° (men) and 7–13° (women) are typical in active adults.', ref: 'herrington10' },
  ],
  land: [
    { text: 'Stiff landings (less knee bend, more force) were linked to higher ACL injury risk.', ref: 'leppanen17' },
    { text: 'In pro male football, 88% of ACL injuries had no direct contact to the knee.', ref: 'dellavilla20' },
    { text: 'Injury-prevention programmes cut ACL injuries by about half.', ref: 'donnellfink15' },
  ],
  run: [
    { text: 'Pointing force horizontally predicted 100 m speed better than total force.', ref: 'morin12' },
    { text: 'Hamstrings are most at risk in late swing; Nordics halve hamstring injuries.', ref: 'vandyk19' },
  ],
  hinge: [{ text: 'Nordic-based hamstring strengthening halves hamstring injuries.', ref: 'vandyk19' }],
  custom: [],
};

function pickFindings(s: MovementSummary): Finding[] {
  const side = s.view === 'side';
  switch (s.movement) {
    case 'squat': return side ? squatSide(s) : [...kneeLine(s, 'squat'), ...pelvisTrunk(s)];
    case 'slsq': return side ? squatSide(s, true) : [...kneeLine(s, 'squat'), ...pelvisTrunk(s)];
    case 'land': return side ? landSide(s) : [...kneeLine(s, 'landing'), ...pelvisTrunk(s).slice(1)];
    case 'run': return side ? runSide(s) : pelvisTrunk(s);
    case 'hinge': return side ? hingeSide(s) : pelvisTrunk(s);
    default: return [];
  }
}

const POINTS: Record<Status, number> = { good: 2, fair: 1, work: 0, na: 0 };

export function evaluate(s: MovementSummary): Rubric {
  const findings = pickFindings(s);
  const rated = findings.filter((f) => f.status !== 'na');
  let score: number | null = rated.length ? Math.round((rated.reduce((a, f) => a + POINTS[f.status], 0) / (rated.length * 2)) * 100) : null;
  // Poor tracking: we still score, but never above "Good", and say so.
  if (score != null && s.quality < 0.6) score = Math.min(score, 74);
  const band: Rubric['band'] = score == null ? 'Not rated' : score >= 85 ? 'Excellent' : score >= 70 ? 'Good' : score >= 50 ? 'Fair' : 'Needs work';
  const pros = findings.filter((f) => f.status === 'good').map((f) => f.strength);
  const cons = findings.filter((f) => f.status === 'fair' || f.status === 'work').sort((a, b) => POINTS[a.status] - POINTS[b.status]).map((f) => f.improve);

  // Program: exercises from the weakest criteria first, then the warm-up and an always-on protective exercise.
  const want: string[] = [];
  for (const f of findings.filter((x) => x.status === 'work')) want.push(...f.exercises);
  for (const f of findings.filter((x) => x.status === 'fair')) want.push(...f.exercises);
  const base = s.movement === 'run' ? ['nordic', 'copenhagen'] : s.movement === 'land' || s.movement === 'slsq' ? ['warmup', 'copenhagen'] : ['goblet_squat', 'nordic'];
  const ids = Array.from(new Set([...want, ...base])).filter((id) => EXERCISES[id]);
  const mobility = ids.filter((id) => ['ankle_mob', 'calf_stretch', 'dowel_hinge'].includes(id));
  const strength = ids.filter((id) => !mobility.includes(id));
  const item = (id: string) => ({ id, ...EXERCISES[id] });
  const program = [
    { weeks: 'Weeks 1–2', focus: 'Mobility and pattern: own the position at low load', items: [...mobility, ...strength.slice(0, 3)].map(item) },
    { weeks: 'Weeks 3–4', focus: 'Strength and control: add load or speed when the pattern is clean', items: strength.slice(0, 5).map(item) },
  ].filter((w) => w.items.length);

  const keys = new Set<string>([...findings.map((f) => f.ref), ...RESEARCH[s.movement].map((x) => x.ref), ...ids.map((id) => EXERCISES[id].ref).filter(Boolean) as string[], 'wade23']);
  const limits = [
    'Angles are 2D estimates from one phone camera using AI pose estimation. Near-side knee and hip angles filmed side-on are the most reliable; far-side, ankle and front-on angles are less precise.',
    s.view === 'front' ? 'Front-on knee alignment is a screening aid. A single 2D screen cannot predict who will be injured, so use it to guide training.' : 'Rotation and front-on movement are not measured from a side-on view.',
    ...(s.quality < 0.6 ? ['Tracking quality was low for this clip, so the score is capped. Re-film side-on with the whole body in frame for a full rating.'] : []),
    'This is a movement screen, not a medical diagnosis. See a physiotherapist or doctor for pain or injury.',
  ];
  return {
    movement: s.movement, name: MOVEMENT_NAMES[s.movement], score, band, findings, pros, cons, research: RESEARCH[s.movement], program,
    refs: [...keys].filter((k) => REFS[k]).map((k) => ({ key: k, text: REFS[k] })), limits,
  };
}
