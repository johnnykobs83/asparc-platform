import { escapeHtml } from '../integrations/resend';

/**
 * Turns the plain text staff type into safe email HTML:
 * blank line = new paragraph, lines starting "- " = bullet list, **bold**,
 * [link text](https://… or /page) for links. Everything else is escaped.
 */
export function formatBody(text: string, siteUrl: string): string {
  const inline = (s: string) =>
    escapeHtml(s)
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]{1,80})\]\(((?:https:\/\/|\/)[^\s)]{0,300})\)/g, (_m, label: string, url: string) => {
        const href = url.startsWith('/') ? `${siteUrl}${url}` : url;
        return `<a href="${href.replace(/"/g, '%22')}" style="color:#14519C">${label}</a>`;
      });
  return text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const lines = block.split('\n');
      if (lines.every((l) => /^[-•]\s+/.test(l.trim()))) {
        return `<ul style="margin:0 0 14px;padding-left:20px">${lines.map((l) => `<li style="margin:0 0 6px">${inline(l.trim().replace(/^[-•]\s+/, ''))}</li>`).join('')}</ul>`;
      }
      return `<p style="margin:0 0 14px">${lines.map(inline).join('<br>')}</p>`;
    })
    .join('');
}

/** Plain-text version: links become "text (url)", bold markers are dropped. */
export function plainBody(text: string, siteUrl: string): string {
  return text
    .replace(/\r\n/g, '\n')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\[([^\]]{1,80})\]\(((?:https:\/\/|\/)[^\s)]{0,300})\)/g, (_m, label: string, url: string) => `${label} (${url.startsWith('/') ? siteUrl + url : url})`)
    .trim();
}

export const firstName = (full: string | null | undefined) => (full ?? '').trim().split(/\s+/)[0]?.replace(/[^\p{L}'-]/gu, '') || 'there';

/** {first_name} is the only merge field. */
export const personalise = (text: string, name: string | null | undefined) => text.replace(/\{first_name\}/g, firstName(name));
