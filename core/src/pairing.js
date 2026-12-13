// Pairing between the Bitbucket app and the Jira app. Forge cannot ship one app to both
// products, so the Jira app exposes a web trigger and the admin copies a single pairing
// code (web trigger URL + shared secret) into the Bitbucket app's settings.
import { randomBytes, timingSafeEqual } from 'node:crypto';

const PREFIX = 'kyd1.';
// Forge web trigger hosts (urlFormat v2 and the older v1 format). The code is refused for any
// other host, so a pasted code can never make the Bitbucket app send its secret elsewhere.
const TRIGGER_HOSTS = [/\.webtrigger\.atlassian\.app$/, /\.hello\.atlassian-dev\.net$/];

export const newSecret = () => randomBytes(32).toString('base64url');

/** @param {{ url: string, secret: string, site?: string }} pairing */
export function encodePairing({ url, secret, site = '' }) {
  return PREFIX + Buffer.from(JSON.stringify({ u: url, s: secret, h: site })).toString('base64url');
}

/**
 * @returns {{ url: string, secret: string, site: string }}
 * @throws {Error} with message 'invalid-pairing' or 'untrusted-host'
 */
export function decodePairing(code) {
  const raw = String(code || '').trim();
  if (!raw.startsWith(PREFIX)) throw new Error('invalid-pairing');
  let data;
  try {
    data = JSON.parse(Buffer.from(raw.slice(PREFIX.length), 'base64url').toString('utf8'));
  } catch {
    throw new Error('invalid-pairing');
  }
  if (!data || typeof data.u !== 'string' || typeof data.s !== 'string' || data.s.length < 32) {
    throw new Error('invalid-pairing');
  }
  let url;
  try {
    url = new URL(data.u);
  } catch {
    throw new Error('invalid-pairing');
  }
  if (url.protocol !== 'https:' || !TRIGGER_HOSTS.some((re) => re.test(url.hostname))) {
    throw new Error('untrusted-host');
  }
  return { url: url.toString().replace(/\/$/, ''), secret: data.s, site: typeof data.h === 'string' ? data.h : '' };
}

/** Constant-time comparison of two secrets. */
export function sameSecret(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length > 0 && x.length === y.length && timingSafeEqual(x, y);
}

/** Reads "Authorization: Bearer <secret>" from web trigger headers (names may arrive in any case). */
export function bearerFrom(headers = {}) {
  const entry = Object.entries(headers).find(([k]) => k.toLowerCase() === 'authorization');
  const value = Array.isArray(entry?.[1]) ? entry[1][0] : entry?.[1];
  const m = String(value || '').match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : '';
}
