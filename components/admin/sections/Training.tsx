'use client';

import { useState } from 'react';
import { PageHeader } from '../ui';
import { ClientsTab } from './training/Clients';
import { LibraryTab } from './training/Library';
import { ProgramsTab } from './training/Programs';
import { SessionsTab } from './training/Sessions';

type Can = (p: string) => boolean;
const TABS = [
  ['clients', 'Clients & progress'],
  ['programs', 'Programs'],
  ['sessions', 'Block Builder'],
  ['library', 'Exercise library'],
] as const;
type Tab = (typeof TABS)[number][0];

/**
 * Training IQ – exercise prescription and training programs, inside the ASPARC dashboard.
 * Every staff member coaches; owners and managers archive library exercises.
 */
export function TrainingSection({ can }: { can: Can }) {
  const [tab, setTab] = useState<Tab>('clients');
  const [refreshKey, setRefreshKey] = useState(0);
  return (
    <>
      <PageHeader title="Training IQ" description="Exercise library, Training Block Builder and client programs – prescribed vs actual." />
      <div className="mb-5 flex flex-wrap gap-1.5" role="tablist" aria-label="Training IQ">
        {TABS.map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-full px-3 py-1.5 text-sm font-medium ${tab === k ? 'bg-royal text-white' : 'border border-line bg-white text-charcoal hover:border-royal'}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === 'clients' && <ClientsTab refreshKey={refreshKey} />}
      {tab === 'programs' && <ProgramsTab onAssigned={() => setRefreshKey((k) => k + 1)} />}
      {tab === 'sessions' && <SessionsTab onAssigned={() => setRefreshKey((k) => k + 1)} />}
      {tab === 'library' && <LibraryTab canManage={can('training:manage')} />}
    </>
  );
}
