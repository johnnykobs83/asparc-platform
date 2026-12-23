import type { Role } from '../db/types';

/**
 * Role-based access control. Mirrors the RLS policies in
 * supabase/migrations/20261109000002_rls.sql.
 *   owner   – everything
 *   manager – everything except admin user management
 *   staff   – view all + work leads, bookings, academy, conversations, notifications
 *
 * Staff planner: everyone can see the week and their own jobs; owners and managers plan it.
 * Club billing (clubs, agreements, invoices, what each club spends): the OWNER only.
 * Members area: everyone sees who has access; owners and managers add, invite and switch people off.
 * Movement Analysis: every staff member can use the phone tool (videos stay on the device).
 * Performance Testing: every staff member runs sessions, enters results and shares reports; deleting is owner-only (data:delete).
 * Training IQ (training): every staff member coaches – builds sessions and programs, assigns
 * them and adds exercises; owners and managers archive library exercises and change nutrition
 * targets ('training:manage'). Measurements follow the health rule ('clients:health' or the
 * client's own coach on that assignment).
 * Marketing (links, offer codes, news emails, social planner, review requests): owners and managers.
 * Client records: everyone sees contact details and history; health forms and client
 * notes need 'clients:health' (owner, manager) – or being the practitioner on that
 * client's booking, which lib/clients/service.ts checks.
 */
export const PERMISSIONS = {
  'dashboard:view': ['owner', 'manager', 'staff'],
  'leads:write': ['owner', 'manager', 'staff'],
  'bookings:write': ['owner', 'manager', 'staff'],
  'academy:write': ['owner', 'manager', 'staff'],
  'conversations:write': ['owner', 'manager', 'staff'],
  'notifications:write': ['owner', 'manager', 'staff'],
  'kb:write': ['owner', 'manager'],
  'services:write': ['owner', 'manager'],
  'reports:run': ['owner', 'manager'],
  'integrations:view': ['owner', 'manager'],
  'integrations:run': ['owner', 'manager'],
  'revenue:view': ['owner', 'manager'],
  'clients:view': ['owner', 'manager', 'staff'],
  'clients:write': ['owner', 'manager', 'staff'],
  'clients:health': ['owner', 'manager'],
  'clients:import': ['owner', 'manager'],
  'planner:view': ['owner', 'manager', 'staff'],
  'planner:write': ['owner', 'manager'],
  'members:view': ['owner', 'manager', 'staff'],
  'members:manage': ['owner', 'manager'],
  'movement:use': ['owner', 'manager', 'staff'],
  'performance:use': ['owner', 'manager', 'staff'],
  'training:use': ['owner', 'manager', 'staff'],
  'training:manage': ['owner', 'manager'],
  'marketing:manage': ['owner', 'manager'],
  'finance:manage': ['owner'],
  'users:manage': ['owner'],
  'data:delete': ['owner'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined | null, permission: Permission): boolean {
  return !!role && (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export function permissionsFor(role: Role): Permission[] {
  return (Object.keys(PERMISSIONS) as Permission[]).filter((p) => can(role, p));
}
