// Client for the paired Jira app's web trigger. The pairing code (URL + shared secret) is pasted
// once by a workspace admin and kept in Forge secret storage.
import { fetch } from '@forge/api';
import { kvs } from '@forge/kvs';
import { decodePairing } from '@know-your-diff/core';

const PAIRING_KEY = 'jira-pairing';
const TIMEOUT_MS = 5000;

export const getPairing = () => kvs.getSecret(PAIRING_KEY);
export const deletePairing = () => kvs.deleteSecret(PAIRING_KEY);

async function call(pairing, path, { method = 'GET', body } = {}) {
  const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_MS));
  const res = await Promise.race([
    fetch(`${pairing.url}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${pairing.secret}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    }),
    timeout,
  ]);
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/** Validates a pasted code against the Jira app and stores it. Throws Error(code) on failure. */
export async function savePairing(code) {
  const pairing = decodePairing(code); // throws invalid-pairing / untrusted-host
  const { status, data } = await call(pairing, '/ping').catch(() => ({ status: 0, data: {} }));
  if (status === 401) throw new Error('rejected');
  if (status !== 200 || !data.ok) throw new Error('unreachable');
  const stored = { ...pairing, site: data.site || pairing.site };
  await kvs.setSecret(PAIRING_KEY, stored);
  return { site: stored.site };
}

/** Work item with acceptance criteria, or null when unpaired, unknown or slow. Never throws. */
export async function fetchIssue(key) {
  try {
    const pairing = await getPairing();
    if (!pairing || !key) return null;
    const { status, data } = await call(pairing, `/issue/${encodeURIComponent(key)}`);
    return status === 200 ? data : null;
  } catch (e) {
    console.warn(`could not read ${key} from Jira: ${e.message}`);
    return null;
  }
}

/** Sends one evidence record. Returns { stored, missing } or { error }. Never throws. */
export async function sendEvidence(evidence) {
  try {
    const pairing = await getPairing();
    if (!pairing) return { error: 'not-paired' };
    if (!evidence.issueKeys?.length) return { error: 'no-issue' };
    const { status, data } = await call(pairing, '/evidence', { method: 'POST', body: { evidence } });
    if (status !== 200) return { error: data.error || `http-${status}` };
    return { stored: data.stored || [], missing: data.missing || [], site: pairing.site };
  } catch (e) {
    console.warn(`could not send evidence to Jira: ${e.message}`);
    return { error: 'unreachable' };
  }
}
