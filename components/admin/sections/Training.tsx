'use client';

import { useState } from 'react';
import { PageHeader } from '../ui';
import { LibraryTab } from './training/Library';
import { SessionsTab } from './training/Sessions';

type Can = (p: string) => boolean;
const TABS = [
  ['library', 'Exercise library'],
  ['sessions', 'Block Builder'],
] as const;
type Tab = (typeof TABS)[number][0];

/**
 * BODYBUILD IQ – exercise prescription and training programs, inside the ASPARC dashboard.
 * Every staff member coaches; owners and managers archive library exercises.
 */
export function TrainingSection({ can }: { can: Can }) {
  const [tab, setTab] = useState<Tab>('library');
  return (
    <>
      <PageHeader title="BODYBUILD IQ" description="Exercise library, Training Block Builder and client programs – prescribed vs actual." />
      <div className="mb-5 flex flex-wrap gap-1.5" role="tablist" aria-label="Training">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full px-3 py-1.5 text-sm font-medium ${tab === k ? 'bg-royal text-white' : 'border border-line bg-white text-charcoal hover:border-royal'}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'library' && <LibraryTab canManage={can('training:manage')} />}
      {tab === 'sessions' && <SessionsTab />}
    </>
  );
}
