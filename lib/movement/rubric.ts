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

export const MOVEMENTS = ['squat', 'run', 'land', 'slsq', 'hinge', 'jump', 'djump', 'sprint', 'posture', 'custom'] as const;
export type MovementKey = (typeof MOVEMENTS)[number];
export const MOVEMENT_NAMES: Record<MovementKey, string> = {
  squat: 'Squat / lunge',
  run: 'Running / sprinting',
  land: 'Landing / drop jump',
  slsq: 'Single-leg squat',
  hinge: 'Hip hinge (RDL)',
  jump: 'Vertical jump',
  djump: 'Drop jump (reactive strength)',
  sprint: 'Sprint: acceleration and speed',
  posture: 'Standing posture and height',
  custom: 'Movement',
};

const num = z.number().finite().min(-360).max(360).nullable();
/**
 * Standing posture angles from one photo (degrees). Front/back photos:
 * headTilt + = head tilted to the athlete's left; shoulders/pelvis + = left side higher;
 * trunkSide + = shoulders shifted to the left; kneeL/kneeR + = knee inward of the hip–ankle line.
 * Side photos: headFwd + = ear ahead of the shoulder; trunk + = shoulders ahead of the hips;
 * hipFwd + = hips ahead of the ankles; knee + = bent, − = pushed back (hyperextended).
 */
const PostureView = z.object({ headTilt: num, shoulders: num, pelvis: num, trunkSide: num, kneeL: num, kneeR: num, headFwd: num, trunk: num, hipFwd: num, knee: num }).partial();
export const POSTURE_VIEWS = ['front', 'back', 'left', 'right'] as const;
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
  /** Real-time scale: 1 for normal video, 4 or 8 for 120/240 fps slow-motion that plays back slowed. */
  scale: z.number().min(1).max(16).default(1),
  jump: z
    .object({
      kind: z.enum(['cmj', 'sj', 'dj']).default('cmj'),
      /** Flight and (drop jump) ground-contact times in real seconds, measured from marked frames. */
      jumps: z.array(z.object({ flight_s: z.number().min(0.05).max(1.5), contact_s: z.number().min(0.05).max(2).nullable().optional() })).min(1).max(20),
      landingKnee: num.optional(),
    })
    .optional(),
  sprint: z
    .object({
      /** Cone distances in metres, starting at 0, and the real time (s) each was crossed, from the start. */
      cones: z.array(z.number().min(0).max(200)).min(2).max(12),
      times: z.array(z.number().min(0).max(60)).min(2).max(12),
      /** Real time the athlete came to a stop after the last cone (deceleration), if marked. */
      stop_s: z.number().min(0).max(60).nullable().optional(),
      body_mass_kg: z.number().min(20).max(200).nullable().optional(),
    })
    .optional(),
  posture: z
    .object({
      views: z.object({ front: PostureView.optional(), back: PostureView.optional(), left: PostureView.optional(), right: PostureView.optional() }).default({}),
      /** Measured by the coach (stadiometer or tape), not taken from the photos. Age is sent, never the date of birth. */
      height: z
        .object({
          standing_cm: z.number().min(60).max(250),
          sitting_cm: z.number().min(30).max(150).nullable().optional(),
          mass_kg: z.number().min(15).max(250).nullable().optional(),
          age_y: z.number().min(4).max(100).nullable().optional(),
          sex: z.enum(['M', 'F']).nullable().optional(),
        })
        .refine((h) => h.sitting_cm == null || (h.sitting_cm / h.standing_cm >= 0.45 && h.sitting_cm / h.standing_cm <= 0.6), { message: 'Sitting height should be from the top of the head to the seat: usually about half of standing height. If you measured from the floor, take off the bench height.' })
        .optional(),
    })
    .optional(),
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
  balsalobre15: 'Balsalobre-Fernández C, Glaister M, Lockey RA. The validity and reliability of an iPhone app for measuring vertical jump performance. J Sports Sci 2015;33(15):1574–1579.',
  romero17: 'Romero-Franco N, Jiménez-Reyes P, Castaño-Zambudio A, et al. Sprint performance and mechanical outputs computed with an iPhone app: comparison with existing reference methods. Eur J Sport Sci 2017;17(4):386–392.',
  samozino16: 'Samozino P, Rabita G, Dorel S, et al. A simple method for measuring power, force, velocity properties, and mechanical effectiveness in sprint running. Scand J Med Sci Sports 2016;26(6):648–658.',
  harper18: 'Harper DJ, Kiely J. Damaging nature of decelerations: do we adequately prepare players? BMJ Open Sport Exerc Med 2018;4(1):e000379.',
  malone17: 'Malone S, Roe M, Doran DA, Gabbett TJ, Collins K. High chronic training loads and exposure to bouts of maximal velocity running reduce injury risk in elite Gaelic football. J Sci Med Sport 2017;20(3):250–254.',
  ramirez20: 'Ramirez-Campillo R, Castillo D, Raya-González J, Moran J, Sáez de Villarreal E, Lloyd RS. Effects of plyometric jump training on jump and sprint performance in young male soccer players: a systematic review and meta-analysis. Sports Med 2020;50(12):2125–2143.',
  kendall05: 'Kendall FP, McCreary EK, Provance PG, Rodgers MM, Romani WA. Muscles: Testing and Function with Posture and Pain. 5th ed. Baltimore: Lippincott Williams & Wilkins; 2005.',
  swain20: 'Swain CTV, Pan F, Owen PJ, Schmidt H, Belavy DL. No consensus on causality of spine postures or physical exposure and low back pain: a systematic review of systematic reviews. J Biomech 2020;102:109312.',
  mahmoud19: 'Mahmoud NF, Hassan KA, Abdelmajeed SF, Moustafa IM, Silva AG. The relationship between forward head posture and neck pain: a systematic review and meta-analysis. Curr Rev Musculoskelet Med 2019;12(4):562–577.',
  sheikh18: 'Sheikhhoseini R, Shahrbanian S, Sayyadi P, O’Sullivan K. Effectiveness of therapeutic exercise on forward head posture: a systematic review and meta-analysis. J Manipulative Physiol Ther 2018;41(6):530–539.',
  boland16: 'Boland DM, Neufeld EV, Ruddell J, Dolezal BA, Cooper CB. Inter- and intra-rater agreement of static posture analysis using a mobile application. J Phys Ther Sci 2016;28(12):3398–3402.',
  mirwald02: 'Mirwald RL, Baxter-Jones ADG, Bailey DA, Beunen GP. An assessment of maturity from anthropometric measurements. Med Sci Sports Exerc 2002;34(4):689–694.',
  moore15: 'Moore SA, McKay HA, Macdonald H, et al. Enhancing a somatic maturity prediction model. Med Sci Sports Exerc 2015;47(8):1755–1764.',
  koziel18: 'Kozieł SM, Malina RM. Modified maturity offset prediction equations: validation in independent longitudinal samples of boys and girls. Sports Med 2018;48(1):221–236.',
  sluis14: 'van der Sluis A, Elferink-Gemser MT, Coelho-e-Silva MJ, Nijboer JA, Brink MS, Visscher C. Sport injuries aligned to peak height velocity in talented pubertal soccer players. Int J Sports Med 2014;35(4):351–355.',
  lloyd12: 'Lloyd RS, Oliver JL. The Youth Physical Development Model: a new approach to long-term athletic development. Strength Cond J 2012;34(3):61–72.',
  cumming17: 'Cumming SP, Lloyd RS, Oliver JL, Eisenmann JC, Malina RM. Bio-banding in sport: applications to competition, talent identification, and strength and conditioning of youth athletes. Strength Cond J 2017;39(2):34–47.',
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
  pogo: { name: 'Pogo jumps', dose: '2 × 10–15, 2× a week', cue: 'Stiff ankles, quick quiet contacts.', ref: 'ramirez20' },
  cmj_ex: { name: 'Countermovement jump', dose: '3 × 5, full recovery', cue: 'Fast dip, drive hips, knees and ankles together, swing the arms.', ref: 'ramirez20' },
  hurdle_hops: { name: 'Hurdle hops', dose: '3 × 5', cue: 'Short contacts; land soft, knees over toes.', ref: 'ramirez20' },
  box_jump: { name: 'Box jump (step down)', dose: '3 × 5', cue: 'Explode up, land softly on the box, step down.', ref: 'ramirez20' },
  split_squat: { name: 'Rear-foot elevated split squat', dose: '3 × 6 each leg, 2× a week', cue: 'Front knee can travel; hips square.', ref: 'seitz14' },
  flying: { name: 'Flying 20 m sprints', dose: '3–5 reps, full recovery, weekly', cue: 'Build over 20 m, then hold top speed relaxed.', ref: 'malone17' },
  decel: { name: 'Acceleration–deceleration drill', dose: '4–6 × (10 m sprint, stop in 3–5 steps)', cue: 'Lower the hips, short steps, stop under control.', ref: 'harper18' },
  side_plank: { name: 'Side plank', dose: '3 × 20–30 s each side', cue: 'Straight line head to heels; brace.' },
  chin_tuck: { name: 'Chin tucks (deep neck flexors)', dose: '2 × 10 with 5 s holds, daily', cue: 'Back of the head on the wall or floor; nod and draw the chin straight back without lifting the head.', ref: 'sheikh18' },
  thoracic_ext: { name: 'Upper-back extension over a foam roller', dose: '2 × 8, daily', cue: 'Roller under the upper back, hands behind the head; extend over it without arching the low back.' },
  band_pull: { name: 'Band pull-apart', dose: '3 × 12, 3× a week', cue: 'Arms straight, squeeze the shoulder blades back and down, ribs stay down.' },
  glute_bridge: { name: 'Glute bridge', dose: '3 × 10, 3× a week', cue: 'Ribs down, push through the heels, squeeze the glutes at the top without arching.' },
  hip_flexor: { name: 'Half-kneeling hip flexor stretch', dose: '2 × 30 s each side, daily', cue: 'Tuck the pelvis under, squeeze the back glute, shift forward gently.' },
  sl_balance: { name: 'Single-leg balance (soft knee)', dose: '3 × 30 s each leg, 3× a week', cue: 'Knee soft, not locked; pelvis level; stand tall.' },
  dead_bug: { name: 'Dead bug', dose: '3 × 8 each side, 3× a week', cue: 'Low back gently flat; move the opposite arm and leg slowly.' },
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

export interface Result {
  label: string;
  value: string;
  note?: string;
}

export interface Rubric {
  movement: MovementKey;
  name: string;
  /** Measured performance (jump height, sprint speed...). Tracked over time rather than rated. */
  results: Result[];
  /** The one number used to track progress on the client's profile. */
  headline_metric: { label: string; value: number; unit: string } | null;
  score: number | null;
  band: 'Excellent' | 'Good' | 'Fair' | 'Needs work' | 'Not rated';
  findings: Finding[];
  pros: string[];
  cons: string[];
  research: { text: string; ref: string }[];
  program: { weeks: string; focus: string; items: { id: string; name: string; dose: string; cue: string; ref?: string }[] }[];
  refs: { key: string; text: string }[];
  limits: string[];
  /** Standing posture: every photo's own measurements (front, back, left side, right side). */
  views?: { view: string; name: string; measures: Result[] }[];
}

const G = 9.81;
const f2 = (v: number, d = 2) => v.toFixed(d);

/** Jump height from flight time: h = g·t²/8 (the method used and validated in the My Jump app). */
export const jumpHeightCm = (flight: number) => (G * flight * flight) / 8 * 100;

function jumpEval(s: MovementSummary): { results: Result[]; findings: Finding[]; headline: Rubric['headline_metric'] } {
  const j = s.jump!;
  const hs = j.jumps.map((x) => jumpHeightCm(x.flight_s));
  const best = Math.max(...hs), mean = hs.reduce((a, b) => a + b, 0) / hs.length;
  const sd = hs.length > 1 ? Math.sqrt(hs.reduce((a, b) => a + (b - mean) ** 2, 0) / (hs.length - 1)) : 0;
  const bi = hs.indexOf(best);
  const results: Result[] = [
    { label: 'Best jump height', value: `${f2(best, 1)} cm`, note: `flight time ${f2(j.jumps[bi].flight_s, 3)} s` },
    ...(hs.length > 1 ? [{ label: `Average of ${hs.length} jumps`, value: `${f2(mean, 1)} cm`, note: `consistency (CV) ${f2((sd / mean) * 100, 1)}%` }] : []),
  ];
  let headline: Rubric['headline_metric'] = { label: 'Best jump height', value: Math.round(best * 10) / 10, unit: 'cm' };
  if (j.kind === 'dj') {
    const rsis = j.jumps.map((x, i) => (x.contact_s ? hs[i] / 100 / x.contact_s : null));
    const valid = rsis.filter((x): x is number => x != null);
    if (valid.length) {
      const bR = Math.max(...valid), k = rsis.indexOf(bR);
      results.push({ label: 'Best reactive strength index (RSI)', value: f2(bR, 2), note: `${f2(hs[k], 1)} cm ÷ ${f2(j.jumps[k].contact_s!, 3)} s contact` });
      headline = { label: 'Best RSI', value: Math.round(bR * 100) / 100, unit: '' };
    }
  }
  results.push({ label: 'Timing precision', value: s.scale > 1 ? `slow-motion ×${s.scale} (${30 * s.scale} fps)` : 'normal video (30 fps)', note: s.scale > 1 ? 'Good: slow-motion keeps the flight-time error small.' : 'Film in slow-motion (120–240 fps) for accurate jump heights: at 30 fps each frame is 33 ms.' });
  const findings: Finding[] = [];
  if (s.view === 'side' && j.landingKnee != null) findings.push(...landSide({ ...s, side: { peakKnee: j.landingKnee, peakHip: s.side?.peakHip ?? null } }).slice(0, 1));
  if (s.view === 'front') findings.push(...kneeLine(s, 'landing'));
  return { results, findings, headline };
}

/** Mono-exponential sprint model v(t) = vmax(1 − e^(−t/τ)) fitted to split times (Samozino et al. 2016). */
export function fitSprint(cones: number[], times: number[]): { vmax: number; tau: number; rmse: number } | null {
  const pts = cones.map((d, i) => [d, times[i]] as const).filter(([d, t]) => d > 0 && t > 0);
  if (pts.length < 2) return null;
  const x = (t: number, tau: number) => t + tau * Math.exp(-t / tau) - tau; // position / vmax
  let best: { vmax: number; tau: number; rmse: number } | null = null;
  for (let tau = 0.3; tau <= 3; tau += 0.005) {
    let num = 0, den = 0;
    for (const [d, t] of pts) { const g = x(t, tau); num += d * g; den += g * g; }
    const vmax = num / den;
    const rmse = Math.sqrt(pts.reduce((a, [d, t]) => a + (d - vmax * x(t, tau)) ** 2, 0) / pts.length);
    if (vmax > 2 && vmax < 13 && (!best || rmse < best.rmse)) best = { vmax, tau, rmse };
  }
  return best;
}

function sprintEval(s: MovementSummary): { results: Result[]; findings: Finding[]; headline: Rubric['headline_metric']; hasDecel: boolean } {
  const sp = s.sprint!;
  const pairs = sp.cones.map((d, i) => [d, sp.times[i]] as const).filter(([, t]) => t != null).sort((a, b) => a[0] - b[0]);
  const results: Result[] = [];
  for (let i = 1; i < pairs.length; i++) {
    const [d0, t0] = pairs[i - 1], [d1, t1] = pairs[i];
    const v = (d1 - d0) / Math.max(0.01, t1 - t0);
    results.push({ label: `${d0}–${d1} m`, value: `${f2(t1 - t0)} s`, note: `${f2(v, 2)} m/s · ${f2(v * 3.6, 1)} km/h · ${f2(t1)} s total to ${d1} m` });
  }
  const segV = pairs.slice(1).map(([d1, t1], i) => (d1 - pairs[i][0]) / Math.max(0.01, t1 - pairs[i][1]));
  const bestSeg = Math.max(...segV);
  results.push({ label: 'Fastest section', value: `${f2(bestSeg * 3.6, 1)} km/h`, note: `${f2(bestSeg, 2)} m/s` });
  let headline: Rubric['headline_metric'] = { label: 'Fastest section', value: Math.round(bestSeg * 3.6 * 10) / 10, unit: 'km/h' };
  const startsAtZero = pairs[0][0] === 0 && pairs[0][1] === 0;
  const fit = startsAtZero && pairs.length >= 4 ? fitSprint(pairs.map((p) => p[0]), pairs.map((p) => p[1])) : null;
  if (fit && fit.rmse < 0.5) {
    const amax = fit.vmax / fit.tau;
    results.push({ label: 'Modelled top speed', value: `${f2(fit.vmax * 3.6, 1)} km/h`, note: `${f2(fit.vmax, 2)} m/s (sprint model fitted to your splits)` });
    results.push({ label: 'Maximum acceleration', value: `${f2(amax, 1)} m/s²`, note: `reaches 90% of top speed in about ${f2(fit.tau * Math.log(10), 1)} s` });
    if (sp.body_mass_kg) results.push({ label: 'Peak horizontal force (estimate)', value: `${Math.round(amax * sp.body_mass_kg)} N`, note: `${f2(amax, 1)} N/kg × ${sp.body_mass_kg} kg; ignores air resistance` });
    headline = { label: 'Modelled top speed', value: Math.round(fit.vmax * 3.6 * 10) / 10, unit: 'km/h' };
  } else {
    results.push({ label: 'Speed model', value: 'not fitted', note: 'Needs a standing start at 0 m and at least 3 more cones (e.g. 5, 10, 20, 30 m).' });
  }
  let hasDecel = false;
  const [dl, tl] = pairs[pairs.length - 1];
  if (sp.stop_s != null && sp.stop_s > tl) {
    const vIn = fit ? fit.vmax * (1 - Math.exp(-tl / fit.tau)) : segV[segV.length - 1];
    const tStop = sp.stop_s - tl;
    results.push({ label: 'Deceleration', value: `${f2(vIn / tStop, 1)} m/s²`, note: `from ${f2(vIn * 3.6, 1)} km/h at ${dl} m to a stop in ${f2(tStop, 2)} s (average)` });
    hasDecel = true;
  }
  results.push({ label: 'Timing precision', value: s.scale > 1 ? `slow-motion ×${s.scale} (${30 * s.scale} fps)` : 'normal video (30 fps)', note: 'Mark the frame the hips cross each cone. Film side-on from far enough back to see the cones, phone still.' });
  return { results, findings: [], headline, hasDecel };
}

// ------------------------------------------------------------------ standing posture and height
type PView = NonNullable<NonNullable<MovementSummary['posture']>['views']['front']>;
const deg = (v: number) => `${Math.round(Math.abs(v))}°`;
const mean = (xs: (number | null | undefined)[]) => { const v = xs.filter((x): x is number => x != null && isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

/** Same measure from more than one photo (front and back, or left and right side): averaged, and each shown. */
/**
 * Opposite photos (front and back, left and right side) are averaged: a phone that isn't held level tilts
 * the picture the same way in both, which reads as opposite errors that cancel out in the average.
 */
function both(views: [string, PView | undefined][], key: keyof PView) {
  const got = views.filter(([, v]) => v && v[key] != null && isFinite(v[key] as number)) as [string, PView][];
  const vals = got.map(([, v]) => v[key] as number);
  const spread = vals.length > 1 ? Math.max(...vals) - Math.min(...vals) : 0;
  const detail = vals.length > 1 ? `average of the ${got.map(([n]) => n).join(' and ')} photos${spread > 8 ? `; they differ by ${Math.round(spread)}°, so check the phone was level` : ''}` : '';
  return { v: mean(vals), detail };
}
const level = (v: number, hi: string, lo: string) => (Math.abs(v) < 1 ? 'level' : `${v > 0 ? hi : lo} by ${deg(v)}`);

function postureFindings(p: NonNullable<MovementSummary['posture']>): Finding[] {
  const V = p.views, cor: [string, PView | undefined][] = [['front', V.front], ['back', V.back]], sag: [string, PView | undefined][] = [['left side', V.left], ['right side', V.right]];
  const out: Finding[] = [];
  const add = (m: { v: number | null; detail: string }, f: Omit<Finding, 'value' | 'status'> & { fmt: (v: number) => string; good: (x: number) => boolean; fair: (x: number) => boolean }) => {
    if (m.v == null) return;
    const { fmt, good, fair, ...rest } = f;
    out.push({ ...rest, value: `${fmt(m.v)}${m.detail ? ` (${m.detail})` : ''}`, status: grade(m.v, good, fair) });
  };
  const SYM = 'Small left–right differences are normal and within measurement error; larger ones are worth checking and training.';
  add(both(cor, 'headTilt'), { key: 'head_tilt', label: 'Head level', target: 'within 3° good · 3–6° fair', basis: 'coaching', fmt: (v) => level(v, 'tilted left', 'tilted right'), good: (x) => Math.abs(x) <= 3, fair: (x) => Math.abs(x) <= 6, why: 'In ideal standing alignment the head sits level and centred over the body. ' + SYM, ref: 'kendall05', strength: 'Head sits level and centred.', improve: 'The head tilts to one side: check it in a mirror and build neck and upper-back endurance.', exercises: ['chin_tuck', 'band_pull'] });
  add(both(cor, 'shoulders'), { key: 'shoulders', label: 'Shoulders level', target: 'within 2.5° good · 2.5–5° fair', basis: 'coaching', fmt: (v) => level(v, 'left higher', 'right higher'), good: (x) => Math.abs(x) <= 2.5, fair: (x) => Math.abs(x) <= 5, why: 'Level shoulders are part of ideal standing alignment. A dominant arm often sits slightly lower, so small differences are common. ' + SYM, ref: 'kendall05', strength: 'Shoulders sit level.', improve: 'One shoulder sits higher: train both sides evenly and add upper-back and side-plank work.', exercises: ['band_pull', 'side_plank'] });
  add(both(cor, 'pelvis'), { key: 'pelvis_level', label: 'Hips level', target: 'within 2.5° good · 2.5–5° fair', basis: 'coaching', fmt: (v) => level(v, 'left higher', 'right higher'), good: (x) => Math.abs(x) <= 2.5, fair: (x) => Math.abs(x) <= 5, why: 'A level pelvis in standing is part of ideal alignment. A difference can come from how weight is shared between the legs, hip strength or leg length, so it is worth a hands-on check if it is large. ' + SYM, ref: 'kendall05', strength: 'Hips sit level.', improve: 'One hip sits higher: stand evenly on both feet and build hip strength (side plank, single-leg balance). Ask us to check leg length if it persists.', exercises: ['side_plank_abd', 'sl_balance'] });
  add(both(cor, 'trunkSide'), { key: 'trunk_side', label: 'Trunk centred', target: 'within 2° good · 2–4° fair', basis: 'coaching', fmt: (v) => (Math.abs(v) < 1 ? 'centred' : `shifted ${v > 0 ? 'left' : 'right'} ${deg(v)}`), good: (x) => Math.abs(x) <= 2, fair: (x) => Math.abs(x) <= 4, why: 'Ideally the shoulders stack over the middle of the pelvis. ' + SYM, ref: 'kendall05', strength: 'Trunk stacks centrally over the hips.', improve: 'The trunk shifts to one side: build trunk strength on both sides (side plank) and check for a favoured leg.', exercises: ['side_plank'] });
  const kl = both(cor, 'kneeL'), kr = both(cor, 'kneeR');
  if (kl.v != null || kr.v != null) {
    const worst = [kl.v, kr.v].filter((x): x is number => x != null).sort((a, b) => Math.abs(b) - Math.abs(a))[0];
    const fmt = (v: number | null) => (v == null ? '–' : Math.abs(v) < 1 ? 'straight' : `${deg(v)} ${v > 0 ? 'in' : 'out'}`);
    out.push({ key: 'knee_align', label: 'Knee alignment (standing)', value: `left ${fmt(kl.v)} · right ${fmt(kr.v)}`, target: 'within 5° good · 5–10° fair', basis: 'coaching', status: grade(worst, (x) => Math.abs(x) <= 5, (x) => Math.abs(x) <= 10),
      why: 'In standing, the knee normally sits close to the line from hip to ankle. Some knock-knee is normal in young children and usually straightens with growth; a large or one-sided difference is worth a hands-on check.', ref: 'kendall05',
      strength: 'Knees line up well between the hips and ankles.', improve: worst > 0 ? 'The knees sit inward (knock-knee): build hip strength and practise knee-over-toe control.' : 'The knees bow outward: build single-leg control; ask us to check it hands-on if it is marked.', exercises: worst > 0 ? ['band_walk', 'sl_box_squat'] : ['sl_balance'] });
  }
  add(both(sag, 'headFwd'), { key: 'head_fwd', label: 'Head over shoulders', target: 'within 15° good · 15–25° fair', basis: 'coaching', fmt: (v) => (v >= 0 ? `ear ${deg(v)} ahead of the shoulder` : `ear ${deg(v)} behind the shoulder`), good: (x) => Math.abs(x) <= 15, fair: (x) => Math.abs(x) <= 25, why: 'In ideal alignment the ear sits over the shoulder. Adults with neck pain carry the head slightly further forward on average, but this hasn’t been shown in teenagers and doesn’t prove posture causes pain.', ref: 'mahmoud19', strength: 'Head stacks well over the shoulders.', improve: 'The head sits forward of the shoulders: chin tucks and upper-back extension help bring it back.', exercises: ['chin_tuck', 'thoracic_ext', 'band_pull'] });
  add(both(sag, 'trunk'), { key: 'trunk_sag', label: 'Shoulders over hips', target: 'within 5° good · 5–10° fair', basis: 'coaching', fmt: (v) => (Math.abs(v) < 1 ? 'stacked' : `shoulders ${deg(v)} ${v > 0 ? 'ahead of' : 'behind'} the hips`), good: (x) => Math.abs(x) <= 5, fair: (x) => Math.abs(x) <= 10, why: 'In ideal alignment the shoulders stack over the hips. Leaning back (sway) or forward shifts load onto the low back or hips.', ref: 'kendall05', strength: 'Shoulders stack over the hips.', improve: 'The upper body leans away from the hips: practise standing tall with ribs down, and build trunk strength.', exercises: ['dead_bug', 'thoracic_ext'] });
  add(both(sag, 'hipFwd'), { key: 'hip_fwd', label: 'Hips over ankles', target: 'within 6° good · 6–11° fair', basis: 'coaching', fmt: (v) => (Math.abs(v) < 1 ? 'stacked' : `hips ${deg(v)} ${v > 0 ? 'ahead of' : 'behind'} the ankles`), good: (x) => Math.abs(x) <= 6, fair: (x) => Math.abs(x) <= 11, why: 'In ideal alignment the hip sits just in front of the ankle. Hips pushed well forward (sway-back) usually go with tight hip flexors and under-used glutes.', ref: 'kendall05', strength: 'Hips stack over the ankles.', improve: 'The hips push forward of the ankles: stretch the hip flexors and strengthen the glutes.', exercises: ['glute_bridge', 'hip_flexor'] });
  const kn = both(sag, 'knee');
  add(kn, { key: 'knee_sag', label: 'Knees (side view)', target: '5° bent to 5° back good · up to 10° fair', basis: 'coaching', fmt: (v) => (Math.abs(v) < 1 ? 'straight' : v > 0 ? `${deg(v)} bent` : `${deg(v)} pushed back`), good: (x) => Math.abs(x) <= 5, fair: (x) => Math.abs(x) <= 10, why: 'In ideal alignment the knees are straight but not locked back. Standing locked back on the knees (hyperextension) or with bent knees changes how load passes through the leg.', ref: 'kendall05', strength: 'Knees are straight without locking back.', improve: (kn.v ?? 0) < 0 ? 'The knees lock back: practise standing with soft knees and build hamstring and glute strength.' : 'The knees stay bent in standing: stretch the hip flexors and calves.', exercises: (kn.v ?? 0) < 0 ? ['sl_balance', 'glute_bridge'] : ['hip_flexor', 'calf_stretch'] });
  return out;
}

/** Maturity offset (years from peak height velocity), Moore et al. 2015: boys from age × sitting height, girls from age × height. */
export function maturityOffset(sex: 'M' | 'F', age: number, standing: number, sitting?: number | null): number | null {
  if (sex === 'M') return sitting ? -8.128741 + 0.0070346 * (age * sitting) : null;
  return -7.709133 + 0.0042232 * (age * standing);
}
export const maturityStatus = (offset: number) => (offset < -1 ? 'Before the growth spurt (pre-PHV)' : offset <= 1 ? 'Around the growth spurt (circa-PHV)' : 'After the growth spurt (post-PHV)');

export interface EvalContext {
  /** The athlete's last measured standing height, for growth rate. */
  previousHeight?: { cm: number; date: string } | null;
  now?: string;
}

function heightEval(h: NonNullable<NonNullable<MovementSummary['posture']>['height']>, ctx: EvalContext): { results: Result[]; maturity: number | null } {
  const results: Result[] = [{ label: 'Standing height', value: `${h.standing_cm.toFixed(1)} cm` }];
  let maturity: number | null = null;
  if (h.sitting_cm) {
    const leg = h.standing_cm - h.sitting_cm;
    results.push({ label: 'Sitting height', value: `${h.sitting_cm.toFixed(1)} cm`, note: 'top of the head to the seat' });
    results.push({ label: 'Leg length', value: `${leg.toFixed(1)} cm`, note: 'standing minus sitting height' });
    results.push({ label: 'Sitting-height ratio', value: `${((h.sitting_cm / h.standing_cm) * 100).toFixed(1)}%`, note: 'trunk and head as a share of height; legs grow first in the growth spurt, so this ratio falls then rises' });
  }
  if (h.mass_kg) results.push({ label: 'Body mass', value: `${h.mass_kg.toFixed(1)} kg` });
  if (ctx.previousHeight) {
    const days = (Date.parse(ctx.now ?? new Date().toISOString()) - Date.parse(ctx.previousHeight.date)) / 864e5;
    const grew = h.standing_cm - ctx.previousHeight.cm;
    if (days >= 28) results.push({ label: 'Growth since last measure', value: `${grew >= 0 ? '+' : ''}${grew.toFixed(1)} cm`, note: days >= 60 ? `${(grew / (days / 365.25)).toFixed(1)} cm a year over ${Math.round(days / 30.4)} months` : `over ${Math.round(days)} days (re-measure after 3+ months for a growth rate)` });
  }
  if (h.age_y != null && h.sex && h.age_y >= 8 && h.age_y < 18) {
    const mo = maturityOffset(h.sex, h.age_y, h.standing_cm, h.sitting_cm);
    if (mo != null) {
      maturity = mo;
      results.push({ label: 'Maturity offset', value: `${mo >= 0 ? '+' : '−'}${Math.abs(mo).toFixed(1)} years`, note: `${mo < 0 ? 'before' : 'after'} predicted peak height velocity (the growth spurt)` });
      results.push({ label: 'Predicted age at peak growth', value: `${(h.age_y - mo).toFixed(1)} years`, note: `${maturityStatus(mo)} · estimate, about ±0.5 years at best` });
    } else results.push({ label: 'Maturity offset', value: 'not calculated', note: 'Add sitting height to estimate growth-spurt timing for boys.' });
  }
  return { results, maturity };
}

const VIEW_NAMES: Record<(typeof POSTURE_VIEWS)[number], string> = { front: 'Front', back: 'Back', left: 'Side: left', right: 'Side: right' };
const r1 = (v: number) => `${Math.round(Math.abs(v))}°`;
const VIEW_MEASURES: { key: keyof PView; label: string; text: (v: number) => string }[] = [
  { key: 'headTilt', label: 'Head tilt', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'level' : `${r1(v)} to the ${v > 0 ? 'left' : 'right'}`) },
  { key: 'shoulders', label: 'Shoulder level', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'level' : `${v > 0 ? 'left' : 'right'} ${r1(v)} higher`) },
  { key: 'pelvis', label: 'Hip (pelvis) level', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'level' : `${v > 0 ? 'left' : 'right'} ${r1(v)} higher`) },
  { key: 'trunkSide', label: 'Trunk shift', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'centred' : `${r1(v)} to the ${v > 0 ? 'left' : 'right'}`) },
  { key: 'kneeL', label: 'Left knee alignment', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'straight' : `${r1(v)} ${v > 0 ? 'inward' : 'outward'}`) },
  { key: 'kneeR', label: 'Right knee alignment', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'straight' : `${r1(v)} ${v > 0 ? 'inward' : 'outward'}`) },
  { key: 'headFwd', label: 'Head over shoulder', text: (v) => `ear ${r1(v)} ${v >= 0 ? 'ahead of' : 'behind'} the shoulder` },
  { key: 'trunk', label: 'Shoulder over hip', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'stacked' : `shoulder ${r1(v)} ${v > 0 ? 'ahead of' : 'behind'} the hip`) },
  { key: 'hipFwd', label: 'Hip over ankle', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'stacked' : `hip ${r1(v)} ${v > 0 ? 'ahead of' : 'behind'} the ankle`) },
  { key: 'knee', label: 'Knee (side view)', text: (v) => (Math.round(Math.abs(v)) === 0 ? 'straight' : `${r1(v)} ${v > 0 ? 'bent' : 'pushed back'}`) },
];
/** Each photo's own angles, in the order front, back, left side, right side. */
function postureViews(p: NonNullable<MovementSummary['posture']>): NonNullable<Rubric['views']> {
  return POSTURE_VIEWS.filter((v) => p.views[v]).map((v) => {
    const pv = p.views[v]!;
    return { view: v, name: VIEW_NAMES[v], measures: VIEW_MEASURES.filter((m) => pv[m.key] != null && isFinite(pv[m.key] as number)).map((m) => ({ label: m.label, value: m.text(pv[m.key] as number) })) };
  });
}

function postureEval(s: MovementSummary, ctx: EvalContext): { results: Result[]; findings: Finding[]; headline: Rubric['headline_metric']; maturity: number | null } {
  const p = s.posture!;
  const findings = postureFindings(p);
  const hv = p.height ? heightEval(p.height, ctx) : { results: [], maturity: null };
  return { results: hv.results, findings, headline: p.height ? { label: 'Standing height', value: Math.round(p.height.standing_cm * 10) / 10, unit: 'cm' } : null, maturity: hv.maturity };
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
  jump: [
    { text: 'Jump height from video flight time (the My Jump method) agreed closely with a force platform when filmed in slow motion.', ref: 'balsalobre15' },
    { text: 'Plyometric training improved jumping and sprinting in young players; programmes over 7 weeks gave bigger gains.', ref: 'ramirez20' },
    { text: 'Stiff landings (less knee bend, more force) were linked to higher ACL injury risk.', ref: 'leppanen17' },
  ],
  djump: [
    { text: 'Jump height from video flight time agreed closely with a force platform when filmed in slow motion.', ref: 'balsalobre15' },
    { text: 'Plyometric training improved jumping and sprinting in young players.', ref: 'ramirez20' },
  ],
  sprint: [
    { text: 'Split times from slow-motion phone video agreed almost perfectly with timing gates, and the sprint model gave force-velocity results matching a radar.', ref: 'romero17' },
    { text: 'Speed and acceleration can be modelled from split times alone with a simple validated method.', ref: 'samozino16' },
    { text: 'Players who touched over 95% of their top speed in training had much lower injury odds.', ref: 'malone17' },
    { text: 'Decelerations are frequent, intense and mechanically damaging, so they need to be trained, not just accelerations.', ref: 'harper18' },
  ],
  posture: [
    { text: 'Photo-based posture analysis on a phone gave substantial to almost-perfect agreement between raters, best in fitted or minimal clothing.', ref: 'boland16' },
    { text: 'Across 41 systematic reviews there was no consensus that spinal posture causes low back pain, so posture is a guide for training, not a diagnosis.', ref: 'swain20' },
    { text: 'Exercise programmes improved forward head posture and moderately reduced neck pain.', ref: 'sheikh18' },
  ],
  custom: [],
};
const GROWTH: { text: string; ref: string }[] = [
  { text: 'Growth-spurt timing (maturity offset) can be estimated from age, height and sitting height.', ref: 'moore15' },
  { text: 'These estimates are most accurate close to the growth spurt in average developers; they run late for early developers and early for late developers.', ref: 'koziel18' },
  { text: 'In talented youth footballers, traumatic injuries peaked in the growth-spurt year and days lost to injury roughly doubled.', ref: 'sluis14' },
  { text: 'Training and competition can be matched to maturity (bio-banding), not just age, to manage load and keep development on track.', ref: 'cumming17' },
];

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

export function evaluate(s: MovementSummary, ctx: EvalContext = {}): Rubric {
  let results: Result[] = [], headline: Rubric['headline_metric'] = null, decel = false, maturity: number | null = null;
  let findings: Finding[];
  if ((s.movement === 'jump' || s.movement === 'djump') && s.jump) ({ results, findings, headline } = jumpEval(s));
  else if (s.movement === 'sprint' && s.sprint) ({ results, findings, headline, hasDecel: decel } = sprintEval(s));
  else if (s.movement === 'posture' && s.posture) ({ results, findings, headline, maturity } = postureEval(s, ctx));
  else findings = pickFindings(s);
  const posture = s.movement === 'posture';
  const hasPhotos = posture && findings.length > 0;
  const research = posture ? [...(hasPhotos ? RESEARCH.posture : []), ...(maturity != null ? GROWTH : s.posture?.height?.sitting_cm ? GROWTH.slice(0, 1) : [])] : RESEARCH[s.movement];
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
  const junior = maturity != null;
  const base =
    posture ? [...(hasPhotos ? ['chin_tuck', 'thoracic_ext', 'glute_bridge', 'side_plank', 'sl_balance'] : []), ...(junior ? ['calf_stretch', 'hip_flexor', 'goblet_squat', 'sl_balance', 'glute_bridge', 'nordic'] : [])]
    : s.movement === 'sprint' ? ['wall_drive', 'a_skip', 'flying', 'split_squat', 'nordic', ...(decel ? ['decel'] : [])]
    : s.movement === 'jump' || s.movement === 'djump' ? ['pogo', 'cmj_ex', 'hurdle_hops', 'box_jump', 'drop_stick', 'goblet_squat']
    : s.movement === 'run' ? ['nordic', 'copenhagen'] : s.movement === 'land' || s.movement === 'slsq' ? ['warmup', 'copenhagen'] : ['goblet_squat', 'nordic'];
  const ids = Array.from(new Set([...want, ...base])).filter((id) => EXERCISES[id]);
  const mobility = ids.filter((id) => ['ankle_mob', 'calf_stretch', 'dowel_hinge', 'chin_tuck', 'thoracic_ext', 'hip_flexor'].includes(id));
  const perf = s.movement === 'sprint' || s.movement === 'jump' || s.movement === 'djump';
  const strength = ids.filter((id) => !mobility.includes(id));
  const item = (id: string) => ({ id, ...EXERCISES[id] });
  const program = [
    posture
      ? { weeks: 'Weeks 1–2', focus: junior && !hasPhotos ? 'Mobility and control while growing: keep muscles and tendons moving as the bones grow' : 'Awareness and mobility: daily, short and easy', items: [...mobility, ...strength.slice(0, 2)].map(item) }
      : perf
      ? { weeks: 'Weeks 1–2', focus: 'Technique and volume: crisp, low-fatigue reps with full recovery', items: [...mobility, ...strength.slice(0, 4)].map(item) }
      : { weeks: 'Weeks 1–2', focus: 'Mobility and pattern: own the position at low load', items: [...mobility, ...strength.slice(0, 3)].map(item) },
    posture
      ? { weeks: 'Weeks 3–4', focus: 'Strength and endurance: hold good positions for longer; re-check posture and height in 3 months', items: strength.slice(0, 5).map(item) }
      : perf
      ? { weeks: 'Weeks 3–4', focus: 'Intensity: add height, speed or load, keep reps fast; re-test in week 5', items: strength.slice(0, 6).map(item) }
      : { weeks: 'Weeks 3–4', focus: 'Strength and control: add load or speed when the pattern is clean', items: strength.slice(0, 5).map(item) },
  ].filter((w) => w.items.length);

  const keys = new Set<string>([...findings.map((f) => f.ref), ...research.map((x) => x.ref), ...ids.map((id) => EXERCISES[id].ref).filter(Boolean) as string[], ...(posture ? (hasPhotos ? ['kendall05', 'wade23'] : []) : ['wade23']), ...(maturity != null ? ['mirwald02'] : [])]);
  const limits = posture ? [
    ...(hasPhotos ? [
      'Posture angles come from AI pose estimation on single phone photos. The shoulder and hip points are estimated joint centres, not bony landmarks, so differences under about 2–3° are within measurement error.',
      'Posture is one relaxed snapshot. Research hasn’t shown that differences like these cause pain, so we use them to guide training, not to diagnose.',
    ] : []),
    ...(s.posture?.height ? ['Heights were measured by your coach, not from the photos. Measure at the same time of day each time (people are slightly taller in the morning).'] : []),
    ...(maturity != null ? ['Growth-spurt timing (maturity offset) is a prediction, accurate to about ±0.5 years at best and less accurate for early and late developers. Re-measure every 3–4 months and treat it as a guide, alongside how the athlete is growing.'] : []),
    ...(hasPhotos ? (() => { const missing = POSTURE_VIEWS.filter((v) => !s.posture?.views[v]).map((v) => VIEW_NAMES[v].toLowerCase()); return missing.length ? [`Not every view was photographed (missing: ${missing.join(', ')}). A full posture check uses all four: front, back, left side and right side.`] : []; })() : []),
    ...(hasPhotos && s.quality < 0.6 ? ['Some joints were hard to see in the photos, so the score is capped. Retake in fitted clothing with the whole body in frame.'] : []),
    'This is a screen, not a medical diagnosis. See a physiotherapist or doctor for pain or injury.',
  ] : [
    'Angles are 2D estimates from one phone camera using AI pose estimation. Near-side knee and hip angles filmed side-on are the most reliable; far-side, ankle and front-on angles are less precise.',
    s.view === 'front' ? 'Front-on knee alignment is a screening aid. A single 2D screen cannot predict who will be injured, so use it to guide training.' : 'Rotation and front-on movement are not measured from a side-on view.',
    ...(s.quality < 0.6 ? ['Tracking quality was low for this clip, so the score is capped. Re-film side-on with the whole body in frame for a full rating.'] : []),
    ...(perf && s.scale === 1 ? ['This clip was normal speed (30 fps), so times are only accurate to about ±0.03 s. Use slow-motion for testing.'] : []),
    ...(perf ? ['Performance results are tracked against the athlete’s own previous tests rather than rated against a norm.'] : []),
    'This is a movement screen, not a medical diagnosis. See a physiotherapist or doctor for pain or injury.',
  ];
  if (junior) {
    const m = maturity!;
    results.push({ label: 'What this means for training', value: maturityStatus(m).split(' (')[0],
      note: m < -1 ? 'A great time to build movement skill, speed and all-round strength.' : m <= 1 ? 'Keep up strength and movement skill, build jump and sprint volume gradually, and tell us early about any knee or heel pain.' : 'Strength and power respond well now: keep progressing load gradually with good technique.' });
    keys.add('lloyd12');
  }
  return {
    movement: s.movement, name: MOVEMENT_NAMES[s.movement], results, headline_metric: headline, score, band, findings, pros, cons, research, program,
    ...(posture && s.posture ? { views: postureViews(s.posture) } : {}),
    refs: [...keys].filter((k) => REFS[k]).map((k) => ({ key: k, text: REFS[k] })), limits,
  };
}
