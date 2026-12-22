import type { ProgramStructure } from './programs';
import type { Prescription } from './prescription';

/**
 * Program templates Training IQ ships with. PROJECT 43 → 44 is Johnny Kobiela's own
 * 12-month program, exactly as he wrote it (23 Dec 2026). No working weights are set –
 * he establishes and records his own. His personal starting details (age, height,
 * weight) and nutrition targets live on his assignment, not in this template.
 */
export interface StarterProgram {
  name: string;
  description: string;
  goals: string[];
  weeks: number;
  build: (exerciseId: (slug: string) => string) => ProgramStructure;
}

type Row = [slug: string, sets: string, reps: string, extra?: Prescription];
let n = 0;
const uid = (p: string) => `${p}${(++n).toString(36).padStart(4, '0')}`;

const day = (key: string, label: string, title: string, blocks: [name: string, rows: Row[]][], ex: (slug: string) => string) => ({
  key,
  label,
  title,
  blocks: blocks.map(([name, rows]) => ({
    id: uid('blk'),
    name,
    duration_min: null,
    instructions: null,
    items: rows.map(([slug, sets, reps, extra]) => ({
      id: uid('itm'),
      exercise_id: ex(slug),
      prescription: { sets, ...(reps.endsWith(' s') ? { duration_s: reps.replace(' s', '') } : { reps }), rir: '1–3', ...extra } as Prescription,
      notes: null,
    })),
  })),
});

export const STARTER_PROGRAMS: StarterProgram[] = [
  {
    name: 'PROJECT 43 → 44: MUSCULAR TRANSFORMATION',
    description:
      '12-month muscle-building program while reducing body fat. Five training days a week in a full commercial gym, for someone returning to consistent training. ' +
      'Weights are not prescribed: establish your working weights in the first sessions and record them.',
    goals: ['Build a significantly bigger chest', 'Increase biceps size and thickness', 'Develop wider lats', 'Develop bigger, rounder shoulders', 'Reduce body fat', 'Improve overall muscular development'],
    weeks: 52,
    build: (ex) => {
      n = 0;
      return {
        days: [
          day('mon', 'Monday', 'Chest + Biceps', [
            ['Chest', [['incline-dumbbell-press', '3', '6–10'], ['flat-barbell-bench-press', '3', '6–10'], ['machine-chest-press', '2', '10–12'], ['cable-chest-fly', '2', '12–15']]],
            ['Biceps', [['ez-bar-curl', '3', '8–12'], ['incline-dumbbell-curl', '3', '10–12'], ['cable-bicep-curl', '2', '12–15']]],
          ], ex),
          day('tue', 'Tuesday', 'Lats + Shoulders', [
            ['Lats', [['assisted-pull-up', '3', '6–10'], ['neutral-grip-lat-pulldown', '3', '8–12'], ['single-arm-cable-lat-pulldown', '2', '10–12'], ['chest-supported-row', '2', '8–12']]],
            ['Shoulders', [['seated-dumbbell-shoulder-press', '2', '8–12'], ['dumbbell-lateral-raise', '3', '12–15'], ['reverse-pec-deck', '2', '12–15']]],
          ], ex),
          day('wed', 'Wednesday', 'Legs + Core', [
            ['Legs', [['leg-press', '3', '10–12'], ['romanian-deadlift', '3', '8–10'], ['seated-hamstring-curl', '3', '10–12'], ['leg-extension', '2', '12–15'], ['calf-raise', '3', '12–15']]],
            ['Core', [['cable-crunch', '3', '12–15'], ['plank', '3', '30–60 s', { rir: '' }]]],
          ], ex),
          day('thu', 'Thursday', 'Chest + Shoulders', [
            ['Chest', [['incline-machine-chest-press', '3', '8–12'], ['flat-dumbbell-press', '2', '8–12'], ['low-to-high-cable-fly', '2', '12–15'], ['pec-deck', '2', '12–15']]],
            ['Shoulders', [['machine-shoulder-press', '2', '8–12'], ['cable-lateral-raise', '3', '12–15'], ['rear-delt-cable-fly', '2', '12–15']]],
          ], ex),
          day('fri', 'Friday', 'Back + Biceps + Triceps', [
            ['Back', [['neutral-grip-lat-pulldown', '3', '8–12'], ['seated-cable-row', '2', '8–12'], ['straight-arm-cable-pulldown', '2', '12–15']]],
            ['Biceps', [['ez-bar-preacher-curl', '3', '8–12'], ['hammer-curl', '3', '10–12'], ['cable-curl', '2', '12–15']]],
            ['Triceps', [['rope-triceps-pushdown', '2', '10–15'], ['overhead-cable-triceps-extension', '2', '10–15']]],
          ], ex),
        ],
        phases: [
          { id: 'wk1-2', from_week: 1, to_week: 2, label: 'Weeks 1–2: re-establish', sets: 'About 2 working sets per exercise', rir: '3', guidance: 'Leave about three reps in reserve. Prioritise movement quality and consistency. Find and record your starting working weights.' },
          { id: 'wk3-4', from_week: 3, to_week: 4, label: 'Weeks 3–4: build', sets: 'Build towards the prescribed sets', rir: '2', guidance: 'Gradually increase towards the prescribed sets. Leave about two reps in reserve.' },
          { id: 'wk5', from_week: 5, to_week: null, label: 'Week 5 on: progressive overload', sets: 'Prescribed sets', rir: '1–3', guidance: 'Progressively overload: add reps, then weight. Generally finish working sets with 1–3 reps in reserve. Adjust training volume according to recovery.' },
        ],
        activities: [
          { id: 'steps', kind: 'steps', label: 'Daily steps', target: '8,000–10,000', per: 'day', optional: false },
          { id: 'incline', kind: 'treadmill', label: 'Incline treadmill', target: '20 min, 3× a week', per: 'week', optional: false },
          { id: 'rowing', kind: 'rowing', label: 'Rowing', target: '10 min', per: 'week', optional: true },
          { id: 'mobility', kind: 'mobility', label: 'Mobility', target: '10 min daily', per: 'day', optional: false },
        ],
      };
    },
  },
];
