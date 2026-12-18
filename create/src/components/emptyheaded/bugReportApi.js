// =============================================================================
// bugReportApi.js — Centralized Kaona OS Bug Report Relay Client (Pure JS)
// Security: NEVER embed a third-party webhook URL in the client. Exclusively posts to the
// centralized Kaona OS server relay (`/api/kaona-os/bug-report` on the configured Kaona OS origin).
// =============================================================================

import { serviceUrl } from '../../config/services.js';

/** Relay address, or '' when Kaona OS is not configured for this build. */
export const bugReportEndpoint = () => serviceUrl('os', '/api/kaona-os/bug-report');
// Le studio est l'onglet Animate de Kaona Frame : même identifiant que l'application hôte.
export const BUG_REPORT_APP_NAME = 'kaona-frame';
export const BUG_REPORT_APP_VERSION = (typeof window !== 'undefined' && window.kaonaCreateDesktop?.version)
    ? String(window.kaonaCreateDesktop.version)
    : '1.11.0';
export const BUG_REPORT_CATEGORIES = ['bug', 'crash', 'ui', 'performance', 'other'];

/**
 * Dans l'application de bureau, l'onglet Animate a une CSP sans accès au relais (src-tauri/animate-csp.json)
 * et le pont ne sait pas envoyer : le formulaire renvoie vers celui de Kaona Frame.
 */
export function mustReportFromFrame(win = typeof window !== 'undefined' ? window : null) {
    const bridge = win?.kaonaCreateDesktop;
    return bridge?.embedded === true && bridge?.isDesktop === true;
}

export function validateBugReportInput({ category = 'bug', message = '', contact = '' } = {}) {
    const cleanCat = BUG_REPORT_CATEGORIES.includes(category) ? category : 'bug';
    const cleanMsg = String(message || '').trim();
    const cleanContact = String(contact || '').trim().slice(0, 160);

    if (cleanMsg.length < 8) {
        return { ok: false, reason: 'too_short', length: cleanMsg.length };
    }
    if (cleanMsg.length > 2000) {
        return { ok: false, reason: 'too_long', length: cleanMsg.length };
    }
    return {
        ok: true,
        category: cleanCat,
        message: cleanMsg,
        contact: cleanContact,
    };
}

export function buildBugReportPayload({
    category = 'bug',
    message = '',
    contact = '',
    locale = 'en',
    version = BUG_REPORT_APP_VERSION,
    platform = '',
    diagnostics = {},
} = {}) {
    const validated = validateBugReportInput({ category, message, contact });
    if (!validated.ok) return { ok: false, error: validated.reason };

    const resolvedPlatform = platform || (
        typeof window !== 'undefined' && window.kaonaCreateDesktop?.isDesktop
            ? `desktop-${navigator?.platform || 'win32'}`
            : `web-${typeof navigator !== 'undefined' ? (navigator.platform || 'browser') : 'node'}`
    );

    return {
        ok: true,
        payload: {
            app: BUG_REPORT_APP_NAME,
            version: version || BUG_REPORT_APP_VERSION,
            platform: resolvedPlatform,
            locale: locale || 'en',
            category: validated.category,
            message: validated.message,
            contact: validated.contact,
            diagnostics: diagnostics && typeof diagnostics === 'object' ? diagnostics : {},
        },
    };
}

export async function submitBugReport(input, fetchImpl = fetch) {
    const built = buildBugReportPayload(input);
    if (!built.ok) {
        throw new Error(built.error || 'invalid_bug_report');
    }
    // Application de bureau : le processus principal envoie le rapport (même relais,
    // délai maximal, taille plafonnée) ; la page n'a pas d'accès réseau direct.
    if (fetchImpl === fetch && typeof window !== 'undefined' && typeof window.kaonaCreateDesktop?.submitBugReport === 'function') {
        return window.kaonaCreateDesktop.submitBugReport(built.payload);
    }
    const endpoint = bugReportEndpoint();
    if (!endpoint) throw new Error('service_not_configured');
    const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
        },
        body: JSON.stringify(built.payload),
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return res.json().catch(() => ({ ok: true }));
}
