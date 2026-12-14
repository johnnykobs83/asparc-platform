import { z } from 'zod';
import { chatCompletion, isOpenAIConfigured } from '../ai/openai';
import { HttpError } from '../http/respond';
import { formatPrice, listKnowledge, listServices } from '../kb/service';

/**
 * AI drafting for Marketing (captions and news emails). Drafts only – staff edit and post or
 * send them. The facts block is the live Pricing & Services list and approved business info,
 * and the rules forbid anything that isn't in it.
 */
const RULES = `You write marketing copy for ASPARC (Australian Sports Performance and Rehabilitation Centre), a sports performance and rehabilitation clinic in Bundoora, Melbourne.
Rules – follow all of them:
- Australian English, warm and direct, short sentences. No hype words like "revolutionary" or "guaranteed".
- Use ONLY the facts provided. Never invent results, statistics, testimonials, reviews, qualifications, awards, partnerships, opening hours or prices.
- Prices: only quote prices exactly as listed in the facts. Do not mention GST.
- Never say ASPARC diagnoses or treats injuries, or that it is physiotherapy or medical care. Rehabilitation means return-to-performance training.
- No health or injury outcome promises.
- Do not mention competitors.
- If something you would need is not in the facts, leave it out.`;

async function facts(): Promise<string> {
  const services = (await listServices({ publicOnly: true })).filter((s) => s.availability !== 'unavailable');
  const kb = (await listKnowledge({ publicOnly: true, approvedOnly: true })).filter((k) => k.key.startsWith('business.'));
  return [
    'SERVICES (name – price – summary):',
    ...services.map((s) => {
      const price = s.price_status === 'approved' ? formatPrice(s) : 'price on enquiry';
      const offer = s.offer_label && s.standard_price_cents ? ` (${s.offer_label}; usually $${s.standard_price_cents / 100}${s.offer_terms ? `; ${s.offer_terms}` : ''})` : '';
      return `- ${s.name} – ${price}${offer} – ${s.summary}`;
    }),
    '',
    'BUSINESS INFO:',
    ...kb.map((k) => `- ${k.title}: ${k.content}`),
    '- Clinic: 104/12 Ormond Blvd, Bundoora VIC 3083. Online booking: asparc.com.au/book',
  ].join('\n').slice(0, 9000);
}

const CaptionOut = z.object({ caption: z.string().max(2200), hashtags: z.string().max(600).default('') });
const EmailOut = z.object({ subject: z.string().max(150), preheader: z.string().max(200).default(''), heading: z.string().max(150), body: z.string().max(8000), cta_label: z.string().max(60).default('Book now') });

function parseJson(text: string | null): unknown {
  const t = (text ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '');
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) return JSON.parse(m[0]);
    throw new HttpError(502, 'The AI reply couldn’t be read. Please try again.');
  }
}

export async function draftCaption(brief: string, channel: string, format: string) {
  if (!isOpenAIConfigured()) throw new HttpError(503, 'AI isn’t set up (OPENAI_API_KEY).');
  const msg = await chatCompletion(
    [
      { role: 'system', content: `${RULES}\n\nFACTS:\n${await facts()}` },
      { role: 'user', content: `Write a ${channel} ${format} caption. Brief: ${brief.slice(0, 1500)}\nEnd with a clear call to action to book online. Keep it under 120 words for Instagram/Facebook and under 80 words for a Google Business Profile post. Reply with JSON only: {"caption": "...", "hashtags": "#tag #tag"} (up to 8 relevant local hashtags; empty for Google).` },
    ],
    [],
  );
  return CaptionOut.parse(parseJson(msg.content));
}

export async function draftEmail(brief: string) {
  if (!isOpenAIConfigured()) throw new HttpError(503, 'AI isn’t set up (OPENAI_API_KEY).');
  const msg = await chatCompletion(
    [
      { role: 'system', content: `${RULES}\n\nFACTS:\n${await facts()}` },
      {
        role: 'user',
        content: `Write a short news email to people who opted in to ASPARC news. Brief: ${brief.slice(0, 1500)}
Format the body as plain text: paragraphs separated by a blank line, bullet lines starting "- ", **bold** allowed. Start the body with "Hi {first_name}," on its own line. 120–220 words. No sign-off with a made-up name; sign off "The ASPARC team".
Reply with JSON only: {"subject": "...", "preheader": "...", "heading": "...", "body": "...", "cta_label": "..."}`,
      },
    ],
    [],
  );
  return EmailOut.parse(parseJson(msg.content));
}
