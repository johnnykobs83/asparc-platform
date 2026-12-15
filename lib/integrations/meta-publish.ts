import { fetchWithTimeout, logIntegration } from './log';

/**
 * Publishing approved posts to the ASPARC Facebook Page and Instagram (Graph API, Facebook Login).
 * Switched on by setting, in Vercel:
 *   META_PAGE_ID         – the Facebook Page's id
 *   META_IG_USER_ID      – the Instagram professional account linked to that Page
 *   META_PUBLISH_TOKEN   – a long-lived Page access token with pages_manage_posts and
 *                          instagram_content_publish (falls back to META_PAGE_ACCESS_TOKEN)
 *   META_GRAPH_VERSION   – optional, default v26.0
 * Instagram needs a photo or video; Meta fetches it from a short-lived private link.
 */
const read = (k: string) => (process.env[k] ?? '').trim();
const token = () => read('META_PUBLISH_TOKEN') || read('META_PAGE_ACCESS_TOKEN');
const version = () => read('META_GRAPH_VERSION') || 'v26.0';
const graph = (path: string) => `https://graph.facebook.com/${version()}/${path}`;

export const metaPublishing = () => ({
  facebook: Boolean(read('META_PAGE_ID') && token()),
  instagram: Boolean(read('META_IG_USER_ID') && token()),
});

export type MediaKind = 'image' | 'video';
export const mediaKind = (path: string | null | undefined): MediaKind | null =>
  !path ? null : /\.(mp4|mov|m4v)$/i.test(path) ? 'video' : /\.(jpe?g|png)$/i.test(path) ? 'image' : null;

export type PublishResult = { ok: true; id: string; url: string | null } | { ok: false; error: string };

async function call(path: string, params: Record<string, string>, method: 'POST' | 'GET' = 'POST') {
  const body = new URLSearchParams({ ...params, access_token: token() });
  const res = await fetchWithTimeout(method === 'GET' ? `${graph(path)}?${body}` : graph(path), {
    method,
    timeoutMs: 30_000,
    ...(method === 'POST' ? { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() } : {}),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: { message?: string } };
  if (!res.ok || json.error) throw new Error(`Meta ${res.status}: ${json.error?.message ?? 'error'}`.slice(0, 300));
  return json;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function publishInstagram(input: { caption: string; mediaUrl: string; kind: MediaKind; pollMs?: number }): Promise<PublishResult> {
  const ig = read('META_IG_USER_ID');
  if (!ig || !token()) return { ok: false, error: 'Instagram publishing isn’t connected' };
  try {
    const container = await call(`${ig}/media`, input.kind === 'video' ? { media_type: 'REELS', video_url: input.mediaUrl, caption: input.caption, share_to_feed: 'true' } : { image_url: input.mediaUrl, caption: input.caption });
    const id = String(container.id);
    // Videos are processed by Meta first: wait until the container is ready (up to ~50 s).
    for (let i = 0; input.kind === 'video' && i < 10; i++) {
      const st = await call(id, { fields: 'status_code' }, 'GET');
      if (st.status_code === 'FINISHED') break;
      if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(`Instagram couldn’t process the video (${st.status_code})`);
      if (i === 9) throw new Error('Instagram is still processing the video – it will be retried tomorrow');
      await wait(input.pollMs ?? 5000);
    }
    const published = await call(`${ig}/media_publish`, { creation_id: id });
    const mediaId = String(published.id);
    const info = await call(mediaId, { fields: 'permalink' }, 'GET').catch(() => ({}) as Record<string, unknown>);
    await logIntegration({ integration: 'messenger', action: 'publish_instagram', status: 'success', detail: { media_id: mediaId } });
    return { ok: true, id: mediaId, url: typeof info.permalink === 'string' ? info.permalink : null };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await logIntegration({ integration: 'messenger', action: 'publish_instagram', status: 'error', error });
    return { ok: false, error };
  }
}

export async function publishFacebook(input: { message: string; mediaUrl?: string | null; kind?: MediaKind | null; link?: string | null }): Promise<PublishResult> {
  const page = read('META_PAGE_ID');
  if (!page || !token()) return { ok: false, error: 'Facebook publishing isn’t connected' };
  try {
    const r =
      input.mediaUrl && input.kind === 'image'
        ? await call(`${page}/photos`, { url: input.mediaUrl, message: input.message })
        : input.mediaUrl && input.kind === 'video'
          ? await call(`${page}/videos`, { file_url: input.mediaUrl, description: input.message })
          : await call(`${page}/feed`, { message: input.message, ...(input.link ? { link: input.link } : {}) });
    const id = String(r.post_id ?? r.id);
    await logIntegration({ integration: 'messenger', action: 'publish_facebook', status: 'success', detail: { post_id: id } });
    return { ok: true, id, url: `https://www.facebook.com/${id}` };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    await logIntegration({ integration: 'messenger', action: 'publish_facebook', status: 'error', error });
    return { ok: false, error };
  }
}
