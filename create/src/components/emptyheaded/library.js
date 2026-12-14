// The studio's side of the project library (src/lib/emptyHeadedProjects.js,
// served under /api/admin/empty-headed/projects): saving, opening, listing.
// The studio moved to /visuals in October 2026; the API, the data folder and
// the keys below kept their first name (renaming the keys would lose what
// this browser holds).
// Also the drafts: a studio project not saved to the library that another
// project was opened over is set aside in this browser (DRAFTS_KEY), and the
// library page offers to take it back up.

import { getKaonaAuthToken } from './kaonaAccount';

const BASE = '/api/admin/empty-headed/projects';
const desktop = () => (typeof window !== 'undefined' && window.kaonaCreateDesktop ? window.kaonaCreateDesktop : null);

// The working copy's place in the library: { id, name, version, saved },
// `saved` being the project as last saved (JSON text), to tell what is not.
export const DOC_KEY = 'empty-headed-doc-v1';
export const DRAFTS_KEY = 'empty-headed-brouillons-v1';
const MAX_DRAFTS = 6;

async function call(url, init = {}) {
    const token = getKaonaAuthToken();
    const d = desktop();
    if (d?.libraryCall) {
        return d.libraryCall(url, { method: init.method || 'GET', body: init.body || null, token });
    }
    const headers = typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {};
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, { cache: 'no-store', ...init, headers: { ...headers, ...init.headers } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(res.status === 401 ? 'Connexion requise.' : data.error || `HTTP ${res.status}`);
        err.status = res.status;
        err.data = data;
        throw err;
    }
    return data;
}

const one = (id) => `${BASE}/${encodeURIComponent(id)}`;

export const listProjects = () => call(BASE).then((d) => d.projects || []);
export const fetchProject = (id) => call(one(id));
export const createProject = (name, project) => call(BASE, { method: 'POST', body: JSON.stringify({ name, project }) });
/**
 * keepalive: sent even while the page closes (bodies up to 64 KB).
 * snapshot: the settings it replaces are kept as a version, however recent.
 */
export const saveProject = (id, { project, base, force = false, snapshot = false, keepalive = false }) => call(one(id), {
    method: 'PUT', keepalive, body: JSON.stringify({ project, base, force, snapshot }),
});
export const renameProject = (id, name) => call(one(id), { method: 'PUT', body: JSON.stringify({ name }) });
export const deleteProject = (id) => call(one(id), { method: 'DELETE' });
export const duplicateProject = (id) => call(one(id), { method: 'POST', body: JSON.stringify({ action: 'duplicate' }) });
export const thumbUrl = (id, stamp) => {
    const d = desktop();
    if (d?.libraryThumbUrl) return d.libraryThumbUrl(id, stamp, getKaonaAuthToken());
    const qs = new URLSearchParams({ v: String(stamp || 0) });
    return `${one(id)}/thumb?${qs.toString()}`;
};

// A project's earlier states, kept by the site (src/lib/emptyHeadedProjects.js):
// listed the latest first, read one to put back in the studio, or put one
// back on the site directly (the library page).
const version = (id, v) => `${one(id)}/versions/${encodeURIComponent(v)}`;
export const listVersions = (id) => call(`${one(id)}/versions`).then((d) => d.versions || []);
export const fetchVersion = (id, v) => call(version(id, v));
export const restoreVersion = (id, v) => call(version(id, v), { method: 'POST', body: JSON.stringify({ action: 'restore' }) });
export const versionThumbUrl = (id, v) => {
    const d = desktop();
    if (d?.libraryVersionThumbUrl) return d.libraryVersionThumbUrl(id, v, getKaonaAuthToken());
    return `${version(id, v)}/thumb`;
};

/** keepalive: for a page being left (the 64 KB it allows are shared with a save sent then). */
export async function uploadThumb(id, blob, { keepalive = false } = {}) {
    const token = getKaonaAuthToken();
    const d = desktop();
    if (d?.libraryUploadThumb) {
        const buf = await blob.arrayBuffer();
        return d.libraryUploadThumb(id, new Uint8Array(buf), token);
    }
    const headers = { 'Content-Type': 'image/jpeg' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${one(id)}/thumb`, { method: 'PUT', keepalive, headers, body: blob });
    return res.ok;
}

export async function syncProjectsWithKaonaCloud() {
    const token = getKaonaAuthToken();
    const d = desktop();
    if (d?.syncKaonaCloudProjects) {
        return d.syncKaonaCloudProjects(token);
    }
    const list = await listProjects();
    return { ok: true, count: list.length, projects: list };
}

/** The address that opens project `id` in the studio. */
export const projectLink = (id) => `${window.location.origin}/visuals?projet=${encodeURIComponent(id)}`;

// JSON with sorted keys: two copies of a project compare equal whatever
// order their keys were written in.
export function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
    if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonical(v))).join(',')}]`;
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}

const read = (key, fallback) => {
    try {
        const v = JSON.parse(localStorage.getItem(key) || 'null');
        return v ?? fallback;
    } catch {
        return fallback;
    }
};
const write = (key, value) => {
    try {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Storage refused: only this tab knows.
    }
};

export const readDoc = () => read(DOC_KEY, null);
export const writeDoc = (doc) => write(DOC_KEY, doc);

/** The drafts set aside, newest first: [{ at, name, project, from }]. */
export const readDrafts = () => {
    const list = read(DRAFTS_KEY, []);
    return Array.isArray(list) ? list.filter((d) => d && d.project && d.at) : [];
};

export function addDraft(draft) {
    write(DRAFTS_KEY, [{ ...draft, at: new Date().toISOString() }, ...readDrafts()].slice(0, MAX_DRAFTS));
}

export function removeDraft(at) {
    write(DRAFTS_KEY, readDrafts().filter((d) => d.at !== at));
}

/**
 * A JPEG of `canvas`, `width` pixels wide (the library's thumbnails), made
 * at once rather than through toBlob: a page being left cannot wait for it.
 */
export function canvasThumb(canvas, width = 480) {
    if (!canvas?.width) return null;
    const c = document.createElement('canvas');
    c.width = width;
    c.height = Math.max(1, Math.round((width * canvas.height) / canvas.width));
    c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.82);
    const bin = atob(url.slice(url.indexOf(',') + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/jpeg' });
}
