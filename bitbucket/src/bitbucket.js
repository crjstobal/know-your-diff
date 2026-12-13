// Thin wrapper over the Bitbucket Cloud REST API, called as the app.
import api, { route } from '@forge/api';

async function get(path, { text = false } = {}) {
  const res = await api.asApp().requestBitbucket(path);
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`Bitbucket API ${res.status}: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return text ? res.text() : res.json();
}

export function getPullRequest(ws, repo, id) {
  return get(route`/2.0/repositories/${ws}/${repo}/pullrequests/${id}`);
}

export function getDiff(ws, repo, id) {
  return get(route`/2.0/repositories/${ws}/${repo}/pullrequests/${id}/diff`, { text: true });
}

/** Up to 100 most recent commits; enough to spot agent trailers. */
export async function getCommits(ws, repo, id) {
  const page = await get(route`/2.0/repositories/${ws}/${repo}/pullrequests/${id}/commits?pagelen=100`);
  return page.values || [];
}

/** Read a file at a ref; returns null when it does not exist. */
export async function getFile(ws, repo, ref, path) {
  try {
    return await get(route`/2.0/repositories/${ws}/${repo}/src/${ref}/${path}`, { text: true });
  } catch (e) {
    if (e.status === 404) return null;
    throw e;
  }
}

/** Display name of an account, or null when Bitbucket does not tell the app. */
export async function getUserName(accountId) {
  try {
    const user = await get(route`/2.0/users/${accountId}`);
    return user.display_name || user.nickname || null;
  } catch {
    return null;
  }
}
