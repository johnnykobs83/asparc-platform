import { z } from 'zod';
import { env } from '../config/env';
import { db } from '../db';
import type { BotEvent } from '../db/types';
import { listKnowledge } from '../kb/service';

/**
 * Campaign bot settings (knowledge_base "settings.campaign_bot", private) and its activity log.
 * The bot only drafts and reminds; anything a client sees needs Johnny's approval first.
 */
export const BOT_SETTINGS_KEY = 'settings.campaign_bot';

export const BotSettingsInput = z.object({
  enabled: z.boolean(),
  /** Write captions for planned posts this many days ahead. */
  draft_days_ahead: z.number().int().min(2).max(21).default(7),
  /** Draft a news email when none has gone out (or been drafted) for this many days. 0 = never. */
  news_every_days: z.number().int().min(0).max(90).default(14),
  /** Publish approved posts with a photo/video straight to Instagram / Facebook (needs the Meta connection). */
  auto_publish_instagram: z.boolean().default(false),
  auto_publish_facebook: z.boolean().default(false),
  monday_report: z.boolean().default(true),
  alerts: z.boolean().default(true),
  /** Where the bot writes to; empty = NOTIFY_EMAIL_TO. */
  report_email: z
    .string()
    .trim()
    .max(254)
    .refine((v) => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), 'Enter a valid email address')
    .default(''),
});
export type BotSettings = z.output<typeof BotSettingsInput>;
const DEFAULTS: BotSettings = { enabled: false, draft_days_ahead: 7, news_every_days: 14, auto_publish_instagram: false, auto_publish_facebook: false, monday_report: true, alerts: true, report_email: '' };

export async function getBotSettings(): Promise<BotSettings> {
  const item = (await listKnowledge()).find((k) => k.key === BOT_SETTINGS_KEY);
  const parsed = BotSettingsInput.safeParse({ ...DEFAULTS, ...(item?.data ?? {}) });
  return parsed.success ? parsed.data : DEFAULTS;
}

export async function saveBotSettings(raw: unknown, actor: string): Promise<BotSettings> {
  const s = BotSettingsInput.parse(raw);
  const repo = db();
  const existing = await repo.findOne('knowledge_base', { key: BOT_SETTINGS_KEY });
  const row = { data: s as unknown as Record<string, unknown>, updated_by: actor, status: 'approved' as const };
  if (existing) await repo.update('knowledge_base', existing.id, row);
  else
    await repo.insert('knowledge_base', {
      key: BOT_SETTINGS_KEY,
      category: 'settings',
      title: 'Campaign bot',
      content: 'Campaign bot settings (Dashboard → Marketing → Campaign bot). Not shown to the public or the AI receptionist.',
      is_public: false,
      ...row,
    });
  return s;
}

export const botRecipients = (s: BotSettings) => (s.report_email ? [s.report_email] : env.notifyEmailTo);

/** Records what the bot did. With a dedupe key, returns false (and records nothing) if it was already done. */
export async function logBot(kind: BotEvent['kind'], summary: string, detail: Record<string, unknown> = {}, dedupeKey?: string): Promise<boolean> {
  const repo = db();
  if (dedupeKey && (await repo.findOne('bot_events', { dedupe_key: dedupeKey }))) return false;
  try {
    await repo.insert('bot_events', { kind, summary: summary.slice(0, 1000), detail, dedupe_key: dedupeKey ?? null });
    return true;
  } catch (e) {
    if (dedupeKey && /duplicate|23505|unique/i.test(String(e))) return false;
    throw e;
  }
}

export const alreadyDone = async (dedupeKey: string) => Boolean(await db().findOne('bot_events', { dedupe_key: dedupeKey }));
