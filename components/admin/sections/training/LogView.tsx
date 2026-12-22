'use client';

import type { WorkoutLog } from '@/lib/db/types';
import { describeActual, describePrescribed, type LogEntry } from '@/lib/training/logs';
import type { ExerciseView } from './Library';

/** One logged session: prescribed next to what was actually done. */
export function WorkoutLogView({ log, exercises }: { log: WorkoutLog; exercises: Map<string, ExerciseView> }) {
  const entries = log.entries as LogEntry[];
  return (
    <div className="space-y-2 text-sm">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px]">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3 font-medium">Exercise</th>
              <th className="py-1 pr-3 font-medium">Prescribed</th>
              <th className="py-1 font-medium">Actual</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {entries.map((e) => {
              const actual = describeActual(e.category, e.rows);
              return (
                <tr key={e.item_id} className={e.done ? '' : 'text-muted'}>
                  <td className="py-1.5 pr-3 font-medium">{exercises.get(e.exercise_id)?.name ?? e.name}</td>
                  <td className="py-1.5 pr-3 text-muted">{describePrescribed(e) || '–'}</td>
                  <td className="py-1.5">
                    {e.done ? actual || 'Done' : 'Skipped'}
                    {e.notes ? <span className="block text-xs text-muted">“{e.notes}”</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {(log.duration_min != null || log.notes) && (
        <p className="text-xs text-muted">
          {log.duration_min != null ? `${log.duration_min} min. ` : ''}
          {log.notes ? `Notes: ${log.notes}` : ''}
        </p>
      )}
    </div>
  );
}
