/**
 * How the online booking page groups services in its "Choose a service" menu.
 * Order of groups and of services within them is as the owner set it (8 Dec 2026).
 * A bookable service that isn't listed here still appears, under "Other services",
 * so a service added in Admin is never hidden from customers.
 */
export const BOOKING_MENU: { label: string; slugs: string[] }[] = [
  {
    label: 'Strength and Conditioning',
    slugs: [
      'strength-conditioning',
      'speed-development',
      'agility-change-of-direction',
      'power-development',
      'football-physical-preparation',
      'individual-athlete-development',
    ],
  },
  { label: 'Personal Training', slugs: ['personal-training'] },
  { label: 'Remedial Sports Therapy and Rehabilitation', slugs: ['remedial-massage-30', 'remedial-massage-45', 'remedial-massage-60'] },
  { label: 'Testing', slugs: ['athletic-profiling'] },
];

export function groupBookingMenu<T extends { slug?: string }>(services: T[]): { label: string; services: T[] }[] {
  const placed = new Set<T>();
  const groups = BOOKING_MENU.map((g) => {
    const list = g.slugs.map((slug) => services.find((s) => s.slug === slug)).filter((s): s is T => Boolean(s));
    list.forEach((s) => placed.add(s));
    return { label: g.label, services: list };
  });
  const rest = services.filter((s) => !placed.has(s));
  return [...groups, { label: 'Other services', services: rest }].filter((g) => g.services.length > 0);
}
