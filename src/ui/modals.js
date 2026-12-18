// Fenêtres modales de Kaona Darkroom :
// 1. Compte Kaona ID & Synchronisation des Presets (/v1/me/presets <-> Kaona Lens)
// 2. Export Haute Qualité (JPEG, TIFF 16-bit, TIFF 8-bit, PNG + sidecar .xmp)
// 3. Enregistrement / Renommage d'un Preset (.xmp / .cube / Kaona ID)
// 4. Création d'une Collection

import { ACCENT_PRESETS, applyAccent, normalizeAccent } from '../services/accent.js';
import { bindPairingInput, formatPairingCode } from '../services/pairing-code.js';
import { recipeSummary, developSettingsToRecipe } from '../models/recipe.js';
import { iconSvg } from './icons.js';
import { fetchFrameUpdate } from '../services/update-check.js';
import { serviceHost, serviceUrl } from '../config/services.js';
import { defaultKaonaApiUrl } from '../kaona-client/index.js';
import { enhanceGlassSelects, enhanceToggles, rippleTheme } from '../services/kaona-kit-bridge.js';
import {
    SYNC_SCOPES,
    BANDWIDTH_MODES,
    estimateSyncBandwidth,
} from '../services/immich-sync.js';
import {
    encodeKaonaRecipeUri,
    decodeKaonaRecipeUri,
    renderQrCodeSvg,
} from '../services/qr-recipe.js';
import {
    SUPPORTED_LANGUAGES,
    getLanguagePreference,
    setLanguagePreference,
    getCurrentLanguage,
    getDetectedOsLanguage,
    getLanguageMeta,
    t,
    localizeDomTree,
} from '../services/i18n.js';
import {
    PRINT_PAPER_SIZES,
    computePrintLayoutCells,
    buildSlideshowTimeline,
    evaluateSlideshowFrameAt,
    groupPhotosByPeople,
} from '../services/develop-pro-modules.js';
import {
    refineSelectionEdgeMattingRgba,
    decontaminateEdgeColorsRgba,
    renderSelectAndMaskPreviewRgba,
    segmentObjectAtPointOrPrompt,
} from '../studio/studio-pro-tools.js';
import {
    isLegacyFreeTransformEnabled,
    setLegacyFreeTransformEnabled,
} from '../studio/pro-studio-foundation.js';
import {
    BATCH_RENAME_PRESETS,
    formatBatchRenamePlan,
    shiftCaptureTimestamps,
} from '../services/pro-catalog-hdr.js';
import {
    defaultDevelopSettings,
    applyRawFilterToRgba,
} from '../render/gpu-pipeline.js';
import {
    getUiScale,
    applyUiScale,
} from './unified-menubar.js';
import {
    markInputInvalid,
    mountSoundSettings,
} from '../services/kaona-kit-bridge.js';

// Le bloc « Interface sounds » ouvert dans les préférences (détruit avant d'en monter un autre).
let soundSettingsBlock = null;

/**
 * Vrai dans le paquet MSIX (Microsoft Store) : le Store installe les mises à jour,
 * donc ni vérification ni téléchargement par l'updater intégré (le natif refuse aussi).
 */
export function isStoreManagedPlatform(state) {
    return state?.platform?.kind === 'tauri' && state?.platform?.distribution === 'msix';
}

/** Formats que la commande native `download_and_launch_update` sait lancer. */
const UPDATE_NATIVE_INSTALLER_RE = /\.(exe|msi|dmg|pkg|deb|appimage)$/i;

/**
 * Renvoie l'URL analysée d'un paquet de mise à jour si elle appartient au canal officiel
 * (mêmes règles que `trusted_update_url` dans `src-tauri/src/files.rs`), sinon `null`.
 */
function parseOfficialUpdatePackageUrl(raw) {
    let url;
    try {
        url = new URL(String(raw || '').trim());
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const updateHost = serviceHost('api');
    if (!updateHost || url.host !== updateHost) return null;
    if (!url.pathname.startsWith('/v1/updates/darkroom/files/') || url.pathname.includes('..')) return null;
    return url;
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// Appelé quand la fenêtre ouverte disparaît (croix, fond, ou remplacée par une autre).
let activeModalDismiss = null;

export function closeActiveModal() {
    const existing = document.getElementById('darkroom-modal-backdrop');
    if (existing) existing.remove();
    const dismiss = activeModalDismiss;
    activeModalDismiss = null;
    dismiss?.();
}

function mountModal(innerHtml) {
    closeActiveModal();
    const backdrop = document.createElement('div');
    backdrop.id = 'darkroom-modal-backdrop';
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = innerHtml;
    backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeActiveModal();
    });
    localizeDomTree(backdrop, getCurrentLanguage());
    document.body.appendChild(backdrop);
    return backdrop;
}

/**
 * Bloc « Se connecter avec le navigateur ». Le code à 8 caractères reste affiché pendant
 * toute l'attente : c'est lui que l'utilisateur compare avec la page, ou tape à la main sans navigateur.
 * Textes déjà traduits (`t`) : le bloc échappe à la traduction automatique des phrases françaises.
 */
export function renderBrowserSignInHtml(bs) {
    const page = bs.page || serviceHost('site');
    const errorKey = bs.error ? `kaonaId.browser.error.${bs.error}` : '';
    let body;
    if (bs.waiting && bs.code) {
        const hint = bs.browserOpened === false
            ? t('kaonaId.browser.noBrowser', { page })
            : t('kaonaId.browser.codeHint', { page });
        body = `
            <div class="k-browser-signin__code" aria-live="polite">
                <span class="k-browser-signin__digits" id="kaona-browser-code">${escapeHtml(bs.code)}</span>
                <span class="k-browser-signin__wait"><span class="k-browser-signin__spinner" aria-hidden="true"></span>${escapeHtml(t('kaonaId.browser.waiting'))}</span>
            </div>
            <div class="k-browser-signin__hint">${escapeHtml(hint)}</div>
            <div class="k-browser-signin__actions">
                <button type="button" class="btn-subtle" id="kaona-browser-reopen-btn">${iconSvg('globe', { size: 13 })}<span>${escapeHtml(t('kaonaId.browser.reopen'))}</span></button>
                <button type="button" class="btn-subtle" id="kaona-browser-cancel-btn">${escapeHtml(t('kaonaId.browser.cancel'))}</button>
            </div>`;
    } else if (bs.waiting) {
        body = `
            <div class="k-browser-signin__wait"><span class="k-browser-signin__spinner" aria-hidden="true"></span>${escapeHtml(t('kaonaId.browser.waiting'))}</div>
            <div class="k-browser-signin__actions">
                <button type="button" class="btn-subtle" id="kaona-browser-cancel-btn">${escapeHtml(t('kaonaId.browser.cancel'))}</button>
            </div>`;
    } else {
        body = `
            <button type="button" class="btn-primary accent-btn k-browser-signin__start" id="kaona-browser-signin-btn">
                ${iconSvg('globe', { size: 14 })}<span>${escapeHtml(t('kaonaId.browser.title'))}</span>
            </button>`;
    }
    return `
        <div class="k-glass-section k-browser-signin" data-no-i18n="true">
            <div class="k-browser-signin__title">${escapeHtml(t('kaonaId.browser.title'))}</div>
            <div class="k-browser-signin__desc">${escapeHtml(t('kaonaId.browser.desc'))}</div>
            ${body}
            ${errorKey ? `<div class="k-browser-signin__error" role="alert">${iconSvg('warning', { size: 13 })}<span>${escapeHtml(t(errorKey))}</span></div>` : ''}
        </div>
        <div class="k-browser-signin__or" data-no-i18n="true"><span>${escapeHtml(t('kaonaId.orEmail'))}</span></div>`;
}

/**
 * « Appairage rapide » : un code à approuver depuis un autre appareil, sans ouvrir de navigateur. Même
 * moteur que la connexion par le navigateur (`browser-sign-in.js`) : le `pollToken` reste hors de
 * l'interface et une session arrivée après l'annulation est fermée côté serveur.
 */
export function renderPairingHtml(ps) {
    const errorKey = ps.error ? `kaonaId.browser.error.${ps.error}` : '';
    return `
        <div data-no-i18n="true">
            ${ps.waiting && ps.code ? `
                <div style="margin-top:10px;padding:10px 14px;border-radius:10px;background:rgba(255,255,255,0.04);border:1px solid var(--border-subtle);display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <span id="kaona-pairing-code" style="font-family:var(--font-mono);font-size:20px;font-weight:700;letter-spacing:0.18em;color:var(--accent);">${escapeHtml(ps.code)}</span>
                    <span style="font-size:11px;color:var(--text-secondary);" aria-live="polite">${escapeHtml(t('kaonaId.browser.waiting'))}</span>
                </div>
            ` : ''}
            ${ps.waiting ? `
                <div class="k-browser-signin__actions"><button type="button" class="btn-subtle" id="kaona-cancel-pairing-btn">${escapeHtml(t('kaonaId.browser.cancel'))}</button></div>
            ` : ''}
            ${errorKey ? `<div class="k-browser-signin__error" role="alert">${iconSvg('warning', { size: 13 })}<span>${escapeHtml(t(errorKey))}</span></div>` : ''}
        </div>`;
}

/** Ce que le serveur dit de la demande à approuver (`/device-code/lookup`) : pays et réseau. */
export function renderApproveOriginHtml(info) {
    const lines = [];
    const code = String(info?.requesterCountry || '');
    if (/^[A-Z]{2}$/.test(code)) {
        let country = code;
        try { country = new Intl.DisplayNames([getCurrentLanguage()], { type: 'region' }).of(code) || code; } catch { /* le code suffit */ }
        lines.push({ text: t('kaonaId.approve.country', { country }), warn: false });
    }
    if (info?.sameCountry === false) lines.push({ text: t('kaonaId.approve.otherCountry'), warn: true });
    if (info?.sameNetwork === false) lines.push({ text: t('kaonaId.approve.otherNetwork'), warn: true });
    if (!lines.length) return '';
    return `<div data-no-i18n="true" style="margin-top:6px;font-size:11px;">${lines.map((l) => `<div style="color:${l.warn ? '#fbbf24' : 'var(--text-secondary)'};"${l.warn ? ' role="alert"' : ''}>${escapeHtml(l.text)}</div>`).join('')}</div>`;
}

/**
 * Modale Compte Kaona ID + Synchronisation Multi-Appareils Kaona Connect (PC ↔ MacBook ↔ iPhone Kaona Lens).
 */
export function openKaonaIdModal({
    kaonaClient,
    baseUrl = defaultKaonaApiUrl(),
    onChangeBaseUrl,
    presets = [],
    connectedDevices = [],
    currentDeviceId = 'darkroom-win',
    onRefreshDevices,
    onSendHandoffToDevice,
    onStateChanged,
    onSyncPresets,
    showToast,
    // Connexion par le navigateur : l'état vit dans main.js, la modale ne fait que l'afficher.
    browserSignIn = null,
    subscribeBrowserSignIn = null,
    // « Appairage rapide » : une seconde instance du même moteur, sans navigateur.
    pairingSignIn = null,
    locale = 'en',
}) {
    let pendingEmail = '';
    let devCodeHint = '';
    let approveStep = null; // null | 'input' | 'confirm'
    let approveCode = '';
    let approveDeviceLabel = '';
    let approveInfo = null;
    let devicesList = Array.isArray(connectedDevices) ? connectedDevices : [];

    const cancelSignIns = () => {
        browserSignIn?.cancel();
        pairingSignIn?.cancel();
    };

    // Redessine la modale à chaque étape de la connexion par le navigateur, tant qu'elle est ouverte.
    let modalEl = null;
    const unsubscribe = subscribeBrowserSignIn ? subscribeBrowserSignIn(() => {
        if (!modalEl || !modalEl.isConnected) {
            unsubscribe?.();
            return;
        }
        render();
    }) : null;

    const render = () => {
        const user = kaonaClient.me();
        const isSignedIn = kaonaClient.isSignedIn();
        const kaonaPresets = presets.filter((p) => p.category === 'kaona_id');
        const bs = browserSignIn ? browserSignIn.getState() : null;
        const ps = pairingSignIn ? pairingSignIn.getState() : null;

        // Se redessiner n'est pas fermer : l'appairage en cours continue.
        activeModalDismiss = null;
        const modal = modalEl = mountModal(`
            <div class="modal-card kaona-suite-modal" style="width:600px;max-width:95vw;">
                <div class="modal-header">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <img src="/kaona-darkroom-icon.png" alt="Kaona ID" style="width:26px;height:26px;border-radius:7px;box-shadow:0 2px 8px rgba(0,0,0,0.5);" />
                        <div>
                            <div class="modal-title">Compte Kaona ID &amp; Appareils Connectés</div>
                            <div style="font-size:11px;color:var(--text-secondary);">Synchronisation temps réel entre Kaona Frame (PC/Mac), Kaona Lens (iOS) &amp; Kaona Suite</div>
                        </div>
                    </div>
                    <button class="btn-subtle" id="modal-close-btn">✕</button>
                </div>

                <div class="modal-body" style="max-height:78vh;overflow-y:auto;gap:14px;">
                    ${isSignedIn ? `
                        <!-- Profil connecté style Kaona Suite -->
                        <div class="k-account-banner connected">
                            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
                                <div>
                                    <div style="display:flex;align-items:center;gap:8px;">
                                        <span class="k-live-dot"></span>
                                        <span style="font-weight:700;color:var(--text-primary);font-size:14px;">${escapeHtml(user.handle ? `@${user.handle}` : (user.email || 'Kaona ID'))}</span>
                                        <span class="badge-pill" style="background:rgba(52,211,153,0.16);color:#6ee7b7;border:1px solid rgba(52,211,153,0.35);">Connecté &amp; Synchronisé</span>
                                    </div>
                                    ${user.email ? `<div style="color:var(--text-secondary);font-size:11.5px;margin-top:3px;">${escapeHtml(user.email)}</div>` : ''}
                                    <div style="color:rgba(167,243,208,0.85);font-size:11px;margin-top:5px;">
                                        Tes presets, ton thème Kaona Suite et tes recettes sont partagés automatiquement sur tous tes appareils.
                                    </div>
                                </div>
                                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                                    <button class="btn-primary accent-btn" id="kaona-sync-now-btn">↻ Synchroniser (${kaonaPresets.length} presets)</button>
                                    <button class="btn-subtle" id="kaona-signout-btn">Déconnexion</button>
                                </div>
                            </div>
                        </div>

                        <!-- Liste des appareils connectés sur le même Kaona ID (Kaona Connect + Handoff) -->
                        <div class="k-glass-section">
                            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
                                <span style="font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--text-secondary);">
                                    Appareils connectés à ton Kaona ID (${devicesList.length})
                                </span>
                                <button class="btn-subtle" id="kaona-refresh-devices-btn" style="height:24px;font-size:11px;">↻ Actualiser</button>
                            </div>

                            ${devicesList.length === 0 ? `
                                <div style="font-size:11.5px;color:var(--text-muted);padding:8px 4px;">
                                    Cet ordinateur est enregistré. Ouvre Kaona Frame sur ton MacBook ou Kaona Lens sur ton iPhone pour les voir apparaître ici.
                                </div>
                            ` : `
                                <div style="display:flex;flex-direction:column;gap:7px;">
                                    ${devicesList.map((dev) => {
                                        const isSelf = dev.id === currentDeviceId;
                                        const icon = iconSvg(dev.platform === 'ios' ? 'phone' : 'monitor', { size: 16 });
                                        return `
                                            <div class="k-device-row">
                                                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                                                    <span style="display:inline-flex;color:var(--text-secondary);">${icon}</span>
                                                    <div style="min-width:0;">
                                                        <div style="font-size:12.5px;font-weight:600;color:var(--text-primary);display:flex;align-items:center;gap:6px;">
                                                            <span>${escapeHtml(dev.name || dev.id)}</span>
                                                            ${isSelf ? '<span class="badge-pill">Cet appareil</span>' : ''}
                                                            ${dev.online ? '<span style="color:#6ee7b7;font-size:10px;">● En ligne</span>' : '<span style="color:var(--text-muted);font-size:10px;">○ Récent</span>'}
                                                        </div>
                                                        <div style="font-size:11px;color:var(--text-muted);">
                                                            Facette : ${escapeHtml(dev.facet === 'layers' ? 'Atelier Calques' : (dev.facet === 'camera' ? 'Prise de vue DNG' : 'Chambre Noire'))}
                                                            ${dev.activeLook ? ` · Look : ${escapeHtml(dev.activeLook)}` : ''}
                                                        </div>
                                                    </div>
                                                </div>
                                                ${!isSelf ? `
                                                    <button class="btn-subtle accent-btn" data-handoff-device="${escapeHtml(dev.id)}" style="height:26px;font-size:11px;">
                                                        ⇢ Envoyer la recette active
                                                    </button>
                                                ` : ''}
                                            </div>
                                        `;
                                    }).join('')}
                                </div>
                            `}

                            <!-- Approuver un nouvel appareil par code à 8 caractères -->
                            <div style="border-top:1px solid var(--border-subtle);margin-top:10px;padding-top:10px;">
                                ${!kaonaClient.canApproveDevices() ? `
                                    <div data-no-i18n="true" style="font-size:11.5px;color:var(--text-secondary);">${escapeHtml(t('kaonaId.approve.appScope', { site: serviceHost('site') || 'Kaona' }))}</div>
                                ` : !approveStep ? `
                                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                                        <span style="font-size:11.5px;color:var(--text-secondary);">Connecter un autre appareil (MacBook, Web, iPhone) avec un code à 8 caractères ?</span>
                                        <button class="btn-subtle" id="kaona-start-approve-btn">Approuver un appareil…</button>
                                    </div>
                                ` : approveStep === 'input' ? `
                                    <div style="display:flex;gap:8px;align-items:center;">
                                        <input type="text" class="form-input" id="kaona-approve-code-input" value="${escapeHtml(approveCode)}" placeholder="ABCD-EFGH" maxlength="9" autocapitalize="characters" autocomplete="one-time-code" inputmode="text" spellcheck="false" style="text-transform:uppercase;font-family:var(--font-mono);" />
                                        <button class="btn-primary accent-btn" id="kaona-lookup-approve-btn">Vérifier</button>
                                        <button class="btn-subtle" id="kaona-cancel-approve-btn">Annuler</button>
                                    </div>
                                ` : `
                                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                                        <span style="font-size:12px;color:var(--text-primary);">Autoriser <strong>${escapeHtml(approveDeviceLabel)}</strong> sur ton compte Kaona ID ?</span>
                                        <div style="display:flex;gap:6px;">
                                            <button class="btn-primary accent-btn" id="kaona-confirm-approve-btn">Autoriser l’appareil</button>
                                            <button class="btn-subtle" id="kaona-cancel-approve-btn">Annuler</button>
                                        </div>
                                    </div>
                                    ${renderApproveOriginHtml(approveInfo)}
                                `}
                            </div>
                        </div>
                    ` : `
                        <!-- Non connecté : navigateur (Kaona ID), puis e-mail 6 chiffres, puis appairage 8 caractères -->
                        ${bs ? renderBrowserSignInHtml(bs) : ''}
                        <div class="k-glass-section">
                            <div style="font-size:12px;color:var(--text-primary);font-weight:600;margin-bottom:8px;">1. Connexion par code e-mail à 6 chiffres</div>
                            <div style="display:flex;gap:8px;">
                                <input type="email" class="form-input" id="kaona-email-input" value="${escapeHtml(pendingEmail || '')}" placeholder="name@example.com" />
                                <button class="btn-primary accent-btn" id="kaona-send-code-btn">Recevoir un code</button>
                            </div>
                            ${pendingEmail ? `
                                <div style="margin-top:10px;display:flex;gap:8px;align-items:center;">
                                    <input type="text" class="form-input" id="kaona-code-input" value="${escapeHtml(devCodeHint)}" placeholder="Code à 6 chiffres ${devCodeHint ? `(${devCodeHint})` : ''}" style="font-family:var(--font-mono);letter-spacing:0.15em;" />
                                    <button class="btn-primary accent-btn" id="kaona-verify-code-btn">Valider le code</button>
                                </div>
                            ` : ''}
                        </div>

                        ${ps && kaonaClient.kind === 'http' ? `
                            <div class="k-glass-section">
                                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                                    <div>
                                        <div style="font-size:12px;color:var(--text-primary);font-weight:600;">2. Appairage rapide depuis un appareil déjà connecté</div>
                                        <div style="font-size:11px;color:var(--text-secondary);margin-top:2px;">Affiche un code à 8 caractères à approuver depuis ton iPhone ou une autre app Kaona Suite.</div>
                                    </div>
                                    <button class="btn-subtle" id="kaona-start-pairing-btn">${ps.waiting ? 'Régénérer' : 'Afficher un code'}</button>
                                </div>
                                ${renderPairingHtml(ps)}
                            </div>
                        ` : ''}
                    `}

                    <!-- Serveur Kaona API -->
                    <div class="form-row">
                        <label class="form-label">Serveur Kaona ID (${defaultKaonaApiUrl() ? `<code>${escapeHtml(defaultKaonaApiUrl())}</code> par défaut — ` : ''}vider pour le bac à sable local hors-ligne)</label>
                        <div style="display:flex;gap:8px;">
                            <input type="text" class="form-input" id="kaona-api-url" value="${escapeHtml(baseUrl)}" placeholder="${escapeHtml(defaultKaonaApiUrl() || 'https://')}" />
                            <button class="btn-subtle" id="kaona-save-url-btn">Appliquer</button>
                        </div>
                    </div>
                </div>

                <div class="modal-footer">
                    <button class="btn-subtle" id="modal-done-btn">Fermer</button>
                </div>
            </div>
        `);

        // Fermer la fenêtre abandonne l'appairage rapide (son code n'est plus affiché nulle part).
        activeModalDismiss = () => pairingSignIn?.cancel();
        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-done-btn')?.addEventListener('click', closeActiveModal);

        // L'attente continue si la modale se ferme : la connexion aboutit quand même, et la modale rouverte
        // montre de nouveau le code.
        modal.querySelector('#kaona-browser-signin-btn')?.addEventListener('click', () => {
            pairingSignIn?.cancel();
            browserSignIn?.start(locale);
        });
        modal.querySelector('#kaona-browser-reopen-btn')?.addEventListener('click', () => {
            browserSignIn?.reopen();
        });
        modal.querySelector('#kaona-browser-cancel-btn')?.addEventListener('click', () => {
            browserSignIn?.cancel();
        });

        modal.querySelector('#kaona-save-url-btn')?.addEventListener('click', async () => {
            const url = modal.querySelector('#kaona-api-url').value.trim();
            if (onChangeBaseUrl) {
                await onChangeBaseUrl(url);
                showToast(url ? `Serveur Kaona ID configuré sur ${url}` : 'Mode bac à sable hors-ligne activé');
            }
        });

        modal.querySelector('#kaona-send-code-btn')?.addEventListener('click', async () => {
            const email = modal.querySelector('#kaona-email-input').value.trim();
            if (!email) return;
            pendingEmail = email;
            try {
                const res = await kaonaClient.requestMagicLink(email);
                devCodeHint = res?.devCode || '';
                showToast(devCodeHint ? `Code généré : ${devCodeHint}` : `Code envoyé par e-mail à ${email}`);
            } catch (err) {
                showToast(String(err.message || err));
            }
            render();
        });

        modal.querySelector('#kaona-verify-code-btn')?.addEventListener('click', async () => {
            const code = modal.querySelector('#kaona-code-input')?.value.trim();
            if (!code) return;
            try {
                await kaonaClient.verify({ email: pendingEmail, code });
                // Connecté par e-mail : une attente restée ouverte ne doit pas remplacer cette session.
                cancelSignIns();
                showToast(`Connecté à Kaona ID (${pendingEmail})`);
                if (onStateChanged) onStateChanged();
                if (onSyncPresets) await onSyncPresets();
                if (onRefreshDevices) devicesList = (await onRefreshDevices()) || [];
                render();
            } catch (err) {
                showToast(String(err.message || err));
            }
        });

        bindPairingInput(modal.querySelector('#kaona-approve-code-input'));

        modal.querySelector('#kaona-start-pairing-btn')?.addEventListener('click', () => {
            browserSignIn?.cancel();
            pairingSignIn?.start(locale);
        });
        modal.querySelector('#kaona-cancel-pairing-btn')?.addEventListener('click', () => {
            pairingSignIn?.cancel();
        });

        modal.querySelector('#kaona-sync-now-btn')?.addEventListener('click', async () => {
            if (onSyncPresets) {
                await onSyncPresets();
                if (onRefreshDevices) devicesList = (await onRefreshDevices()) || [];
                showToast('Presets & espace synchronisés sur tous tes appareils Kaona ID');
                render();
            }
        });

        modal.querySelector('#kaona-refresh-devices-btn')?.addEventListener('click', async () => {
            if (onRefreshDevices) {
                devicesList = (await onRefreshDevices()) || [];
                render();
            }
        });

        modal.querySelectorAll('[data-handoff-device]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const targetId = btn.dataset.handoffDevice;
                if (onSendHandoffToDevice) {
                    await onSendHandoffToDevice(targetId);
                }
            });
        });

        modal.querySelector('#kaona-start-approve-btn')?.addEventListener('click', () => {
            approveStep = 'input';
            render();
        });
        modal.querySelector('#kaona-cancel-approve-btn')?.addEventListener('click', () => {
            approveStep = null;
            approveCode = '';
            render();
        });
        modal.querySelector('#kaona-lookup-approve-btn')?.addEventListener('click', async () => {
            approveCode = formatPairingCode(modal.querySelector('#kaona-approve-code-input')?.value || '');
            if (!approveCode) return;
            try {
                const res = await kaonaClient.lookupDeviceCode(approveCode);
                approveDeviceLabel = res?.device || 'Nouvel appareil Kaona';
                approveInfo = res;
                approveStep = 'confirm';
                render();
            } catch (err) {
                showToast(String(err.message || err));
            }
        });
        modal.querySelector('#kaona-confirm-approve-btn')?.addEventListener('click', async () => {
            try {
                await kaonaClient.approveDeviceCode(approveCode);
                showToast(`Appareil « ${approveDeviceLabel} » connecté à ton compte Kaona ID`);
                approveStep = null;
                approveCode = '';
                if (onRefreshDevices) devicesList = (await onRefreshDevices()) || [];
                render();
            } catch (err) {
                if (err?.data?.code === 'app_scope') {
                    approveStep = null;
                    approveCode = '';
                    render(); // la fenêtre explique d'où approuver
                    return;
                }
                showToast(String(err.message || err));
            }
        });

        modal.querySelector('#kaona-signout-btn')?.addEventListener('click', async () => {
            cancelSignIns();
            const { revoked } = await kaonaClient.signOut();
            if (revoked) showToast('Déconnecté de Kaona ID');
            else showToast(t('kaonaId.signOutNotRevoked'), { timeout: 8000 });
            if (onStateChanged) onStateChanged();
            render();
        });
    };

    render();
}

/**
 * Modale d'enregistrement d'un Preset (Utilisateur ou synchronisé Kaona ID).
 */
export function openSavePresetModal({
    currentSettings,
    defaultName = 'Mon Preset Kaona',
    onSavePreset,
}) {
    const previewRecipe = developSettingsToRecipe(currentSettings, { name: defaultName });
    const summaryText = recipeSummary(previewRecipe);

    const modal = mountModal(`
        <div class="modal-card" style="width:430px;">
            <div class="modal-header">
                <span class="modal-title">Nouveau Preset de développement</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body">
                <div class="form-row">
                    <label class="form-label">Nom du preset</label>
                    <input type="text" class="form-input" id="preset-name-input" value="${escapeHtml(defaultName)}" autofocus />
                </div>
                <div class="form-row">
                    <label class="form-label">Emplacement & Synchronisation</label>
                    <select class="form-select" id="preset-category-select">
                        <option value="kaona_id">Presets Kaona ID (synchronisé avec Kaona Lens iOS)</option>
                        <option value="user">Presets Utilisateur (bureau local)</option>
                    </select>
                </div>
                <div class="form-row">
                    <label class="form-label">Résumé de la recette (compatible Kaona Lens)</label>
                    <div style="padding:8px 10px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:4px;font-family:var(--font-mono);font-size:11px;color:#e0a458;">
                        ${escapeHtml(summaryText)}
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary" id="modal-confirm-save-btn">Enregistrer le Preset</button>
            </div>
        </div>
    `);

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);

    const confirm = () => {
        const name = modal.querySelector('#preset-name-input').value.trim() || defaultName;
        const category = modal.querySelector('#preset-category-select').value;
        closeActiveModal();
        if (onSavePreset) onSavePreset({ name, category });
    };

    modal.querySelector('#modal-confirm-save-btn')?.addEventListener('click', confirm);
    modal.querySelector('#preset-name-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') confirm();
    });
}

/**
 * Modale de renommage d'un Preset existant.
 */
export function openRenamePresetModal({ preset, onRename }) {
    if (!preset) return;
    const modal = mountModal(`
        <div class="modal-card" style="width:380px;">
            <div class="modal-header">
                <span class="modal-title">Renommer le Preset</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body">
                <div class="form-row">
                    <label class="form-label">Nouveau nom</label>
                    <input type="text" class="form-input" id="preset-rename-input" value="${escapeHtml(preset.name)}" autofocus />
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary" id="modal-confirm-rename-btn">Renommer</button>
            </div>
        </div>
    `);

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);

    const confirm = () => {
        const nextName = modal.querySelector('#preset-rename-input')?.value.trim();
        if (!nextName) return;
        closeActiveModal();
        if (onRename) onRename(nextName);
    };

    modal.querySelector('#modal-confirm-rename-btn')?.addEventListener('click', confirm);
    modal.querySelector('#preset-rename-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') confirm();
    });
}

/**
 * Modale d'Export Haute Qualité (JPEG, TIFF 16-bit, TIFF 8-bit, PNG + sidecar .xmp).
 */
export function openExportModal({
    selectedPhotos,
    onRunExport,
    pickExportFolder = null,
}) {
    const count = selectedPhotos.length;
    if (count === 0) return;
    const canPickFolder = typeof pickExportFolder === 'function';
    const savedDest = readExportDestination();
    let customDir = ['pictures', 'desktop', 'documents'].includes(savedDest) ? '' : savedDest;

    const modal = mountModal(`
        <div class="modal-card k-export-card" style="width:480px;">
            <div class="modal-header">
                <span class="modal-title">Exporter ${count > 1 ? `${count} photos sélectionnées` : `« ${escapeHtml(selectedPhotos[0].fileName || selectedPhotos[0].filename)} »`}</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body">
                ${count > 1 ? `
                    <div class="form-row">
                        <label class="form-label">Étendue de l'export par lot (Batch)</label>
                        <select class="form-select" id="export-batch-scope">
                            <option value="all" selected>Exporter les ${count} photos sélectionnées (Lot)</option>
                            <option value="active">Exporter uniquement la photo active (« ${escapeHtml(selectedPhotos[0].fileName)} »)</option>
                        </select>
                    </div>
                ` : ''}

                <div class="form-row">
                    <label class="form-label">Format de fichier</label>
                    <select class="form-select" id="export-format-select">
                        <option value="jpeg">JPEG (sRGB 8-bit)</option>
                        <option value="ultrahdr">Ultra HDR / XDR Gain Map (.JPG ISO 21496-1 · Apple XDR & Android)</option>
                        <option value="avif">AVIF Moderne Haut Rendement (.avif)</option>
                        <option value="jxl">JPEG XL Conteneur ISO-BMFF (.jxl)</option>
                        <option value="webp">WebP Qualité Studio (.webp)</option>
                        <option value="tiff16">TIFF 16-bit non compressé (48-bit RGB Studio)</option>
                        <option value="tiff8">TIFF 8-bit non compressé (24-bit RGB)</option>
                        <option value="png">PNG sans perte</option>
                        <option value="hdr">Radiance RGBE 32-bit Float (.hdr)</option>
                        <option value="exr">OpenEXR Scanline 32-bit Float (.exr)</option>
                    </select>
                </div>

                <div class="form-row" id="export-quality-row">
                    <label class="form-label">Qualité JPEG : <span id="export-quality-val">95 %</span></label>
                    <input type="range" id="export-quality-slider" min="60" max="100" step="1" value="95" style="width:100%;" />
                </div>

                <div class="form-row" id="export-ultrahdr-row" style="display:none;">
                    <label class="form-label">Réserve lumineuse Ultra HDR / XDR : <span id="export-ultrahdr-val">+2.4 EV</span></label>
                    <input type="range" id="export-ultrahdr-slider" min="1.0" max="4.0" step="0.1" value="2.4" style="width:100%;" />
                    <div style="font-size:10.5px;color:#9da2ad;margin-top:3px;">
                        Encode un JPEG double-couche rétrocompatible SDR avec métadonnées <code>hdrgm</code> ISO 21496-1 + flux secondaire <code>MPF</code>.
                    </div>
                </div>

                <div class="form-row">
                    <label class="form-label">Redimensionnement (Bord long)</label>
                    <select class="form-select" id="export-size-select">
                        <option value="0">Taille originale (pleine définition)</option>
                        <option value="4096">4096 px (4K Ultra HD)</option>
                        <option value="2560">2560 px (Web Haute Définition)</option>
                        <option value="1920">1920 px (Full HD)</option>
                    </select>
                </div>

                ${canPickFolder ? `
                <div class="form-row">
                    <label class="form-label">Dossier de destination</label>
                    <div class="k-export-dest">
                        <select class="form-select" id="export-dest-select">
                            <option value="pictures">Images › Kaona Frame Exports</option>
                            <option value="desktop">Bureau › Kaona Frame Exports</option>
                            <option value="documents">Documents › Kaona Frame Exports</option>
                            ${customDir ? `<option value="custom">${escapeHtml(shortDirLabel(customDir))}</option>` : ''}
                        </select>
                        <button type="button" class="btn-subtle" id="export-dest-choose-btn">Choisir…</button>
                    </div>
                </div>` : ''}

                <div class="form-row k-export-checks">
                    <label class="k-export-check">
                        <input type="checkbox" id="export-xmp-checkbox" />
                        <span>Écrire un fichier <code>.xmp</code> à côté</span>
                    </label>
                    <label class="k-export-check">
                        <input type="checkbox" id="export-immich-publish-chk" />
                        <span>Publier aussi dans un album Immich</span>
                    </label>
                    <div id="export-immich-album-row" style="display:none;padding-left:24px;">
                        <input type="text" class="form-input" id="export-immich-album-input" value="Kaona Frame" placeholder="Nom de l'album Immich" />
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary" id="modal-export-confirm-btn">Exporter ${count > 1 ? `(${count})` : ''}</button>
            </div>
        </div>
    `);

    const formatSelect = modal.querySelector('#export-format-select');
    const qualityRow = modal.querySelector('#export-quality-row');
    const qualitySlider = modal.querySelector('#export-quality-slider');
    const qualityVal = modal.querySelector('#export-quality-val');
    const ultraHdrRow = modal.querySelector('#export-ultrahdr-row');
    const ultraHdrSlider = modal.querySelector('#export-ultrahdr-slider');
    const ultraHdrVal = modal.querySelector('#export-ultrahdr-val');
    const immichChk = modal.querySelector('#export-immich-publish-chk');
    const immichAlbumRow = modal.querySelector('#export-immich-album-row');

    formatSelect?.addEventListener('change', () => {
        const fmt = formatSelect.value;
        qualityRow.style.display = (fmt === 'jpeg' || fmt === 'ultrahdr') ? 'flex' : 'none';
        if (ultraHdrRow) ultraHdrRow.style.display = fmt === 'ultrahdr' ? 'flex' : 'none';
    });

    qualitySlider?.addEventListener('input', () => {
        qualityVal.textContent = `${qualitySlider.value} %`;
    });

    ultraHdrSlider?.addEventListener('input', () => {
        if (ultraHdrVal) ultraHdrVal.textContent = `+${Number(ultraHdrSlider.value).toFixed(1)} EV`;
    });

    immichChk?.addEventListener('change', () => {
        if (immichAlbumRow) immichAlbumRow.style.display = immichChk.checked ? 'block' : 'none';
    });

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);

    modal.querySelector('#modal-export-confirm-btn')?.addEventListener('click', async () => {
        const format = formatSelect.value;
        const quality = Number(qualitySlider.value) / 100;
        const ultraHdrHeadroomStops = Number(ultraHdrSlider?.value || 2.4);
        const maxEdge = Number(modal.querySelector('#export-size-select').value);
        const includeXmp = !!modal.querySelector('#export-xmp-checkbox').checked;
        const exportAllSelected = (modal.querySelector('#export-batch-scope')?.value || 'all') === 'all';
        const publishToImmich = !!immichChk?.checked;
        const immichAlbumName = modal.querySelector('#export-immich-album-input')?.value.trim() || 'Kaona Frame';
        const destSel = modal.querySelector('#export-dest-select')?.value || 'pictures';
        const outDir = destSel === 'custom' ? customDir : destSel;
        writeExportDestination(destSel === 'custom' ? customDir : destSel);
        closeActiveModal();
        if (onRunExport) {
            await onRunExport({
                format,
                quality,
                ultraHdrHeadroomStops,
                maxEdge,
                includeXmp,
                exportAllSelected,
                publishToImmich,
                immichAlbumName,
                outDir,
            });
        }
    });

    const destSelect = modal.querySelector('#export-dest-select');
    if (destSelect) destSelect.value = customDir ? 'custom' : (['pictures', 'desktop', 'documents'].includes(savedDest) ? savedDest : 'pictures');
    modal.querySelector('#export-dest-choose-btn')?.addEventListener('click', async () => {
        const picked = await pickExportFolder?.();
        if (!picked) return;
        customDir = picked;
        let opt = destSelect.querySelector('option[value="custom"]');
        if (!opt) {
            opt = document.createElement('option');
            opt.value = 'custom';
            destSelect.appendChild(opt);
        }
        opt.textContent = shortDirLabel(picked);
        destSelect.value = 'custom';
    });
}

const EXPORT_DEST_KEY = 'kaona:exportDestination';

function readExportDestination() {
    try { return localStorage.getItem(EXPORT_DEST_KEY) || 'pictures'; } catch { return 'pictures'; }
}

function writeExportDestination(value) {
    try { localStorage.setItem(EXPORT_DEST_KEY, value || 'pictures'); } catch { /* stockage indisponible */ }
}

/** « C:\Users\demo\Desktop\Rendus » → « …\Desktop\Rendus » (deux derniers dossiers). */
export function shortDirLabel(dir) {
    const parts = String(dir || '').split(/[\\/]+/).filter(Boolean);
    if (parts.length <= 2) return String(dir || '');
    const sep = String(dir).includes('\\') ? '\\' : '/';
    return `…${sep}${parts.slice(-2).join(sep)}`;
}

/**
 * Modale de création d'une Collection / Série.
 */
export function openCreateCollectionModal({ onCreate }) {
    const modal = mountModal(`
        <div class="modal-card" style="width:380px;">
            <div class="modal-header">
                <span class="modal-title">Nouvelle Collection / Série</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body">
                <div class="form-row">
                    <label class="form-label">Nom de la collection</label>
                    <input type="text" class="form-input" id="collection-name-input" value="Sélection Portfolio" autofocus />
                </div>
                <div class="form-row">
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px;">
                        <input type="checkbox" id="collection-include-selected" checked />
                        <span>Inclure les photos actuellement sélectionnées</span>
                    </label>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary" id="modal-create-btn">Créer</button>
            </div>
        </div>
    `);

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);

    const confirm = () => {
        const name = modal.querySelector('#collection-name-input').value.trim();
        const includeSelected = !!modal.querySelector('#collection-include-selected').checked;
        if (!name) return;
        closeActiveModal();
        if (onCreate) onCreate({ name, includeSelected });
    };

    modal.querySelector('#modal-create-btn')?.addEventListener('click', confirm);
    modal.querySelector('#collection-name-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') confirm();
    });
}

/**
 * Modale du Pont Hybride Mobile ↔ Bureau : Immich × Nextcloud × Kaona ID.
 */
export function openImmichBridgeModal({
    config,
    onSaveConfig,
    onRunMobileSync,
    onPickNextcloudFolder,
    showToast,
}) {
    const draft = { ...config };

    const render = () => {
        const bwStats = estimateSyncBandwidth({
            photoCount: 24,
            avgDngSizeMb: 48,
            avgProxySizeKb: 220,
            recipeTicketKb: 1.5,
            bandwidthMode: draft.bandwidthMode || 'smart_proxy',
        });

        const modal = mountModal(`
            <div class="modal-card" style="width:580px;">
                <div class="modal-header">
                    <span class="modal-title">Pont Mobile ↔ Bureau · Immich × Nextcloud × Kaona ID</span>
                    <button class="btn-subtle" id="modal-close-btn">✕</button>
                </div>
                <div class="modal-body" style="max-height:74vh;overflow:auto;">
                    <div style="background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:4px;padding:10px 12px;font-size:11px;color:#b8bcc4;line-height:1.45;">
                        <strong style="color:#e0a458;">Architecture « Zéro Double Upload » (Split-Plane Sync) :</strong><br/>
                        • <strong>Pixels lourds (DNG 50 Mo / JPEG)</strong> : gérés par <strong>Immich & Nextcloud</strong> (en Wi-Fi uniquement, sans consommer de 4G/5G).<br/>
                        • <strong>Tickets de Recettes & Tri (~1,5 Ko JSON)</strong> : synchronisés instantanément via <strong>Kaona ID</strong> (Looks <code>.cube</code>, Halation, Grain, Étoiles, Drapeaux).
                    </div>

                    <div class="form-row">
                        <label class="form-label">1. Quelles photos du téléphone synchroniser avec Kaona Frame ?</label>
                        <select class="form-select" id="immich-scope-select">
                            ${SYNC_SCOPES.map((s) => `
                                <option value="${escapeHtml(s.id)}" ${draft.syncScope === s.id ? 'selected' : ''}>
                                    ${escapeHtml(s.label)}
                                </option>
                            `).join('')}
                        </select>
                        <span style="font-size:10px;color:#8e8e8e;">
                            ${escapeHtml((SYNC_SCOPES.find((s) => s.id === draft.syncScope) || SYNC_SCOPES[0]).description)}
                        </span>
                    </div>

                    <div class="form-row">
                        <label class="form-label">2. Politique d'économie de bande passante & Stockage</label>
                        <select class="form-select" id="immich-bw-select">
                            ${BANDWIDTH_MODES.map((m) => `
                                <option value="${escapeHtml(m.id)}" ${draft.bandwidthMode === m.id ? 'selected' : ''}>
                                    ${escapeHtml(m.label)}
                                </option>
                            `).join('')}
                        </select>
                        <div style="margin-top:4px;padding:7px 9px;background:rgba(48,164,108,0.10);border:1px solid rgba(48,164,108,0.32);border-radius:3px;font-size:10.5px;color:#7ee094;">
                            <strong>Simulation pour 24 photos ProRAW :</strong> ${escapeHtml(bwStats.explanation)}
                        </div>
                    </div>

                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                        <div class="form-row">
                            <label class="form-label">Serveur Immich (LAN ou HTTPS)</label>
                            <input type="text" class="form-input" id="immich-url-input" value="${escapeHtml(draft.immichUrl || '')}" placeholder="https://photos.votredomaine.fr (ou http://nas.local:2283)" />
                        </div>
                        <div class="form-row">
                            <label class="form-label">Clé API Immich (<code>x-api-key</code>)</label>
                            <input type="password" class="form-input" id="immich-key-input" value="${escapeHtml(draft.apiKey || '')}" placeholder="${draft.hasApiKey && !draft.apiKey ? 'Clé enregistrée dans le trousseau (laisser vide pour la garder)' : 'Optionnel pour la démo locale'}" autocomplete="off" />
                            ${draft.hasApiKey && !draft.apiKey ? `
                                <label class="form-label" style="display:flex;align-items:center;gap:6px;margin-top:4px;font-weight:400;">
                                    <input type="checkbox" id="immich-forget-key-chk" ${draft.forgetApiKey ? 'checked' : ''} />
                                    Oublier la clé enregistrée
                                </label>` : ''}
                        </div>
                    </div>

                    <div class="form-row">
                        <label class="form-label">Dossier local Nextcloud / NAS synchronisé (pour lecture directe des .DNG à 0 Mo cloud)</label>
                        <div style="display:flex;gap:6px;">
                            <input type="text" class="form-input" id="immich-nc-path-input" value="${escapeHtml(draft.nextcloudLocalPath || '')}" placeholder="C:\\Users\\Vous\\Nextcloud\\Photos\\Kaona Lens" />
                            <button class="btn-subtle" id="immich-pick-nc-btn">Parcourir…</button>
                        </div>
                    </div>

                    <div style="display:flex;flex-direction:column;gap:6px;margin-top:2px;">
                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#d8d8d8;">
                            <input type="checkbox" id="immich-auto-recipe-chk" ${draft.autoApplyKaonaRecipe !== false ? 'checked' : ''} />
                            <span>Appliquer automatiquement la recette Kaona Lens (Look <code>.cube</code>, Halation, Grain) à l'import</span>
                        </label>
                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#d8d8d8;">
                            <input type="checkbox" id="immich-auto-xmp-chk" ${draft.autoWriteXmpSidecar !== false ? 'checked' : ''} />
                            <span>Synchroniser automatiquement les retouches vers le fichier sidecar <code>.xmp</code> (Nextcloud temps réel)</span>
                        </label>
                    </div>
                </div>
                <div class="modal-footer" style="justify-content:space-between;">
                    <button class="btn-subtle" id="immich-save-only-btn">Enregistrer la configuration</button>
                    <div style="display:flex;gap:8px;">
                        <button class="btn-subtle" id="modal-cancel-btn">Fermer</button>
                        <button class="btn-primary accent-btn" id="immich-sync-now-btn">
                            Synchroniser Kaona Lens × Immich maintenant
                        </button>
                    </div>
                </div>
            </div>
        `);

        const readInputs = () => {
            draft.syncScope = modal.querySelector('#immich-scope-select')?.value || 'album_kaona';
            draft.bandwidthMode = modal.querySelector('#immich-bw-select')?.value || 'smart_proxy';
            draft.immichUrl = modal.querySelector('#immich-url-input')?.value.trim() || '';
            draft.apiKey = modal.querySelector('#immich-key-input')?.value.trim() || '';
            // Application de bureau : la clé enregistrée n'est jamais renvoyée à l'interface.
            draft.forgetApiKey = !!modal.querySelector('#immich-forget-key-chk')?.checked;
            draft.nextcloudLocalPath = modal.querySelector('#immich-nc-path-input')?.value.trim() || '';
            draft.autoApplyKaonaRecipe = !!modal.querySelector('#immich-auto-recipe-chk')?.checked;
            draft.autoWriteXmpSidecar = !!modal.querySelector('#immich-auto-xmp-chk')?.checked;
        };

        modal.querySelector('#immich-scope-select')?.addEventListener('change', () => {
            readInputs();
            render();
        });
        modal.querySelector('#immich-bw-select')?.addEventListener('change', () => {
            readInputs();
            render();
        });

        modal.querySelector('#immich-pick-nc-btn')?.addEventListener('click', async () => {
            readInputs();
            if (onPickNextcloudFolder) {
                const chosen = await onPickNextcloudFolder();
                if (chosen) {
                    draft.nextcloudLocalPath = chosen;
                    render();
                }
            }
        });

        modal.querySelector('#immich-save-only-btn')?.addEventListener('click', async () => {
            readInputs();
            if (onSaveConfig) await onSaveConfig(draft);
            if (showToast) showToast('Configuration Immich × Nextcloud × Kaona ID enregistrée');
        });

        modal.querySelector('#immich-sync-now-btn')?.addEventListener('click', async () => {
            readInputs();
            if (onSaveConfig) await onSaveConfig(draft);
            closeActiveModal();
            if (onRunMobileSync) await onRunMobileSync(draft);
        });

        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    };

    render();
}

/**
 * Modale d'aide-mémoire des raccourcis clavier (Ctrl+/ ou ?).
 */
export function openKeyboardShortcutsModal({ rows = null, onReset = null, onResetAll = null } = {}) {
    const shortcuts = [
        ['G', 'Module Bibliothèque — Mode Grille (Cellules étendues)'],
        ['E', 'Module Bibliothèque — Mode Loupe plein écran'],
        ['C', 'Module Bibliothèque — Mode Comparaison côte à côte (Sélectionnée | Candidate)'],
        ['N', 'Module Bibliothèque — Mode Ensemble / Survey (Mosaïque de sélection)'],
        ['D', 'Module Développement — Pipeline GPU WebGL2 60 fps'],
        ['Shift + R', 'Vue de Référence (épingler une photo modèle + Match Total Tonalité & Dominante)'],
        ['Ctrl + P', 'Impression Directe Imprimante Système & Studio Planches Contact'],
        ['F2', 'Renommage par lots sur disque (+ sidecar .xmp) avec gabarits'],
        ['Alt + F', 'Afficher / Masquer le collimateur Autofocus (AF) sur la photo'],
        ['K / M / Shift+M', 'Masques locaux empilables (+/−/∩) : Pinceau (K) / Linéaire (M) / Radial (Shift+M)'],
        ['O', 'Afficher l’incrustation Rubylith du masque local ou changer la grille de recadrage'],
        ['W', 'Pipette de Balance des Blancs Kelvin (2000–50000 K) sur un gris neutre'],
        ['R', 'Outil Recadrer et redresser l’horizon'],
        ['Y / \\', 'Basculer Avant / Après divisé (Y) ou Image originale Avant (\\)'],
        ['J', 'Afficher / Masquer l’écrêtage des Ombres (bleu) et Hautes lumières (rouge)'],
        ['I', 'Afficher / Masquer les informations EXIF, Capteur 16-bit & Look sur la photo'],
        ['Tab / F6 / F11', 'Panneaux latéraux (Tab) · Filmstrip (F6) · Plein Écran (F11)'],
        ['1 – 5 / P / X / U', 'Notes 1–5 étoiles · Retenue (P) / Rejetée (X) / Sans drapeau (U)'],
        ['Suppr / Backspace', 'Supprimer la photo (choix transparent : Catalogue seul ou Fichier disque)'],
        ['Ctrl + \'', 'Créer une Copie Virtuelle (variante sans dupliquer le fichier RAW)'],
        ['Ctrl+Shift+C / V', 'Copier / Coller tous les réglages de développement'],
        ['Ctrl + T (Atelier)', 'Transformation libre interactive 8 poignées + Perspective (Shift selon mode Hérité)'],
        ['Ctrl+R / Ctrl+; (Atelier)', 'Règles graduées px/mm/cm/% (Ctrl+R) · Repères magnétiques (Ctrl+;)'],
        ['Ctrl+Shift+A (Atelier)', 'Filtre RAW non-destructif rééditable sur n’importe quel calque'],
        ['Double-clic Texte (Atelier)', 'Édition directe du texte sur le canevas (Alt + ←/→ approche temps réel)'],
        ['H / C (Atelier)', 'Pinceau d’Historique local (H) · Outil Tranche Multi-Exports @1x/@2x/@3x (C)'],
        ['L / S / R / K (Atelier)', 'Lasso (L) · Tampon Clone (S) · Doigt Smudge (R) · Pot de peinture (K)'],
        ['Shift + F5 (Atelier)', 'Remplissage d’après le contenu (Content-Aware Inpainting sur sélection)'],
        ['Ctrl+E / ⇧⌘⌥E (Atelier)', 'Fusionner vers le bas (Ctrl+E) / Tampon des calques visibles (Stamp)'],
    ];

    const keysHtml = (keys) => (!keys || !keys.length) ? `<span class="k-shortcut-unset">${escapeHtml(t('shortcut.notSet'))}</span>` : `<span class="k-keys">${keys.map((k) => `<span class="k-key">${escapeHtml(k)}</span>`).join('')}</span>`;
    const listHtml = () => {
        const list = typeof rows === 'function' ? rows() : [];
        if (!list.length) return '';
        return `
            <div class="k-shortcut-section-title">Vos raccourcis et ceux des commandes</div>
            <div class="k-shortcut-rows">
                ${list.map((r) => `
                    <div class="k-shortcut-row">
                        <span class="k-shortcut-row-title">${escapeHtml(r.title)}</span>
                        ${keysHtml(r.keys)}
                        ${r.custom && onReset ? `<button type="button" class="k-aura k-aura--sm k-aura--ghost" data-shortcut-reset="${escapeHtml(r.id)}" title="Rétablir"><span class="k-lab">Rétablir</span></button>` : '<span></span>'}
                    </div>`).join('')}
            </div>
            <div class="k-shortcut-section-title">Aide-mémoire</div>`;
    };
    const bodyHtml = () => `
        ${listHtml()}
        <div class="k-shortcut-cheats">
            ${shortcuts.map(([key, desc]) => `
                ${keysHtml(String(key).split(/\s*\+\s*/).filter(Boolean).length > 1 && !/[\/(]/.test(key) ? String(key).split(/\s*\+\s*/) : [key])}
                <span class="k-shortcut-desc">${escapeHtml(desc)}</span>
            `).join('')}
        </div>`;

    const modal = mountModal(`
        <div class="modal-card" style="width:600px;">
            <div class="modal-header">
                <span class="modal-title">Raccourcis</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" id="shortcuts-modal-body" style="max-height:70vh;overflow:auto;">${bodyHtml()}</div>
            <div class="modal-footer">
                ${onResetAll ? '<button class="btn-subtle" id="shortcuts-reset-all-btn">Tout rétablir</button>' : ''}
                <button class="btn-primary" id="modal-done-btn">Fermer</button>
            </div>
        </div>
    `);

    const refresh = () => {
        const body = modal.querySelector('#shortcuts-modal-body');
        if (body) body.innerHTML = bodyHtml();
    };
    modal.addEventListener('click', (e) => {
        const btn = e.target.closest?.('[data-shortcut-reset]');
        if (!btn || !onReset) return;
        onReset(btn.dataset.shortcutReset);
        refresh();
    });
    modal.querySelector('#shortcuts-reset-all-btn')?.addEventListener('click', () => { onResetAll?.(); refresh(); });
    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-done-btn')?.addEventListener('click', closeActiveModal);
}

export const KAONA_DARKROOM_VERSION_INFO = {
    version: '2.4.1',
    buildDate: '2026-11-13',
    channel: 'Kaona Frame v2.3 Release (Compositeur GPU WebGL2 · Pool Web Workers 100 MP · .PSB 64-bit & .TIFF Calques Tag 37724 · Mise à jour 1-Clic · .exe / .dmg / .deb)',
    engine: 'Tauri 2 Cross-Platform (Windows/macOS/Ubuntu) + Rawler 16-bit Sensor + WebGL2 RGBA16F Multi-Layer 60 fps + Workers Annulables & Atelier 8/16/32-bit (.PSD/.PSB/.TIFF/.EXR/.SVG/.PDF)',
    // Notes courtes : 3 à 4 puces, une idée chacune.
    highlights: [
        'Émulation film Kaona : pellicules, tirage, halation, grain, et le Labo (bain, virage, bords de pellicule)',
        'Studio Animate : modèles d’effets rangés par rubriques',
        'Mises à jour signées et liées à leur version',
        'Menus en verre dépoli et sons de la suite Kaona',
    ],
};

/**
 * Modale Settings & Mises à jour de Kaona Darkroom (Ctrl+, ou bouton ⚙ Settings)
 */
export function openSettingsModal({
    state,
    initialLaunchAtStartup = false,
    onSaveSettings,
    onLanguageChanged,
    onOpenBugReport,
    onOpenShortcuts,
    onOpenImmichModal,
    onOpenKaonaIdModal,
    onRestoreSamplePhotos,
    showToast,
    // Fenêtre (Rust, window-behavior.json) : null hors application de bureau.
    initialWindowBehavior = null,
    // Rôle d'administrateur (`/v1/auth/me`) et « Aperçu utilisateur standard » (`kaona:previewNonAdmin`).
    isAdmin = false,
    // Résultat d'une vérification de mise à jour, remonté à la barre (icône à côté de Réduire).
    onUpdateStatus,
    // Apparence de la fenêtre (sombre ou clair adouci) : appliquée et mémorisée dès le choix.
    onAppearanceChange,
    // Couleur d'accent (indépendante du thème) : appliquée et mémorisée dès le choix.
    onAccentChange,
    initialUpdateStatus = null,
}) {
    let checkingUpdate = false;
    let updateStatus = initialUpdateStatus;

    const draft = {
        languagePref: getLanguagePreference(),
        uiTheme: state?.uiTheme || 'aura',
        livingCover: state?.livingCover === true,
        reduceMotion: state?.reduceMotion === true,
        immichBridge: state?.immichBridgeEnabled === true,
        launchAtStartup: Boolean(initialLaunchAtStartup),
        canvasMatte: state?.canvasMatte || 'dark',
        uiScale: getUiScale(),
        pressureCurveMode: state?.studio?.pressureCurveMode || 'linear',
        showLoupeInfo: state?.showLoupeInfo !== false,
        autoWriteXmpSidecar: state?.immichConfig?.autoWriteXmpSidecar !== false,
        autoApplyKaonaRecipe: state?.immichConfig?.autoApplyKaonaRecipe !== false,
        legacyFreeTransform: isLegacyFreeTransformEnabled(),
        kaonaBaseUrl: state?.kaonaBaseUrl ?? defaultKaonaApiUrl(),
        startMinimized: Boolean(initialWindowBehavior?.startMinimized),
        closeToTray: Boolean(initialWindowBehavior?.closeToTray),
        hideDockWhenMinimized: Boolean(initialWindowBehavior?.hideDockWhenMinimized),
        previewNonAdmin: state?.previewNonAdmin === true,
    };

    const render = () => {
        const activeLang = getCurrentLanguage();
        const detectedOsLang = getDetectedOsLanguage();
        const detectedMeta = getLanguageMeta(detectedOsLang);
        const bugLabel = t('bug.button', {}, activeLang);
        const osLabel = state?.platform?.os === 'macos'
            ? 'macOS Apple Silicon (arm64)'
            : (state?.platform?.os === 'linux' ? 'Linux x64' : 'Windows Desktop (x64)'); // la version de Windows n'est pas connue : pas de « 11 » affiché sous Windows 10
        // Paquet MSIX (Microsoft Store) : le Store fait les mises à jour, l'updater intégré est coupé.
        const storeManaged = isStoreManagedPlatform(state);

        const modal = mountModal(`
            <div class="modal-card" style="width:620px;max-width:95vw;">
                <div class="modal-header">
                    <div style="display:flex;align-items:center;gap:9px;">
                        <img src="/kaona-darkroom-icon.png" alt="Kaona Frame" style="width:22px;height:22px;border-radius:5px;box-shadow:0 2px 6px rgba(0,0,0,0.45);" />
                        <span class="modal-title">Settings — Préférences & Mises à jour Kaona Frame</span>
                    </div>
                    <div style="display:flex;align-items:center;gap:8px;">
                        <button
                            type="button"
                            class="k-settings-bug-btn"
                            id="open-bug-report-btn"
                            data-no-i18n="true"
                            aria-label="${escapeHtml(bugLabel)}"
                            title="${escapeHtml(bugLabel)}"
                        >
                            <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                                <rect x="4.3" y="3.6" width="5.4" height="7.6" rx="2.7" stroke="currentColor" stroke-width="1.2" />
                                <path d="M7 3.6V1.8M5.4 1.8h3.2M2.1 4.2l2.2 1.2M11.9 4.2l-2.2 1.2M1.8 7.4h2.5M9.7 7.4h2.5M2.1 10.6l2.2-1.2M11.9 10.6l-2.2-1.2" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" />
                            </svg>
                            <span>${escapeHtml(bugLabel)}</span>
                        </button>
                        <button class="btn-subtle" id="modal-close-btn">✕</button>
                    </div>
                </div>

                <div class="modal-body" style="max-height:76vh;overflow-y:auto;gap:14px;">
                    <!-- Carte Version & Mise à jour (style Kaona Speech) -->
                    <div style="padding:13px 14px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:6px;display:flex;flex-direction:column;gap:10px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;">
                            <div style="display:flex;align-items:center;gap:12px;">
                                <img src="/kaona-darkroom-icon.png" alt="Kaona Frame Aura" style="width:46px;height:46px;border-radius:10px;box-shadow:0 4px 14px rgba(0,0,0,0.55);" />
                                <div>
                                    <div style="display:flex;align-items:center;gap:8px;">
                                        <span style="font-size:14px;font-weight:700;color:#f0f0f0;">Kaona Frame</span>
                                        <span class="badge-pill" style="background:rgba(70,167,88,0.18);color:#65db7f;border:1px solid rgba(70,167,88,0.4);font-family:var(--font-mono);">
                                            v${escapeHtml(KAONA_DARKROOM_VERSION_INFO.version)}
                                        </span>
                                        <span class="badge-pill" style="background:var(--kg-hover,rgba(255,255,255,0.06));color:var(--kg-muted,#bcbcbc);">
                                            Build ${escapeHtml(KAONA_DARKROOM_VERSION_INFO.buildDate)}
                                        </span>
                                    </div>
                                    <div style="font-size:11px;color:#9a9e9b;margin-top:3px;">
                                        ${escapeHtml(osLabel)} · ${escapeHtml(KAONA_DARKROOM_VERSION_INFO.engine)}
                                    </div>
                                </div>
                            </div>

                            ${storeManaged ? `
                                <div id="settings-store-managed-note" style="font-size:11.5px;color:#bcbcbc;max-width:240px;text-align:end;">Mises à jour installées par le Microsoft Store</div>
                            ` : `
                            <button class="btn-primary accent-btn" id="settings-check-update-btn" ${checkingUpdate ? 'disabled' : ''} style="height:30px;padding:0 12px;font-size:11.5px;display:flex;align-items:center;gap:6px;">
                                <span style="display:inline-block;${checkingUpdate ? 'animation:spin 0.9s linear infinite;' : ''}">↻</span>
                                <span>${checkingUpdate ? 'Vérification en cours…' : `v${KAONA_DARKROOM_VERSION_INFO.version} — Rechercher une mise à jour`}</span>
                            </button>
                            `}
                        </div>

                        ${updateStatus ? `
                            <div id="settings-update-banner" style="padding:10px 12px;background:${updateStatus.upToDate ? 'rgba(48,164,108,0.12)' : 'rgba(224,164,88,0.14)'};border:1px solid ${updateStatus.upToDate ? 'rgba(48,164,108,0.42)' : 'rgba(224,164,88,0.48)'};border-radius:5px;font-size:11.5px;color:${updateStatus.upToDate ? '#8ce8a0' : '#f4c67a'};line-height:1.45;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                                <div>
                                    <div style="font-weight:700;margin-bottom:3px;">
                                        <span style="display:inline-flex;vertical-align:-2px;margin-inline-end:4px;">${iconSvg(updateStatus.upToDate ? 'check' : 'download', { size: 13 })}</span>${escapeHtml(updateStatus.message)}
                                    </div>
                                    <div style="font-size:10.5px;color:${updateStatus.upToDate ? '#b8dec0' : '#e5d0ad'};">
                                        Dernière vérification : ${escapeHtml(updateStatus.checkedAt)}${serviceHost('api') ? ` · Serveur : ${escapeHtml(serviceHost('api'))}` : ''}
                                    </div>
                                </div>
                                ${updateStatus.downloadUrl && !updateStatus.upToDate ? `
                                    <button type="button" id="settings-install-update-btn" class="btn-primary accent-btn" style="height:28px;padding:0 11px;display:inline-flex;align-items:center;gap:5px;font-size:11px;cursor:pointer;">
                                        ${iconSvg('download', { size: 13 })} Télécharger et installer v${escapeHtml(updateStatus.latestVersion)}
                                    </button>
                                ` : ''}
                            </div>
                        ` : ''}

                        <div style="border-top:1px solid #282e2b;padding-top:8px;">
                            <div style="font-size:10.5px;font-weight:600;color:#b5b5b5;margin-bottom:5px;text-transform:uppercase;letter-spacing:0.04em;">
                                Nouveautés incluses dans cette version (v${escapeHtml(KAONA_DARKROOM_VERSION_INFO.version)}) :
                            </div>
                            <ul style="margin:0;padding-left:16px;font-size:11px;color:#c8c8c8;line-height:1.55;">
                                ${KAONA_DARKROOM_VERSION_INFO.highlights.slice(0, 4).map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
                            </ul>
                        </div>
                    </div>

                    <!-- Sélecteur Multi-Langues & Détection Automatique OS (11 langues, Défaut = English) -->
                    <div class="k-settings-lang" style="padding:11px 13px;background:rgba(var(--k-accent-rgb),0.06);border:1px solid rgba(var(--k-accent-rgb),0.28);border-radius:6px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;" data-no-i18n="true">
                        <div style="flex:1;min-width:220px;">
                            <div style="font-size:12px;font-weight:700;color:var(--accent);display:flex;align-items:center;gap:6px;">
                                <span style="display:inline-flex;">${iconSvg('globe', { size: 14 })}</span>
                                <span>${escapeHtml(t('settings.language.section', {}, activeLang))}</span>
                            </div>
                            <div style="font-size:11px;color:#b8bcc6;margin-top:2px;">
                                ${escapeHtml(t('settings.language.desc', {}, activeLang))}
                            </div>
                        </div>
                        <select class="form-select" id="settings-language-select" style="width:250px;font-weight:600;">
                            <option value="auto" ${draft.languagePref === 'auto' ? 'selected' : ''}>
                                ${escapeHtml(t('settings.language.auto', { detected: `${detectedMeta.flag} ${detectedMeta.nativeName}` }, activeLang))}
                            </option>
                            ${SUPPORTED_LANGUAGES.map((l) => `
                                <option value="${escapeHtml(l.code)}" ${draft.languagePref === l.code ? 'selected' : ''}>
                                    ${l.flag} ${escapeHtml(l.nativeName)}${l.code === 'en' ? ' (Default)' : ` — ${escapeHtml(l.englishName)}`}
                                </option>
                            `).join('')}
                        </select>
                    </div>

                    <!-- Préférences d'Interface Kaona Suite & Espace de travail -->
                    <div class="k-settings-appearance" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-top:8px;padding-top:16px;border-top:1px solid rgba(255,255,255,0.07);">
                        <div class="form-row">
                            <label class="form-label" data-no-i18n="true" for="settings-appearance-select">${escapeHtml(t('shell.appearance', {}, activeLang))}</label>
                            <select class="form-select" id="settings-appearance-select" data-no-i18n="true" title="${escapeHtml(t('shell.appearance.hint', {}, activeLang))}">
                                <option value="dark" ${(state?.appearance || 'dark') !== 'light' ? 'selected' : ''}>${escapeHtml(t('shell.appearance.dark', {}, activeLang))}</option>
                                <option value="light" ${state?.appearance === 'light' ? 'selected' : ''}>${escapeHtml(t('shell.appearance.light', {}, activeLang))}</option>
                            </select>
                        </div>

                        <div class="form-row">
                            <label class="form-label">Thème Visuel Kaona Suite</label>
                            <select class="form-select" id="settings-theme-select">
                                <option value="aura" ${draft.uiTheme === 'aura' ? 'selected' : ''}>Graphite Marianne (Défaut)</option>
                                <option value="gold" ${draft.uiTheme === 'gold' ? 'selected' : ''}>Or Kaona</option>
                                <option value="obsidian" ${draft.uiTheme === 'obsidian' ? 'selected' : ''}>Obsidienne bleu nuit</option>
                                <option value="violet" ${draft.uiTheme === 'violet' ? 'selected' : ''}>Nébuleuse violette</option>
                                <option value="oled" ${draft.uiTheme === 'oled' ? 'selected' : ''}>Noir OLED pur</option>
                                <option value="neutral" ${draft.uiTheme === 'neutral' ? 'selected' : ''}>Gris neutre calibré photo</option>
                            </select>
                        </div>

                        <div class="form-row">
                            <label class="form-label">Fond du Canevas Photo</label>
                            <select class="form-select" id="settings-matte-select">
                                <option value="dark" ${draft.canvasMatte === 'dark' ? 'selected' : ''}>Obsidienne profonde</option>
                                <option value="black" ${draft.canvasMatte === 'black' ? 'selected' : ''}>Noir OLED Pur (#050608)</option>
                                <option value="medium" ${draft.canvasMatte === 'medium' ? 'selected' : ''}>Gris étalonné 18% (#2c2e35)</option>
                            </select>
                        </div>

                        <div class="form-row">
                            <label class="form-label">Serveur Kaona ID</label>
                            <input type="text" class="form-input" id="settings-kaona-url-input" value="${escapeHtml(draft.kaonaBaseUrl)}" placeholder="${escapeHtml(defaultKaonaApiUrl() || 'https://')}" />
                        </div>

                        <div class="form-row">
                            <label class="form-label">Échelle de l’interface HiDPI (75–200 %)</label>
                            <select class="form-select" id="settings-ui-scale-select">
                                ${[75, 90, 100, 115, 125, 150, 175, 200].map((pct) => `
                                    <option value="${pct}" ${Number(draft.uiScale) === pct ? 'selected' : ''}>${pct} %${pct === 100 ? ' (Défaut)' : ''}</option>
                                `).join('')}
                            </select>
                        </div>

                        <div class="form-row" style="grid-column: 1 / -1;" data-no-i18n="true">
                            <label class="form-label">${escapeHtml(t('settings.accent', {}, activeLang))}</label>
                            <div class="k-accent-row" id="settings-accent-row" role="radiogroup" aria-label="${escapeHtml(t('settings.accent', {}, activeLang))}">
                                <button type="button" class="k-accent-dot k-accent-dot--theme" data-accent="" role="radio" aria-checked="${state?.accent ? 'false' : 'true'}" title="${escapeHtml(t('settings.accent', {}, activeLang))}" style="--dot:#5b7cf0;"></button>
                                ${ACCENT_PRESETS.map((a) => `<button type="button" class="k-accent-dot" data-accent="${a.color}" role="radio" aria-checked="${state?.accent === a.color ? 'true' : 'false'}" title="${escapeHtml(a.label)}" style="--dot:${a.color};"></button>`).join('')}
                            </div>
                        </div>

                        <div class="form-row" style="grid-column: span 2;">
                            <label class="form-label">Courbe de pression Stylet / Tablette (Atelier Calques)</label>
                            <select class="form-select" id="settings-pressure-curve-select">
                                <option value="linear" ${draft.pressureCurveMode === 'linear' ? 'selected' : ''}>Linéaire proportionnelle (1:1 — Défaut)</option>
                                <option value="soft" ${draft.pressureCurveMode === 'soft' ? 'selected' : ''}>Souple / Légère (trait réactif dès l’effleurement)</option>
                                <option value="firm" ${draft.pressureCurveMode === 'firm' ? 'selected' : ''}>Ferme / Appuyée (contrôle fin des basses pressions)</option>
                                <option value="s-curve" ${draft.pressureCurveMode === 's-curve' ? 'selected' : ''}>Courbe en S (transition douce + pleins marqués)</option>
                            </select>
                        </div>
                    </div>

                    <!-- Démarrage : lancement automatique et comportement de la fenêtre -->
                    <div class="k-settings-group k-settings-startup" data-no-i18n="true">
                        <div class="k-settings-section-title">${iconSvg('gear', { size: 13 })}<span>${escapeHtml(t('settings.startup', {}, activeLang))}</span></div>
                        <label class="k-settings-toggle-row">
                            <input type="checkbox" id="settings-launch-startup-chk" ${draft.launchAtStartup ? 'checked' : ''} ${storeManaged ? 'disabled title="Version Microsoft Store : Paramètres Windows > Applications > Démarrage"' : ''} />
                            <span>${escapeHtml(t('settings.launchAtStartup', {}, activeLang))}</span>
                        </label>
                        ${initialWindowBehavior ? renderWindowBehaviorHtml(draft, state?.platform?.os === 'macos', activeLang) : ''}
                    </div>

                    <!-- Synchronisation, apparence & fichiers sidecar -->
                    <div class="k-settings-group">
                        <div class="k-settings-section-title">
                            <span>Système, Apparence & Fichiers Sidecar (.XMP / Nextcloud / Kaona Lens)</span>
                        </div>

                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#e4e6ee;" data-no-i18n="true">
                            <input type="checkbox" id="settings-living-cover-chk" ${draft.livingCover ? 'checked' : ''} />
                            <span>${escapeHtml(t('settings.livingCover', {}, activeLang))}</span>
                        </label>

                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#e4e6ee;" data-no-i18n="true">
                            <input type="checkbox" id="settings-reduce-motion-chk" ${draft.reduceMotion ? 'checked' : ''} />
                            <span>${escapeHtml(t('settings.reduceMotion', {}, activeLang))}</span>
                        </label>

                        <div id="settings-sounds-host" class="k-settings-sounds" data-no-i18n="true"></div>

                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#e4e6ee;" data-no-i18n="true">
                            <input type="checkbox" id="settings-immich-bridge-chk" ${draft.immichBridge ? 'checked' : ''} />
                            <span>${escapeHtml(t('settings.immichBridge', {}, activeLang))}</span>
                        </label>

                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#d8d8d8;">
                            <input type="checkbox" id="settings-auto-xmp-chk" ${draft.autoWriteXmpSidecar ? 'checked' : ''} />
                            <span>Écrire automatiquement chaque retouche dans le fichier sidecar <code>.xmp</code> à côté du <code>.DNG</code> (synchronisation Nextcloud temps réel)</span>
                        </label>

                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#d8d8d8;">
                            <input type="checkbox" id="settings-auto-recipe-chk" ${draft.autoApplyKaonaRecipe ? 'checked' : ''} />
                            <span>Appliquer automatiquement la recette Kaona Lens (Look <code>.cube</code>, Halation, Grain) à l’import des photos mobiles</span>
                        </label>

                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#d8d8d8;">
                            <input type="checkbox" id="settings-loupe-info-chk" ${draft.showLoupeInfo ? 'checked' : ''} />
                            <span>Afficher le cartouche d’informations EXIF & Look Kaona sur la photo (<code>I</code>)</span>
                        </label>

                        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;font-size:11.5px;color:#f0d28c;" data-no-i18n="true">
                            <input type="checkbox" id="settings-legacy-transform-chk" ${draft.legacyFreeTransform ? 'checked' : ''} />
                            <span>${escapeHtml(t('settings.legacyFreeTransform', {}, activeLang))}</span>
                        </label>
                    </div>

                    ${isAdmin ? `
                        <div class="k-settings-admin" data-no-i18n="true">
                            <div class="k-settings-admin__title">${iconSvg('shield', { size: 13 })}<span>${escapeHtml(t('settings.admin.section', {}, activeLang))}</span></div>
                            <label class="k-settings-toggle-row">
                                <input type="checkbox" id="settings-preview-non-admin-chk" ${draft.previewNonAdmin ? 'checked' : ''} />
                                <span>${escapeHtml(t('settings.previewNonAdmin', {}, activeLang))}</span>
                            </label>
                            <div class="k-settings-hint">${escapeHtml(t('settings.previewNonAdmin.desc', {}, activeLang))}</div>
                        </div>
                    ` : ''}

                    <!-- Raccourcis clavier, Ponts Cloud / Mobile & Restauration démos -->
                    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-top:2px;flex-wrap:wrap;">
                        <div style="display:flex;gap:8px;flex-wrap:wrap;">
                            ${onOpenShortcuts ? `<button class="btn-subtle" id="settings-open-shortcuts-btn" data-no-i18n="true">${iconSvg('keyboard', { size: 13 })} ${escapeHtml(t('settings.shortcuts', {}, activeLang))}</button>` : ''}
                            <button class="btn-subtle" id="settings-open-immich-btn">${iconSvg('cloud', { size: 13 })} Configurer le Pont Immich × Nextcloud…</button>
                            <button class="btn-subtle" id="settings-open-kaona-id-btn">${iconSvg('user', { size: 13 })} Compte Kaona ID…</button>
                            ${onRestoreSamplePhotos ? `<button class="btn-subtle" id="settings-restore-samples-btn" title="Réimporter les 6 images de démonstration et mires de calibration internes si vous les avez supprimées">${iconSvg('image', { size: 13 })} Restaurer les images démo</button>` : ''}
                        </div>
                        <span style="font-size:10.5px;color:#808080;font-family:var(--font-mono);">
                            Catalogue SQLite : ${escapeHtml(String(state?.photos?.length || 0))} photos
                        </span>
                    </div>
                </div>

                <div class="modal-footer" style="justify-content:space-between;">
                    <span style="font-size:10.5px;color:#858585;">Raccourci : <code>Ctrl + ,</code> (Windows) / <code>⌘ ,</code> (macOS)</span>
                    <div style="display:flex;gap:8px;">
                        <button class="btn-subtle" id="modal-cancel-btn">Fermer</button>
                        <button class="btn-primary accent-btn" id="settings-save-btn">Enregistrer les préférences</button>
                    </div>
                </div>
            </div>
        `);

        // Kit 1.1.0 : langue, thème, fond, échelle et stylet en menus de verre dépoli.
        enhanceGlassSelects(modal, '#settings-language-select, #settings-appearance-select, #settings-theme-select, #settings-matte-select, #settings-ui-scale-select, #settings-pressure-curve-select');
        // Kit 1.2.0 toggle : les cases deviennent l'interrupteur « goutte » (s2·d2) ; elles restent la source.
        enhanceToggles(modal, '#settings-living-cover-chk, #settings-reduce-motion-chk, #settings-immich-bridge-chk, #settings-launch-startup-chk:not([disabled]), #settings-auto-xmp-chk, #settings-auto-recipe-chk, #settings-loupe-info-chk, #settings-legacy-transform-chk, #settings-start-minimized-chk, #settings-close-to-tray-chk, #settings-hide-dock-chk, #settings-preview-non-admin-chk');

        // Kit 1.3.0 : « Interface sounds » puis un interrupteur par type ; agit tout de suite.
        soundSettingsBlock?.destroy?.();
        soundSettingsBlock = mountSoundSettings(modal.querySelector('#settings-sounds-host'), (key) => t(key, {}, activeLang));

        const readDraft = () => {
            draft.languagePref = modal.querySelector('#settings-language-select')?.value || 'auto';
            draft.uiTheme = modal.querySelector('#settings-theme-select')?.value || 'aura';
            draft.livingCover = !!modal.querySelector('#settings-living-cover-chk')?.checked;
            draft.reduceMotion = !!modal.querySelector('#settings-reduce-motion-chk')?.checked;
            draft.immichBridge = !!modal.querySelector('#settings-immich-bridge-chk')?.checked;
            draft.launchAtStartup = !!modal.querySelector('#settings-launch-startup-chk')?.checked;
            draft.canvasMatte = modal.querySelector('#settings-matte-select')?.value || 'dark';
            draft.uiScale = Number(modal.querySelector('#settings-ui-scale-select')?.value) || 100;
            draft.pressureCurveMode = modal.querySelector('#settings-pressure-curve-select')?.value || 'linear';
            draft.kaonaBaseUrl = modal.querySelector('#settings-kaona-url-input')?.value.trim() || '';
            draft.autoWriteXmpSidecar = !!modal.querySelector('#settings-auto-xmp-chk')?.checked;
            draft.autoApplyKaonaRecipe = !!modal.querySelector('#settings-auto-recipe-chk')?.checked;
            draft.showLoupeInfo = !!modal.querySelector('#settings-loupe-info-chk')?.checked;
            draft.legacyFreeTransform = !!modal.querySelector('#settings-legacy-transform-chk')?.checked;
            const winChk = (id, prev) => {
                const el = modal.querySelector(id);
                return el ? !!el.checked : prev;
            };
            draft.startMinimized = winChk('#settings-start-minimized-chk', draft.startMinimized);
            draft.closeToTray = winChk('#settings-close-to-tray-chk', draft.closeToTray);
            draft.hideDockWhenMinimized = winChk('#settings-hide-dock-chk', draft.hideDockWhenMinimized);
            draft.previewNonAdmin = winChk('#settings-preview-non-admin-chk', draft.previewNonAdmin);
            setLegacyFreeTransformEnabled(draft.legacyFreeTransform);
            applyUiScale(draft.uiScale);
            if (state?.studio) {
                state.studio.pressureCurveMode = draft.pressureCurveMode;
            }
        };

        modal.querySelector('#settings-appearance-select')?.addEventListener('change', (e) => {
            const next = e.target.value === 'light' ? 'light' : 'dark';
            document.documentElement.dataset.appearance = next;
            if (onAppearanceChange) onAppearanceChange(next);
        });

        modal.querySelector('#settings-accent-row')?.addEventListener('click', (e) => {
            const dot = e.target.closest?.('[data-accent]');
            if (!dot) return;
            const next = normalizeAccent(dot.dataset.accent);
            modal.querySelectorAll('#settings-accent-row [data-accent]').forEach((el) => {
                el.setAttribute('aria-checked', el === dot ? 'true' : 'false');
            });
            if (state) state.accent = next;
            if (onAccentChange) onAccentChange(next);
            else applyAccent(next);
        });

        modal.querySelector('#settings-theme-select')?.addEventListener('change', (e) => {
            draft.uiTheme = e.target.value || 'aura';
            // Kit 1.2.0 themeRipple : le nouveau fond s'ouvre en cercle depuis le menu (s3·b1) ;
            // pendant une session d'édition (Develop, Edit, Animate), l'onde plus légère.
            const html = document.documentElement;
            const before = html.dataset.theme;
            html.dataset.theme = draft.uiTheme;
            const nextBg = getComputedStyle(html).getPropertyValue('--bg-deep').trim();
            html.dataset.theme = before;
            const editing = ['develop', 'layers', 'motion'].includes(state?.module);
            rippleTheme(e.target.nextElementSibling || e.target.parentElement || e.target, () => {
                html.dataset.theme = draft.uiTheme;
            }, { color: nextBg, editing });
        });

        modal.querySelector('#open-bug-report-btn')?.addEventListener('click', () => {
            readDraft();
            closeActiveModal();
            if (onOpenBugReport) onOpenBugReport();
        });

        modal.querySelector('#settings-open-shortcuts-btn')?.addEventListener('click', () => {
            readDraft();
            closeActiveModal();
            if (onOpenShortcuts) onOpenShortcuts();
        });

        modal.querySelector('#settings-ui-scale-select')?.addEventListener('change', (e) => {
            draft.uiScale = applyUiScale(Number(e.target.value) || 100);
        });

        modal.querySelector('#settings-pressure-curve-select')?.addEventListener('change', (e) => {
            draft.pressureCurveMode = e.target.value || 'linear';
            if (state?.studio) {
                state.studio.pressureCurveMode = draft.pressureCurveMode;
            }
        });

        modal.querySelector('#settings-legacy-transform-chk')?.addEventListener('change', (e) => {
            draft.legacyFreeTransform = !!e.target.checked;
            setLegacyFreeTransformEnabled(draft.legacyFreeTransform);
        });


        modal.querySelector('#settings-kaona-url-input')?.addEventListener('blur', (e) => {
            const val = e.target.value.trim();
            if (val && !/^https?:\/\/[^/\s]+/i.test(val)) {
                markInputInvalid(e.target);
            }
        });

        modal.querySelector('#settings-language-select')?.addEventListener('change', (e) => {
            readDraft();
            const resolved = setLanguagePreference(e.target.value);
            const meta = getLanguageMeta(resolved);
            if (onLanguageChanged) onLanguageChanged(resolved);
            if (showToast) {
                showToast(t('settings.language.applied', { lang: `${meta.flag} ${meta.nativeName}` }, resolved));
            }
            render();
        });

        modal.querySelector('#settings-check-update-btn')?.addEventListener('click', async () => {
            if (checkingUpdate || isStoreManagedPlatform(state)) return;
            readDraft();
            checkingUpdate = true;
            render();

            const res = await fetchFrameUpdate({
                fetchFn: state?.platform?.fetchImpl,
                os: state?.platform?.os,
                version: KAONA_DARKROOM_VERSION_INFO.version,
            });
            const remoteVer = res.latestVersion;
            const updateAvailable = res.updateAvailable;
            const downloadUrl = res.downloadUrl;
            const remoteSha256 = res.sha256;
            const remoteNotes = res.notes;

            await new Promise((r) => setTimeout(r, 280));
            checkingUpdate = false;
            const nowStr = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            updateStatus = {
                upToDate: !updateAvailable,
                latestVersion: remoteVer,
                downloadUrl,
                sha256: remoteSha256,
                checkedAt: `${new Date().toLocaleDateString('fr-FR')} à ${nowStr}`,
                message: updateAvailable
                    ? `Nouvelle version Kaona Frame v${remoteVer} disponible ! ${remoteNotes ? `(${remoteNotes})` : ''}`
                    : `À jour · v${KAONA_DARKROOM_VERSION_INFO.version}`,
            };
            if (res.ok) onUpdateStatus?.(updateStatus);
            if (showToast) {
                showToast(
                    updateAvailable
                        ? `Mise à jour Kaona Frame v${remoteVer} disponible !`
                        : `Kaona Frame est à jour · v${KAONA_DARKROOM_VERSION_INFO.version}`
                );
            }
            render();
        });

        modal.querySelector('#settings-install-update-btn')?.addEventListener('click', async (ev) => {
            if (!updateStatus?.downloadUrl || isStoreManagedPlatform(state)) return;
            const btn = ev.currentTarget;
            btn.disabled = true;
            btn.textContent = '⏳ Téléchargement…';
            try {
                const pkgUrl = parseOfficialUpdatePackageUrl(updateStatus.downloadUrl);
                const isNativeHost = typeof window !== 'undefined' && !!(window.__TAURI_INTERNALS__ || window.__TAURI__);
                if (!pkgUrl) {
                    // URL hors du canal officiel : ni téléchargée, ni ouverte dans le navigateur.
                    showToast?.('Mise à jour : adresse de paquet hors du canal officiel — ignorée.');
                } else if (isNativeHost && state?.platform?.installUpdatePackage && UPDATE_NATIVE_INSTALLER_RE.test(pkgUrl.pathname)) {
                    if (!updateStatus.sha256) {
                        // Sans empreinte publiée, rien n'est téléchargé ni exécuté.
                        showToast?.('Mise à jour : empreinte SHA-256 absente du manifeste — installation annulée.');
                    } else {
                        await state.platform.installUpdatePackage(pkgUrl.href, updateStatus.sha256, updateStatus.latestVersion);
                        showToast?.('✓ Paquet téléchargé, empreinte SHA-256 conforme — lancement de l’installeur…');
                    }
                } else {
                    // Version Web, ou format que l'installation native ne sait pas lancer (ex. `.app.tar.gz`) :
                    // téléchargement manuel dans le navigateur, uniquement depuis le canal officiel.
                    state?.platform?.openExternal?.(pkgUrl.href);
                    showToast?.('Téléchargement de la mise à jour ouvert dans le navigateur (canal officiel).');
                }
            } catch (err) {
                // Échec de l'installation native (empreinte non conforme, réseau…) : le paquet n'est pas
                // proposé en téléchargement manuel.
                showToast?.(`Mise à jour : ${String(err?.message || err)}`);
            } finally {
                btn.disabled = false;
            }
        });

        modal.querySelector('#settings-open-immich-btn')?.addEventListener('click', () => {
            readDraft();
            closeActiveModal();
            if (onOpenImmichModal) onOpenImmichModal();
        });

        modal.querySelector('#settings-open-kaona-id-btn')?.addEventListener('click', () => {
            readDraft();
            closeActiveModal();
            if (onOpenKaonaIdModal) onOpenKaonaIdModal();
        });

        modal.querySelector('#settings-restore-samples-btn')?.addEventListener('click', async () => {
            readDraft();
            closeActiveModal();
            if (onRestoreSamplePhotos) await onRestoreSamplePhotos();
        });

        modal.querySelector('#settings-save-btn')?.addEventListener('click', async () => {
            readDraft();
            closeActiveModal();
            if (onSaveSettings) await onSaveSettings(draft);
            if (showToast) showToast('Préférences Kaona Frame enregistrées');
        });

        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    };

    render();
}

/**
 * Réglages de fenêtre (standard Kaona Suite) : démarrer réduit, fermer en arrière-plan et, sous macOS,
 * masquer du Dock quand réduite. Rangés par Rust (window-behavior.json) à l'enregistrement.
 */
function renderWindowBehaviorHtml(draft, isMac, lang) {
    const row = (id, checked, key) => `
        <label class="k-settings-toggle-row" data-no-i18n="true">
            <input type="checkbox" id="${id}" ${checked ? 'checked' : ''} />
            <span>${escapeHtml(t(key, {}, lang))}</span>
        </label>`;
    return `
        <div class="k-settings-window" data-no-i18n="true">
            ${row('settings-start-minimized-chk', draft.startMinimized, 'settings.startMinimized')}
            ${row('settings-close-to-tray-chk', draft.closeToTray, 'settings.closeToTray')}
            ${isMac ? row('settings-hide-dock-chk', draft.hideDockWhenMinimized, 'settings.hideDock') : ''}
            <div class="k-settings-hint">${escapeHtml(t('settings.window.trayHint', {}, lang))}</div>
        </div>`;
}

/**
 * Modale QR Code Kaona Recipe (Darkroom ↔ Kaona Lens iPhone)
 */
export function openQrRecipeModal({
    settings,
    name = 'Recette Kaona Frame',
    onApplyDecodedRecipe,
    showToast,
}) {
    let recipeName = name;
    let uri = encodeKaonaRecipeUri(settings || {}, recipeName);
    let qrSvg = '';
    try {
        qrSvg = renderQrCodeSvg(uri, { size: 220, margin: 3 });
    } catch (err) {
        qrSvg = `<div style="padding:20px;color:#e5484d;font-size:11px;">Erreur QR: ${escapeHtml(err.message)}</div>`;
    }

    const modal = mountModal(`
        <div class="modal-card" style="width:520px;">
            <div class="modal-header">
                <span class="modal-title">📱 Recette QR Code — Kaona Frame ↔ Kaona Lens (iOS)</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="gap:12px;">
                <div style="padding:9px 11px;background:rgba(224,164,88,0.09);border:1px solid rgba(224,164,88,0.35);border-radius:4px;font-size:11px;color:#d6d6d6;line-height:1.45;">
                    Scannez ce QR Code avec l'appareil photo de votre iPhone pour ouvrir instantanément cette recette (Look <code>.cube</code>, Tonalités, Halation, Grain, Netteté) dans <strong>Kaona Lens</strong>, ou collez un lien <code>kaona://recipe</code> ci-dessous.
                </div>

                <div style="display:grid;grid-template-columns:236px 1fr;gap:14px;align-items:center;">
                    <div id="qr-svg-box" style="display:flex;align-items:center;justify-content:center;background:#141414;padding:8px;border:1px solid #333;border-radius:6px;">
                        ${qrSvg}
                    </div>
                    <div style="display:flex;flex-direction:column;gap:8px;">
                        <div class="form-row">
                            <label class="form-label">Nom de la Recette partagée</label>
                            <input type="text" class="form-input" id="qr-recipe-name-input" value="${escapeHtml(recipeName)}" />
                        </div>
                        <div class="form-row">
                            <label class="form-label">URI Universelle <code>kaona://recipe</code></label>
                            <textarea class="form-input" id="qr-uri-output" rows="3" readonly style="font-family:var(--font-mono);font-size:10px;resize:none;">${escapeHtml(uri)}</textarea>
                        </div>
                        <button class="btn-subtle" id="qr-copy-uri-btn" style="justify-content:center;">
                            📋 Copier le lien kaona://recipe
                        </button>
                    </div>
                </div>

                <div style="border-top:1px solid #2b2b2b;padding-top:10px;display:flex;flex-direction:column;gap:6px;">
                    <label class="form-label">Importer un lien <code>kaona://recipe?...</code> depuis Kaona Lens ou un ami</label>
                    <div style="display:flex;gap:6px;">
                        <input type="text" class="form-input" id="qr-import-input" placeholder="Coller kaona://recipe?v=1&name=..." style="font-family:var(--font-mono);font-size:10.5px;" />
                        <button class="btn-primary accent-btn" id="qr-apply-btn">Appliquer</button>
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-done-btn">Fermer</button>
            </div>
        </div>
    `);

    modal.querySelector('#qr-recipe-name-input')?.addEventListener('input', (e) => {
        recipeName = e.target.value.trim() || 'Recette Kaona';
        uri = encodeKaonaRecipeUri(settings || {}, recipeName);
        const out = modal.querySelector('#qr-uri-output');
        if (out) out.value = uri;
        const box = modal.querySelector('#qr-svg-box');
        if (box) {
            try {
                box.innerHTML = renderQrCodeSvg(uri, { size: 220, margin: 3 });
            } catch {
                // ignore if too long
            }
        }
    });

    modal.querySelector('#qr-copy-uri-btn')?.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(uri);
            if (showToast) showToast('Lien kaona://recipe copié dans le presse-papiers');
        } catch {
            if (showToast) showToast(uri);
        }
    });

    modal.querySelector('#qr-apply-btn')?.addEventListener('click', () => {
        const raw = modal.querySelector('#qr-import-input')?.value.trim() || '';
        const decoded = decodeKaonaRecipeUri(raw);
        if (!decoded) {
            if (showToast) showToast('Lien kaona://recipe invalide ou non reconnu');
            return;
        }
        closeActiveModal();
        if (onApplyDecodedRecipe) onApplyDecodedRecipe(decoded);
    });

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-done-btn')?.addEventListener('click', closeActiveModal);
}

/**
 * Palette de Commandes Rapides Kaona Suite (Ctrl+K / ⌘K)
 */
export function openCommandPaletteModal({ commands = [], onRunCommand, onAssignShortcut = null, onReopen = null }) {
    let query = '';
    let activeIdx = 0;

    const modal = mountModal(`
        <div class="modal-card k-cmd-palette" style="width:560px;max-width:94vw;padding:0;overflow:hidden;">
            <div class="k-cmd-search-bar">
                <span style="color:var(--accent);font-size:15px;">⌘</span>
                <input type="text" id="k-cmd-input" class="k-cmd-input" placeholder="Tape une action, une facette, un look .cube ou un outil (ex. Atelier, Argentique, Ciel, PSD)…" autocomplete="off" />
                <span class="badge-pill">ESC</span>
            </div>
            <div id="k-cmd-results" class="k-cmd-results"></div>
            ${onAssignShortcut ? '<div class="k-cmd-foot">Clic droit sur une action : changer son raccourci clavier</div>' : ''}
        </div>
    `);

    const listEl = modal.querySelector('#k-cmd-results');
    const inputEl = modal.querySelector('#k-cmd-input');

    const getFiltered = () => {
        const q = query.trim().toLowerCase();
        if (!q) return commands;
        return commands.filter((c) => `${c.title} ${c.category || ''} ${c.keywords || ''}`.toLowerCase().includes(q));
    };

    const renderList = () => {
        const items = getFiltered();
        if (activeIdx >= items.length) activeIdx = 0;
        if (!items.length) {
            listEl.innerHTML = `<div style="padding:18px;text-align:center;color:var(--text-muted);font-size:12px;">Aucune commande trouvée pour « ${escapeHtml(query)} ».</div>`;
            return;
        }
        listEl.innerHTML = items.map((cmd, idx) => `
            <div class="k-cmd-row ${idx === activeIdx ? 'active' : ''}" data-cmd-idx="${idx}">
                <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                    <span class="k-cmd-icon">${cmd.icon || '✦'}</span>
                    <div style="min-width:0;">
                        <div class="k-cmd-title">${escapeHtml(cmd.title)}</div>
                        ${cmd.subtitle ? `<div class="k-cmd-sub">${escapeHtml(cmd.subtitle)}</div>` : ''}
                    </div>
                </div>
                ${cmd.shortcut ? `<kbd class="k-cmd-kbd">${escapeHtml(cmd.shortcut)}</kbd>` : ''}
            </div>
        `).join('');

        listEl.querySelectorAll('[data-cmd-idx]').forEach((row) => {
            row.addEventListener('click', () => {
                const item = items[Number(row.dataset.cmdIdx)];
                closeActiveModal();
                if (item && onRunCommand) onRunCommand(item);
            });
            // Clic droit : attribuer un raccourci clavier à cette action.
            row.addEventListener('contextmenu', async (ev) => {
                if (!onAssignShortcut) return;
                ev.preventDefault();
                const item = items[Number(row.dataset.cmdIdx)];
                if (!item) return;
                const changed = await onAssignShortcut(item);
                if (changed) {
                    closeActiveModal();
                    onReopen?.();
                }
                inputEl?.focus();
            });
        });
    };

    inputEl?.addEventListener('input', (e) => {
        query = e.target.value;
        activeIdx = 0;
        renderList();
    });

    inputEl?.addEventListener('keydown', (e) => {
        const items = getFiltered();
        if (e.key === 'Escape') {
            e.preventDefault();
            closeActiveModal();
        } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            activeIdx = items.length ? (activeIdx + 1) % items.length : 0;
            renderList();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            activeIdx = items.length ? (activeIdx - 1 + items.length) % items.length : 0;
            renderList();
        } else if (e.key === 'Enter' && items[activeIdx]) {
            e.preventDefault();
            const chosen = items[activeIdx];
            closeActiveModal();
            if (onRunCommand) onRunCommand(chosen);
        }
    });

    renderList();
    setTimeout(() => inputEl?.focus(), 20);
}

/**
 * Modale d'Export de Galerie Web Portfolio HTML5 Autonome (module Web)
 */
export function openWebGalleryExportModal({
    photosCount = 0,
    defaultTitle = 'Portfolio — Kaona Frame',
    defaultAuthor = '',
    onConfirmExportGallery,
}) {
    const modal = mountModal(`
        <div class="modal-card" style="width:460px;max-width:94vw;">
            <div class="modal-header">
                <span class="modal-title">🌐 Exporter une Galerie Web HTML5 Autonome</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="gap:11px;">
                <div style="font-size:11.5px;color:#b8bcc6;line-height:1.45;">
                    Génère une page portfolio <code>.html</code> unique, autonome et responsive (grille maçonnerie, visionneuse Lightbox clavier <code>←/→/Esc</code>, données EXIF et notation client) pour <strong>${photosCount}</strong> photo${photosCount > 1 ? 's' : ''}.
                </div>
                <div class="form-row">
                    <label class="form-label">Titre de la galerie</label>
                    <input type="text" class="form-input" id="web-gal-title" value="${escapeHtml(defaultTitle)}" />
                </div>
                <div class="form-row">
                    <label class="form-label">Sous-titre / Série</label>
                    <input type="text" class="form-input" id="web-gal-subtitle" value="Sélection Fine-Art · Kaona Frame" />
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                    <div class="form-row">
                        <label class="form-label">Photographe / Signature</label>
                        <input type="text" class="form-input" id="web-gal-author" value="${escapeHtml(defaultAuthor)}" />
                    </div>
                    <div class="form-row">
                        <label class="form-label">Ambiance visuelle</label>
                        <select class="form-select" id="web-gal-theme">
                            <option value="obsidian" selected>Obsidienne &amp; Or Kaona</option>
                            <option value="paper">Papier Coton Galerie (Clair)</option>
                        </select>
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary accent-btn" id="web-gal-export-btn">🌐 Générer le fichier .HTML</button>
            </div>
        </div>
    `);

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#web-gal-export-btn')?.addEventListener('click', async () => {
        const title = modal.querySelector('#web-gal-title')?.value.trim() || defaultTitle;
        const subtitle = modal.querySelector('#web-gal-subtitle')?.value.trim() || '';
        const author = modal.querySelector('#web-gal-author')?.value.trim() || defaultAuthor;
        const theme = modal.querySelector('#web-gal-theme')?.value || 'obsidian';
        closeActiveModal();
        if (onConfirmExportGallery) {
            await onConfirmExportGallery({ title, subtitle, author, theme });
        }
    });
}

/**
 * Modale « Signaler un bug / Report a Bug » (Standard Kaona Suite — Relais sécurisé vers salon privé Alert Kaonaia).
 * Envoie exclusivement en POST JSON vers le relais Kaona OS configuré (`/api/kaona-os/bug-report`).
 * Sans relais configuré, la modale n'ouvre pas : un message annonce que le service n'est pas configuré.
 */
export function openBugReportModal({
    version = KAONA_DARKROOM_VERSION_INFO.version,
    platform = 'windows-x86_64',
    locale = getCurrentLanguage(),
    diagnostics = {},
    fetchImpl = null,
    showToast,
}) {
    const lang = locale || getCurrentLanguage();
    const relayUrl = serviceUrl('os', '/api/kaona-os/bug-report');
    if (!relayUrl) {
        if (showToast) showToast(t('service.notConfigured', {}, lang));
        return;
    }
    let sending = false;
    let errorMsg = '';
    const draft = {
        category: 'bug',
        message: '',
        contact: '',
    };

    const render = () => {
        const modal = mountModal(`
            <div class="modal-card kaona-suite-modal" style="width:480px;max-width:94vw;" data-no-i18n="true">
                <div class="modal-header">
                    <div style="display:flex;align-items:center;gap:9px;">
                        <span style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:7px;background:rgba(var(--k-accent-rgb),0.12);border:1px solid rgba(var(--k-accent-rgb),0.3);color:var(--accent);">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="6" width="8" height="14" rx="4"/><path d="M19 7l-3 2M5 7l3 2M19 19l-3-2M5 19l3-2M12 6V3M9 3h6M4 13h4M16 13h4"/></svg>
                        </span>
                        <div>
                            <div class="modal-title">${escapeHtml(t('bug.modal.title', {}, lang))}</div>
                            <div style="font-size:10.5px;color:var(--text-secondary);">Kaona Frame v${escapeHtml(version)} · ${escapeHtml(platform)}</div>
                        </div>
                    </div>
                    <button class="btn-subtle" id="modal-close-btn">✕</button>
                </div>

                <div class="modal-body" style="gap:12px;">
                    <div style="font-size:11.5px;color:var(--text-secondary);line-height:1.45;">
                        ${escapeHtml(t('bug.modal.subtitle', {}, lang))}
                    </div>

                    <div class="form-row">
                        <label class="form-label">${escapeHtml(t('bug.modal.category', {}, lang))}</label>
                        <select class="form-select" id="bug-category-select">
                            <option value="bug" ${draft.category === 'bug' ? 'selected' : ''}>${escapeHtml(t('bug.cat.bug', {}, lang))}</option>
                            <option value="crash" ${draft.category === 'crash' ? 'selected' : ''}>${escapeHtml(t('bug.cat.crash', {}, lang))}</option>
                            <option value="ui" ${draft.category === 'ui' ? 'selected' : ''}>${escapeHtml(t('bug.cat.ui', {}, lang))}</option>
                            <option value="performance" ${draft.category === 'performance' ? 'selected' : ''}>${escapeHtml(t('bug.cat.performance', {}, lang))}</option>
                            <option value="other" ${draft.category === 'other' ? 'selected' : ''}>${escapeHtml(t('bug.cat.other', {}, lang))}</option>
                        </select>
                    </div>

                    <div class="form-row">
                        <label class="form-label">${escapeHtml(t('bug.modal.message', {}, lang))}</label>
                        <textarea class="form-input" id="bug-message-input" rows="5" minlength="8" maxlength="2000" placeholder="${escapeHtml(t('bug.modal.placeholder', {}, lang))}" style="resize:vertical;line-height:1.45;">${escapeHtml(draft.message)}</textarea>
                    </div>

                    <div class="form-row">
                        <label class="form-label">${escapeHtml(t('bug.modal.contact', {}, lang))}</label>
                        <input type="text" class="form-input" id="bug-contact-input" maxlength="160" value="${escapeHtml(draft.contact)}" placeholder="${escapeHtml(t('bug.modal.contactPlaceholder', {}, lang))}" />
                    </div>

                    ${errorMsg ? `
                        <div style="padding:8px 10px;border-radius:6px;background:rgba(229,72,77,0.14);border:1px solid rgba(229,72,77,0.42);color:#ff9ea2;font-size:11.5px;">
                            ${escapeHtml(errorMsg)}
                        </div>
                    ` : ''}
                </div>

                <div class="modal-footer">
                    <button class="btn-subtle" id="modal-cancel-btn" ${sending ? 'disabled' : ''}>${escapeHtml(t('bug.modal.cancel', {}, lang))}</button>
                    <button class="btn-primary accent-btn" id="bug-submit-btn" ${sending ? 'disabled' : ''}>
                        ${escapeHtml(sending ? t('bug.modal.sending', {}, lang) : t('bug.modal.send', {}, lang))}
                    </button>
                </div>
            </div>
        `);

        const syncDraft = () => {
            draft.category = modal.querySelector('#bug-category-select')?.value || 'bug';
            draft.message = modal.querySelector('#bug-message-input')?.value || '';
            draft.contact = modal.querySelector('#bug-contact-input')?.value || '';
        };

        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);

        modal.querySelector('#bug-submit-btn')?.addEventListener('click', async () => {
            if (sending) return;
            syncDraft();
            const trimmed = draft.message.trim();
            if (trimmed.length < 8 || trimmed.length > 2000) {
                errorMsg = t('bug.modal.tooShort', {}, lang);
                render();
                return;
            }
            sending = true;
            errorMsg = '';
            render();

            const doFetch = fetchImpl || ((...args) => fetch(...args));
            try {
                const resp = await doFetch(relayUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        app: 'kaona-frame',
                        version,
                        platform,
                        locale: lang,
                        category: draft.category,
                        message: trimmed,
                        contact: draft.contact.trim() || undefined,
                        diagnostics,
                    }),
                });
                if (!resp || !resp.ok) {
                    throw new Error(`HTTP ${resp?.status || 'offline'}`);
                }
                closeActiveModal();
                if (showToast) showToast(t('bug.modal.sent', {}, lang));
            } catch {
                sending = false;
                errorMsg = t('bug.modal.error', {}, lang);
                render();
            }
        });
    };

    render();
}

/**
 * Modale Transparente de Suppression de Photo(s) :
 * Distingue clairement l'emplacement réel de chaque image (fichier disque local vs image démo interne vs copie virtuelle)
 * et laisse l'utilisateur choisir sans aucune ambiguïté entre :
 * 1. « Retirer de Kaona Darkroom uniquement » (conserve le fichier original intact sur le disque)
 * 2. « Supprimer aussi le fichier source du disque » (supprime du catalogue ET supprime le fichier + sidecar .xmp)
 */
export function openDeletePhotosModal({
    photos = [],
    describeOrigin,
    onConfirmDelete,
}) {
    if (!Array.isArray(photos) || photos.length === 0) return;

    const items = photos.map((p) => {
        const info = describeOrigin ? describeOrigin(p) : {
            kind: p.filePath ? 'disk' : 'builtin',
            badge: p.filePath ? '💾 Fichier sur votre disque' : '🧪 Image démo interne Kaona',
            detail: p.filePath || 'Stockée uniquement dans le catalogue local Kaona Frame (aucun fichier externe sur votre disque)',
            canDeleteDisk: Boolean(p.filePath && !p.isVirtualCopy),
        };
        return { photo: p, info };
    });

    const diskDeletableCount = items.filter((it) => it.info.canDeleteDisk).length;
    const titleText = photos.length === 1
        ? `Supprimer « ${photos[0].fileName || photos[0].id} »`
        : `Supprimer ${photos.length} éléments sélectionnés`;

    const modal = mountModal(`
        <div class="modal-card kaona-suite-modal" style="width:560px;max-width:95vw;">
            <div class="modal-header">
                <div style="display:flex;align-items:center;gap:9px;">
                    <span style="display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border-radius:7px;background:rgba(229,72,77,0.16);border:1px solid rgba(229,72,77,0.4);color:#ff8589;">🗑</span>
                    <div>
                        <div class="modal-title">${escapeHtml(titleText)}</div>
                        <div style="font-size:11px;color:var(--text-secondary);">Contrôle total et transparent : sachez exactement ce qui est retiré du catalogue ou du disque</div>
                    </div>
                </div>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>

            <div class="modal-body" style="gap:12px;max-height:72vh;overflow-y:auto;">
                <div style="padding:10px 12px;border-radius:7px;background:rgba(255,255,255,0.035);border:1px solid var(--border-subtle);font-size:11.5px;color:var(--text-secondary);line-height:1.5;">
                    Contrairement à un catalogue opaque, <strong style="color:var(--text-primary);">Kaona Frame</strong> vous indique l’emplacement exact de chaque image :
                    <ul style="margin:5px 0 0 0;padding-left:18px;">
                        <li><strong style="color:var(--accent);">Retirer de Kaona Frame uniquement</strong> : l’image disparaît immédiatement de votre Bibliothèque Kaona, mais votre fichier original sur le disque reste 100 % intact.</li>
                        ${diskDeletableCount > 0 ? `<li><strong style="color:#ff8589;">Supprimer aussi le fichier source du disque</strong> : retire de Kaona Frame <em>et</em> met le fichier local à la corbeille du système (${diskDeletableCount} fichier${diskDeletableCount > 1 ? 's' : ''}) avec son sidecar <code>.xmp</code>. Vous pouvez le restaurer depuis la corbeille.</li>` : ''}
                    </ul>
                </div>

                <div style="display:flex;flex-direction:column;gap:7px;max-height:240px;overflow-y:auto;padding-right:2px;">
                    ${items.map(({ photo, info }) => `
                        <div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:7px;background:rgba(12,14,20,0.75);border:1px solid rgba(255,255,255,0.08);">
                            ${photo.thumbnailDataUrl ? `
                                <img src="${escapeHtml(photo.thumbnailDataUrl)}" alt="" style="width:44px;height:32px;object-fit:cover;border-radius:4px;border:1px solid rgba(255,255,255,0.14);flex-shrink:0;" />
                            ` : `
                                <div style="width:44px;height:32px;border-radius:4px;background:#191c24;display:flex;align-items:center;justify-content:center;font-size:11px;color:var(--accent);flex-shrink:0;">${escapeHtml(photo.format || 'IMG')}</div>
                            `}
                            <div style="min-width:0;flex:1;">
                                <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
                                    <strong style="font-size:12px;color:var(--text-primary);">${escapeHtml(photo.fileName || photo.id)}</strong>
                                    <span class="storage-origin-pill ${escapeHtml(info.kind)}">${escapeHtml(info.badge)}</span>
                                </div>
                                <div style="font-size:10.5px;color:var(--text-muted);font-family:var(--font-mono);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;" title="${escapeHtml(info.detail)}">
                                    ${escapeHtml(info.detail)}
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            </div>

            <div class="modal-footer" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <button class="btn-primary accent-btn" id="delete-catalog-only-btn" title="Retirer de Kaona Frame sans toucher aux fichiers sur votre disque">
                        Retirer de Kaona Frame uniquement
                    </button>
                    ${diskDeletableCount > 0 ? `
                        <button class="btn-primary btn-danger" id="delete-disk-also-btn" title="Supprimer de Kaona Frame ET mettre le fichier source à la corbeille du système">
                            🗑 Supprimer aussi du disque (${diskDeletableCount})
                        </button>
                    ` : ''}
                </div>
            </div>
        </div>
    `);

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);

    modal.querySelector('#delete-catalog-only-btn')?.addEventListener('click', async () => {
        closeActiveModal();
        if (onConfirmDelete) await onConfirmDelete({ mode: 'catalog_only', photos });
    });

    modal.querySelector('#delete-disk-also-btn')?.addEventListener('click', async () => {
        closeActiveModal();
        if (onConfirmDelete) await onConfirmDelete({ mode: 'delete_disk', photos });
    });
}

/**
 * Modale B7 & B8 : Fluidité Visage Paramétrique & Galerie de Flou Optique Bokeh 6/8/9 Lamelles
 */
export function openFaceWarpAndBokehModal({
    initialTab = 'face',
    studio,
    layer,
    onApplyFaceWarp,
    onApplyBokehGallery,
}) {
    let tab = initialTab === 'bokeh' ? 'bokeh' : 'face';
    const faceDraft = {
        eyeSize: studio?.faceLiquify?.eyeSize ?? 18,
        eyeDistance: studio?.faceLiquify?.eyeDistance ?? 0,
        noseWidth: studio?.faceLiquify?.noseWidth ?? -12,
        smile: studio?.faceLiquify?.smile ?? 24,
        jawline: studio?.faceLiquify?.jawline ?? -18,
    };
    const bokehDraft = {
        mode: studio?.blurGallery?.mode || 'iris',
        radius: studio?.blurGallery?.radius ?? 10,
        blades: studio?.blurGallery?.blades ?? 8,
        specularBoost: studio?.blurGallery?.specularBoost ?? 55,
        focusRadius: 28,
        tiltAngle: 0,
    };

    const render = () => {
        const modal = mountModal(`
            <div class="modal-card kaona-suite-modal" style="width:520px;max-width:95vw;">
                <div class="modal-header">
                    <div style="display:flex;align-items:center;gap:8px;">
                        <button class="ps-chip-btn ${tab === 'face' ? 'accent' : ''}" id="flb-tab-face">😊 Fluidité Visage</button>
                        <button class="ps-chip-btn ${tab === 'bokeh' ? 'accent' : ''}" id="flb-tab-bokeh">◎ Bokeh Optique 6/8/9 Lamelles</button>
                    </div>
                    <button class="btn-subtle" id="modal-close-btn">✕</button>
                </div>

                <div class="modal-body" style="gap:12px;">
                    <div style="font-size:11px;color:var(--text-secondary);">
                        Calque cible : <strong style="color:var(--text-primary);">${escapeHtml(layer?.name || 'Calque Pixel')}</strong>
                    </div>

                    ${tab === 'face' ? `
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                            <button class="ps-chip-btn" data-face-preset="subtle">✨ Portrait Subtil</button>
                            <button class="ps-chip-btn" data-face-preset="glamour">💎 Regard Intense &amp; Ovale</button>
                            <button class="ps-chip-btn" data-face-preset="reset">↺ Tout à 0</button>
                        </div>
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                            <div class="form-row">
                                <label class="form-label">Taille des Yeux : <strong id="fl-val-eyeSize">${faceDraft.eyeSize}</strong></label>
                                <input type="range" data-fl-slider="eyeSize" min="-80" max="80" value="${faceDraft.eyeSize}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Écartement des Yeux : <strong id="fl-val-eyeDistance">${faceDraft.eyeDistance}</strong></label>
                                <input type="range" data-fl-slider="eyeDistance" min="-80" max="80" value="${faceDraft.eyeDistance}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Largeur du Nez : <strong id="fl-val-noseWidth">${faceDraft.noseWidth}</strong></label>
                                <input type="range" data-fl-slider="noseWidth" min="-80" max="80" value="${faceDraft.noseWidth}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Sourire (Commissures) : <strong id="fl-val-smile">${faceDraft.smile}</strong></label>
                                <input type="range" data-fl-slider="smile" min="-80" max="80" value="${faceDraft.smile}" />
                            </div>
                            <div class="form-row" style="grid-column:1 / -1;">
                                <label class="form-label">Mâchoire &amp; Ovale du Visage (- = affiner) : <strong id="fl-val-jawline">${faceDraft.jawline}</strong></label>
                                <input type="range" data-fl-slider="jawline" min="-80" max="80" value="${faceDraft.jawline}" />
                            </div>
                        </div>
                    ` : `
                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                            <div class="form-row">
                                <label class="form-label">Mode Optique</label>
                                <select class="form-select" id="bk-mode-select">
                                    <option value="iris" ${bokehDraft.mode === 'iris' ? 'selected' : ''}>◎ Flou d’Iris (Portrait f/1.4)</option>
                                    <option value="tilt-shift" ${bokehDraft.mode === 'tilt-shift' ? 'selected' : ''}>⫴ Bascule / Décentrement (Tilt-Shift)</option>
                                    <option value="field" ${bokehDraft.mode === 'field' ? 'selected' : ''}>◌ Flou de Profondeur Uniforme</option>
                                </select>
                            </div>
                            <div class="form-row">
                                <label class="form-label">Lamelles du Diaphragme</label>
                                <select class="form-select" id="bk-blades-select">
                                    <option value="6" ${bokehDraft.blades === 6 ? 'selected' : ''}>⬡ 6 Lamelles (Hexagonal Vintage)</option>
                                    <option value="8" ${bokehDraft.blades === 8 ? 'selected' : ''}> octagonal 8 Lamelles (Cinéma Pro)</option>
                                    <option value="9" ${bokehDraft.blades === 9 ? 'selected' : ''}>◯ 9 Lamelles (grande ouverture f/1.2)</option>
                                </select>
                            </div>
                            <div class="form-row">
                                <label class="form-label">Rayon du Cercle de Confusion : <strong id="bk-val-radius">${bokehDraft.radius} px</strong></label>
                                <input type="range" id="bk-radius-slider" min="2" max="24" value="${bokehDraft.radius}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Bokeh Spéculaire Hautes Lumières : <strong id="bk-val-spec">${bokehDraft.specularBoost}%</strong></label>
                                <input type="range" id="bk-spec-slider" min="0" max="100" value="${bokehDraft.specularBoost}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Zone Nette Centrale : <strong id="bk-val-focus">${bokehDraft.focusRadius}%</strong></label>
                                <input type="range" id="bk-focus-slider" min="8" max="65" value="${bokehDraft.focusRadius}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Inclinaison Tilt-Shift : <strong id="bk-val-angle">${bokehDraft.tiltAngle}°</strong></label>
                                <input type="range" id="bk-angle-slider" min="-90" max="90" value="${bokehDraft.tiltAngle}" />
                            </div>
                        </div>
                    `}
                </div>

                <div class="modal-footer">
                    <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                    <button class="btn-primary accent-btn" id="flb-apply-btn">
                        ${tab === 'face' ? '😊 Appliquer Fluidité Visage' : '◎ Appliquer Bokeh Optique'}
                    </button>
                </div>
            </div>
        `);

        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#flb-tab-face')?.addEventListener('click', () => { tab = 'face'; render(); });
        modal.querySelector('#flb-tab-bokeh')?.addEventListener('click', () => { tab = 'bokeh'; render(); });

        modal.querySelectorAll('[data-fl-slider]').forEach((sl) => {
            sl.addEventListener('input', () => {
                const k = sl.dataset.flSlider;
                faceDraft[k] = Number(sl.value);
                const lbl = modal.querySelector(`#fl-val-${k}`);
                if (lbl) lbl.textContent = `${faceDraft[k]}`;
            });
        });
        modal.querySelectorAll('[data-face-preset]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const p = btn.dataset.facePreset;
                if (p === 'subtle') Object.assign(faceDraft, { eyeSize: 14, eyeDistance: 0, noseWidth: -10, smile: 18, jawline: -15 });
                else if (p === 'glamour') Object.assign(faceDraft, { eyeSize: 28, eyeDistance: 4, noseWidth: -18, smile: 30, jawline: -28 });
                else Object.assign(faceDraft, { eyeSize: 0, eyeDistance: 0, noseWidth: 0, smile: 0, jawline: 0 });
                render();
            });
        });

        modal.querySelector('#bk-mode-select')?.addEventListener('change', (e) => { bokehDraft.mode = e.target.value; });
        modal.querySelector('#bk-blades-select')?.addEventListener('change', (e) => { bokehDraft.blades = Number(e.target.value) || 8; });
        modal.querySelector('#bk-radius-slider')?.addEventListener('input', (e) => {
            bokehDraft.radius = Number(e.target.value);
            const lbl = modal.querySelector('#bk-val-radius');
            if (lbl) lbl.textContent = `${bokehDraft.radius} px`;
        });
        modal.querySelector('#bk-spec-slider')?.addEventListener('input', (e) => {
            bokehDraft.specularBoost = Number(e.target.value);
            const lbl = modal.querySelector('#bk-val-spec');
            if (lbl) lbl.textContent = `${bokehDraft.specularBoost}%`;
        });
        modal.querySelector('#bk-focus-slider')?.addEventListener('input', (e) => {
            bokehDraft.focusRadius = Number(e.target.value);
            const lbl = modal.querySelector('#bk-val-focus');
            if (lbl) lbl.textContent = `${bokehDraft.focusRadius}%`;
        });
        modal.querySelector('#bk-angle-slider')?.addEventListener('input', (e) => {
            bokehDraft.tiltAngle = Number(e.target.value);
            const lbl = modal.querySelector('#bk-val-angle');
            if (lbl) lbl.textContent = `${bokehDraft.tiltAngle}°`;
        });

        modal.querySelector('#flb-apply-btn')?.addEventListener('click', () => {
            closeActiveModal();
            if (tab === 'face' && onApplyFaceWarp) {
                onApplyFaceWarp({ ...faceDraft });
            } else if (tab === 'bokeh' && onApplyBokehGallery) {
                onApplyBokehGallery({
                    ...bokehDraft,
                    focusRadius: bokehDraft.focusRadius / 100,
                });
            }
        });
    };

    render();
}

/**
 * Modale B10 : Exporteur d'Actifs Multi-Échelles (@1x / @2x / @3x) & Tranches (.webp, .png, .jpg)
 */
export function openMultiScaleExportModal({
    studio,
    planFn,
    onRunMultiScaleExport,
}) {
    if (!studio) return;
    const hasCustomSlices = Array.isArray(studio.slices) && studio.slices.length > 0;
    const draft = {
        scale1x: true,
        scale2x: true,
        scale3x: false,
        fmtWebp: true,
        fmtPng: true,
        fmtJpg: false,
        sliceMode: hasCustomSlices ? 'custom' : 'full', // 'full' | 'custom' | 'diptych-2' | 'carousel-3'
    };

    const computeSlicesForMode = () => {
        const w = studio.width || 1440;
        const h = studio.height || 960;
        if (draft.sliceMode === 'custom' && hasCustomSlices) return studio.slices;
        if (draft.sliceMode === 'diptych-2') {
            const half = Math.floor(w / 2);
            return [
                { id: 's1', label: 'plan-01', x: 0, y: 0, width: half, height: h },
                { id: 's2', label: 'plan-02', x: half, y: 0, width: w - half, height: h },
            ];
        }
        if (draft.sliceMode === 'carousel-3') {
            const third = Math.floor(w / 3);
            return [
                { id: 's1', label: 'slide-01', x: 0, y: 0, width: third, height: h },
                { id: 's2', label: 'slide-02', x: third, y: 0, width: third, height: h },
                { id: 's3', label: 'slide-03', x: third * 2, y: 0, width: w - third * 2, height: h },
            ];
        }
        return [];
    };

    const getPlannedJobs = () => {
        const scales = [];
        if (draft.scale1x) scales.push(1);
        if (draft.scale2x) scales.push(2);
        if (draft.scale3x) scales.push(3);
        const formats = [];
        if (draft.fmtWebp) formats.push('webp');
        if (draft.fmtPng) formats.push('png');
        if (draft.fmtJpg) formats.push('jpg');
        return planFn({
            docName: studio.docName,
            width: studio.width,
            height: studio.height,
            scales: scales.length ? scales : [1],
            formats: formats.length ? formats : ['webp'],
            slices: computeSlicesForMode(),
        });
    };

    const render = () => {
        const jobs = getPlannedJobs();
        const modal = mountModal(`
            <div class="modal-card kaona-suite-modal" style="width:540px;max-width:95vw;">
                <div class="modal-header">
                    <span class="modal-title">📦 Exporteur d’Actifs Multi-Échelles (@1x / @2x / @3x) &amp; Tranches</span>
                    <button class="btn-subtle" id="modal-close-btn">✕</button>
                </div>

                <div class="modal-body" style="gap:12px;">
                    <div class="form-row">
                        <label class="form-label">1. Découpe / Tranches (Slices)</label>
                        <select class="form-select" id="mse-slice-mode">
                            <option value="full" ${draft.sliceMode === 'full' ? 'selected' : ''}>Document entier (${studio.width} × ${studio.height} px)</option>
                            ${hasCustomSlices ? `<option value="custom" ${draft.sliceMode === 'custom' ? 'selected' : ''}>✂ Tranches tracées sur le canevas (${studio.slices.length})</option>` : ''}
                            <option value="diptych-2" ${draft.sliceMode === 'diptych-2' ? 'selected' : ''}>◫ Diptyque 2 Tranches égales (Plan 01 + Plan 02)</option>
                            <option value="carousel-3" ${draft.sliceMode === 'carousel-3' ? 'selected' : ''}>⫴ Carrousel 3 Tranches Instagram/Portfolio</option>
                        </select>
                    </div>

                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
                        <div class="form-row">
                            <label class="form-label">2. Échelles de densité (DPI / Retina)</label>
                            <label style="display:flex;align-items:center;gap:7px;font-size:12px;"><input type="checkbox" id="mse-1x" ${draft.scale1x ? 'checked' : ''} /> <span><code>@1x</code> (${studio.width}×${studio.height})</span></label>
                            <label style="display:flex;align-items:center;gap:7px;font-size:12px;"><input type="checkbox" id="mse-2x" ${draft.scale2x ? 'checked' : ''} /> <span><code>@2x</code> Retina (${studio.width * 2}×${studio.height * 2})</span></label>
                            <label style="display:flex;align-items:center;gap:7px;font-size:12px;"><input type="checkbox" id="mse-3x" ${draft.scale3x ? 'checked' : ''} /> <span><code>@3x</code> Ultra-HD (${studio.width * 3}×${studio.height * 3})</span></label>
                        </div>
                        <div class="form-row">
                            <label class="form-label">3. Formats d’export simultanés</label>
                            <label style="display:flex;align-items:center;gap:7px;font-size:12px;"><input type="checkbox" id="mse-webp" ${draft.fmtWebp ? 'checked' : ''} /> <span><code>.webp</code> (Web Moderne H.Q.)</span></label>
                            <label style="display:flex;align-items:center;gap:7px;font-size:12px;"><input type="checkbox" id="mse-png" ${draft.fmtPng ? 'checked' : ''} /> <span><code>.png</code> (Alpha sans perte)</span></label>
                            <label style="display:flex;align-items:center;gap:7px;font-size:12px;"><input type="checkbox" id="mse-jpg" ${draft.fmtJpg ? 'checked' : ''} /> <span><code>.jpg</code> (sRGB universel 94%)</span></label>
                        </div>
                    </div>

                    <div style="padding:9px 11px;border-radius:7px;background:rgba(12,15,22,0.8);border:1px solid rgba(255,255,255,0.08);max-height:140px;overflow-y:auto;">
                        <div style="font-size:10.5px;font-weight:700;color:var(--accent);margin-bottom:5px;">
                            Aperçu du lot (${jobs.length} fichier${jobs.length > 1 ? 's' : ''} généré${jobs.length > 1 ? 's' : ''}) :
                        </div>
                        ${jobs.slice(0, 12).map((j) => `
                            <div style="display:flex;justify-content:space-between;font-size:10.5px;font-family:var(--font-mono);color:var(--text-secondary);padding:1.5px 0;">
                                <span>${escapeHtml(j.fileName)}</span>
                                <span>${j.outWidth}×${j.outHeight} px</span>
                            </div>
                        `).join('')}
                        ${jobs.length > 12 ? `<div style="font-size:10px;color:var(--text-muted);margin-top:3px;">… + ${jobs.length - 12} autres variantes</div>` : ''}
                    </div>
                </div>

                <div class="modal-footer">
                    <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                    <button class="btn-primary accent-btn" id="mse-confirm-btn">📦 Exporter les ${jobs.length} actifs…</button>
                </div>
            </div>
        `);

        const sync = () => {
            draft.sliceMode = modal.querySelector('#mse-slice-mode')?.value || 'full';
            draft.scale1x = !!modal.querySelector('#mse-1x')?.checked;
            draft.scale2x = !!modal.querySelector('#mse-2x')?.checked;
            draft.scale3x = !!modal.querySelector('#mse-3x')?.checked;
            draft.fmtWebp = !!modal.querySelector('#mse-webp')?.checked;
            draft.fmtPng = !!modal.querySelector('#mse-png')?.checked;
            draft.fmtJpg = !!modal.querySelector('#mse-jpg')?.checked;
            render();
        };

        ['#mse-slice-mode', '#mse-1x', '#mse-2x', '#mse-3x', '#mse-webp', '#mse-png', '#mse-jpg'].forEach((sel) => {
            modal.querySelector(sel)?.addEventListener('change', sync);
        });
        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#mse-confirm-btn')?.addEventListener('click', async () => {
            const finalJobs = getPlannedJobs();
            closeActiveModal();
            if (onRunMultiScaleExport) await onRunMultiScaleExport(finalJobs);
        });
    };

    render();
}

// ===========================================================================
// Vagues 1–3 : Modales Assistants Non-Obstructifs
// ===========================================================================

/**
 * D10 · Modale intégrée « 🎯 Look Sampler (Steal the Look) — Photo & Vidéo »
 * Accepte une image de référence OU un extrait vidéo (.mp4 / .mov / .webm) avec
 * un mini-curseur de photogramme 1 ligne (aucune timeline NLE), extrait l'ADN Oklab 3D,
 * l'applique à la photo active / série sélectionnée, ou exporte directement une LUT 3D
 * `.cube` vers `Kaona Create` (`%APPDATA%\Kaona\Looks\`).
 */
export function openLookSamplerModal({
    host,
    activePhotoName = '',
    selectedCount = 1,
    analyzeRgbaFn,
    mergeFramesDnaFn,
    onApplyLookDna,
    onExportCubeToKaonaCreate,
    showToast,
}) {
    let refDna = null;
    let videoUrl = null;
    let strength = 85;
    let contrastMatch = 65;
    let protectSkinTones = true;
    let lutTitle = 'Look_Cinema_Sample';

    const cleanupVideoUrl = () => {
        if (videoUrl) {
            try { URL.revokeObjectURL(videoUrl); } catch (_) { /* ignore */ }
            videoUrl = null;
        }
    };

    const modal = mountModal(`
        <div class="modal-card" style="width:600px;max-width:95vw;">
            <div class="modal-header">
                <span class="modal-title">🎯 Look Sampler — Copier l'Étalonnage d'une Photo ou Vidéo</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
                <div style="font-size:11.5px;color:#b8beca;line-height:1.45;">
                    Charge une <strong>photo inspirante</strong> ou un <strong>extrait vidéo (<code>.mp4</code>, <code>.mov</code>, <code>.webm</code>)</strong> pour extraire son ADN colorimétrique 3D <code>Oklab</code>, l'appliquer à tes photos ou l'envoyer en LUT <code>.cube</code> vers <strong>Animate</strong>.
                </div>

                <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                    <button class="btn-primary" id="ls-pick-media-btn">📂 Choisir une Photo ou Vidéo de référence…</button>
                    <input type="file" id="ls-hidden-file-input" accept="image/*,video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm,.mkv" style="display:none;" />
                    <span id="ls-media-status" style="font-size:11px;color:#9da2ad;">Aucune référence chargée</span>
                </div>

                <!-- Aperçu Image ou Scrubber Vidéo 1 ligne (zéro timeline NLE) -->
                <div id="ls-preview-box" style="display:none;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:8px;padding:10px;flex-direction:column;gap:8px;">
                    <canvas id="ls-frame-canvas" width="360" height="202" style="width:100%;max-height:210px;object-fit:contain;background:#0a0b0e;border-radius:5px;"></canvas>
                    <video id="ls-video-el" muted playsinline style="display:none;"></video>

                    <div id="ls-video-scrubber-bar" class="look-sampler-scrubber" style="display:none;align-items:center;gap:8px;">
                        <span style="font-size:10.5px;color:#9da2ad;white-space:nowrap;">Plan vidéo :</span>
                        <input type="range" id="ls-video-time-slider" min="0" max="100" step="0.05" value="0" style="flex:1;" />
                        <span id="ls-video-time-val" style="font-size:10.5px;font-family:var(--font-mono);color:#eceef2;min-width:46px;text-align:right;">0.0s</span>
                        <button class="btn-subtle" id="ls-sample-frame-btn" title="Extraire la colorimétrie de ce photogramme précis">📸 Capturer ce plan</button>
                        <button class="btn-subtle" id="ls-sample-scene-btn" title="Moyenner automatiquement 5 plans répartis sur la vidéo">🎞 Moyenner 5 plans</button>
                    </div>

                    <div id="ls-dna-summary" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:4px;border-top:1px solid rgba(255,255,255,0.06);">
                        <div style="font-size:11px;color:#cfd4df;" id="ls-dna-label">ADN Oklab prêt</div>
                        <div id="ls-dna-swatches" style="display:flex;gap:5px;"></div>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                    <div class="form-row" style="margin:0;">
                        <label class="form-label">Intensité du transfert : <span id="ls-strength-val">85 %</span></label>
                        <input type="range" id="ls-strength-slider" min="10" max="100" step="1" value="85" />
                    </div>
                    <div class="form-row" style="margin:0;">
                        <label class="form-label">Contraste & Courbe tonale : <span id="ls-contrast-val">65 %</span></label>
                        <input type="range" id="ls-contrast-slider" min="0" max="100" step="1" value="65" />
                    </div>
                </div>

                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                    <label style="display:flex;align-items:center;gap:7px;font-size:11.5px;color:#eceef2;cursor:pointer;">
                        <input type="checkbox" id="ls-skin-chk" checked />
                        <span>Protéger le naturel des tons chair (anti-dérive verte/cyan)</span>
                    </label>
                    <div style="display:flex;align-items:center;gap:6px;">
                        <span style="font-size:11px;color:#9da2ad;">Nom LUT :</span>
                        <input type="text" class="form-input" id="ls-lut-title" value="Look_Cinema_Sample" style="width:175px;padding:4px 8px;font-size:11.5px;" />
                    </div>
                </div>
            </div>

            <div class="modal-footer" style="justify-content:space-between;flex-wrap:wrap;gap:8px;">
                <button class="btn-subtle" id="ls-export-create-btn" disabled title="Cuit une LUT 3D .cube 33³ dans le dossier partagé Kaona Looks pour Animate">
                    🎬 Exporter LUT .cube vers Animate
                </button>
                <div style="display:flex;gap:8px;">
                    <button class="btn-subtle" id="modal-cancel-btn">Fermer</button>
                    ${selectedCount > 1 ? `<button class="btn-subtle" id="ls-apply-batch-btn" disabled>Harmoniser la sélection (${selectedCount})</button>` : ''}
                    <button class="btn-primary" id="ls-apply-active-btn" disabled>Appliquer${activePhotoName ? ` à « ${escapeHtml(activePhotoName)} »` : ''}</button>
                </div>
            </div>
        </div>
    `);

    const previewBox = modal.querySelector('#ls-preview-box');
    const canvas = modal.querySelector('#ls-frame-canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const videoEl = modal.querySelector('#ls-video-el');
    const scrubberBar = modal.querySelector('#ls-video-scrubber-bar');
    const timeSlider = modal.querySelector('#ls-video-time-slider');
    const timeVal = modal.querySelector('#ls-video-time-val');
    const statusEl = modal.querySelector('#ls-media-status');
    const dnaLabelEl = modal.querySelector('#ls-dna-label');
    const swatchesEl = modal.querySelector('#ls-dna-swatches');
    const applyActiveBtn = modal.querySelector('#ls-apply-active-btn');
    const applyBatchBtn = modal.querySelector('#ls-apply-batch-btn');
    const exportCreateBtn = modal.querySelector('#ls-export-create-btn');

    const closeClean = () => {
        cleanupVideoUrl();
        closeActiveModal();
    };

    const refreshDnaUi = (dna) => {
        refDna = dna;
        if (!dna) return;
        dnaLabelEl.textContent = `${dna.label} · L* moy ${(dna.mean[0] * 100).toFixed(0)}%`;
        swatchesEl.innerHTML = (dna.paletteHex || []).map((hex) => `
            <span title="${escapeHtml(hex)}" style="display:inline-block;width:20px;height:20px;border-radius:4px;background:${escapeHtml(hex)};border:1px solid rgba(255,255,255,0.22);"></span>
        `).join('');
        if (applyActiveBtn) applyActiveBtn.disabled = false;
        if (applyBatchBtn) applyBatchBtn.disabled = false;
        if (exportCreateBtn) exportCreateBtn.disabled = false;
    };

    const extractCurrentCanvasDna = (label) => {
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const dna = analyzeRgbaFn(imgData.data, canvas.width, canvas.height, { label });
        refreshDnaUi(dna);
    };

    const loadBlobMedia = async (blob, fileName) => {
        cleanupVideoUrl();
        const ext = String(fileName || '').split('.').pop()?.toLowerCase() || '';
        const isVideo = blob.type.startsWith('video/') || ['mp4', 'mov', 'webm', 'mkv', 'm4v'].includes(ext);
        const baseTitle = String(fileName || 'Look_Sample').replace(/\.[^.]+$/, '').replace(/[^\w\-]+/g, '_');
        const titleInput = modal.querySelector('#ls-lut-title');
        if (titleInput && baseTitle) titleInput.value = baseTitle;
        lutTitle = baseTitle || 'Look_Cinema_Sample';

        previewBox.style.display = 'flex';
        statusEl.textContent = `${fileName} (${isVideo ? 'Extrait Vidéo' : 'Image Référence'})`;

        if (isVideo) {
            videoUrl = URL.createObjectURL(blob);
            scrubberBar.style.display = 'flex';
            await new Promise((resolve, reject) => {
                videoEl.onloadeddata = () => resolve();
                videoEl.onerror = () => reject(new Error('Format vidéo non décodable par le moteur système'));
                videoEl.src = videoUrl;
            });
            const dur = Math.max(0.1, Number(videoEl.duration) || 1);
            timeSlider.max = String(dur.toFixed(2));
            const initialT = Math.min(dur * 0.25, Math.max(0, dur - 0.05));
            videoEl.currentTime = initialT;
            await new Promise((r) => { videoEl.onseeked = r; setTimeout(r, 250); });
            canvas.width = 360;
            canvas.height = Math.max(120, Math.round((videoEl.videoHeight / Math.max(1, videoEl.videoWidth)) * 360));
            ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
            timeSlider.value = String(initialT.toFixed(2));
            timeVal.textContent = `${initialT.toFixed(1)}s`;
            extractCurrentCanvasDna(`${fileName} @ ${initialT.toFixed(1)}s`);
        } else {
            scrubberBar.style.display = 'none';
            const bmp = await createImageBitmap(blob);
            canvas.width = 360;
            canvas.height = Math.max(120, Math.round((bmp.height / Math.max(1, bmp.width)) * 360));
            ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
            if (bmp.close) bmp.close();
            extractCurrentCanvasDna(fileName);
        }
    };

    modal.querySelector('#ls-pick-media-btn')?.addEventListener('click', async () => {
        try {
            if (host?.pickLookReferenceMedia) {
                const picked = await host.pickLookReferenceMedia();
                if (!picked) return;
                const blob = new Blob([picked.bytes]);
                await loadBlobMedia(blob, picked.name);
                return;
            }
        } catch (_) { /* fallback input file */ }
        modal.querySelector('#ls-hidden-file-input')?.click();
    });

    modal.querySelector('#ls-hidden-file-input')?.addEventListener('change', async (ev) => {
        const f = ev.target.files?.[0];
        if (!f) return;
        try {
            await loadBlobMedia(f, f.name);
        } catch (err) {
            if (showToast) showToast(`Erreur lecture référence : ${err.message || err}`);
        }
    });

    timeSlider?.addEventListener('input', () => {
        const tSec = Number(timeSlider.value) || 0;
        timeVal.textContent = `${tSec.toFixed(1)}s`;
        if (videoEl && videoUrl) {
            videoEl.currentTime = tSec;
        }
    });

    videoEl?.addEventListener('seeked', () => {
        if (!videoUrl) return;
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    });

    modal.querySelector('#ls-sample-frame-btn')?.addEventListener('click', () => {
        const tSec = Number(timeSlider.value) || 0;
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        extractCurrentCanvasDna(`Plan @ ${tSec.toFixed(1)}s`);
        if (showToast) showToast(`🎯 Plan vidéo ${tSec.toFixed(1)}s échantillonné !`);
    });

    modal.querySelector('#ls-sample-scene-btn')?.addEventListener('click', async () => {
        if (!videoUrl || !videoEl.duration) return;
        const dur = Math.max(0.2, videoEl.duration);
        const dnas = [];
        for (const frac of [0.12, 0.30, 0.50, 0.70, 0.88]) {
            videoEl.currentTime = dur * frac;
            await new Promise((r) => { videoEl.onseeked = r; setTimeout(r, 220); });
            ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            dnas.push(analyzeRgbaFn(imgData.data, canvas.width, canvas.height));
        }
        const merged = mergeFramesDnaFn(dnas, `${lutTitle} (Moyenne 5 plans)`);
        refreshDnaUi(merged);
        if (showToast) showToast('🎞 ADN colorimétrique moyenné sur 5 plans de la scène !');
    });

    modal.querySelector('#ls-strength-slider')?.addEventListener('input', (e) => {
        strength = Number(e.target.value) || 85;
        modal.querySelector('#ls-strength-val').textContent = `${strength} %`;
    });
    modal.querySelector('#ls-contrast-slider')?.addEventListener('input', (e) => {
        contrastMatch = Number(e.target.value) || 65;
        modal.querySelector('#ls-contrast-val').textContent = `${contrastMatch} %`;
    });
    modal.querySelector('#ls-skin-chk')?.addEventListener('change', (e) => {
        protectSkinTones = !!e.target.checked;
    });
    modal.querySelector('#ls-lut-title')?.addEventListener('input', (e) => {
        lutTitle = e.target.value.trim() || 'Look_Cinema_Sample';
    });

    const getParams = () => ({
        refDna,
        strength,
        contrastMatch,
        protectSkinTones,
        title: modal.querySelector('#ls-lut-title')?.value.trim() || lutTitle,
    });

    applyActiveBtn?.addEventListener('click', async () => {
        if (!refDna) return;
        const p = getParams();
        closeClean();
        if (onApplyLookDna) await onApplyLookDna({ ...p, batch: false });
    });

    applyBatchBtn?.addEventListener('click', async () => {
        if (!refDna) return;
        const p = getParams();
        closeClean();
        if (onApplyLookDna) await onApplyLookDna({ ...p, batch: true });
    });

    exportCreateBtn?.addEventListener('click', async () => {
        if (!refDna || !onExportCubeToKaonaCreate) return;
        await onExportCubeToKaonaCreate(getParams());
    });

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeClean);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeClean);
}

/**
 * D5 · Assistant Panorama 2-Clics & Déformation des Bords (Boundary Warp sans jargon)
 */
export function openPanoramaAssistantModal({
    selectedPhotos = [],
    onRunPanoramaStitch,
}) {
    const count = selectedPhotos.length;
    const modal = mountModal(`
        <div class="modal-card" style="width:480px;">
            <div class="modal-header">
                <span class="modal-title">🌄 Assembler un Panorama (${count} vue${count > 1 ? 's' : ''})</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
                <div style="font-size:11.5px;color:#b8beca;line-height:1.45;">
                    Aligne automatiquement les photos sélectionnées, égalise leur exposition et étire doucement les bords incurvés (<strong>Boundary Warp</strong>) pour éviter tout recadrage destructif.
                </div>

                <div class="form-row">
                    <label class="form-label">Style géométrique du panorama</label>
                    <select class="form-select" id="pano-projection-select">
                        <option value="cylindrical" selected>Paysage Grand-Angle Naturel (Cylindrique — Recommandé)</option>
                        <option value="perspective">Architecture & Lignes Droites (Perspective)</option>
                        <option value="spherical">Panoramique Multi-Rangées 360° (Sphérique)</option>
                    </select>
                </div>

                <div class="form-row">
                    <label class="form-label">Remplir automatiquement les bords blancs (Boundary Warp) : <span id="pano-warp-val">85 %</span></label>
                    <input type="range" id="pano-warp-slider" min="0" max="100" step="5" value="85" />
                </div>

                <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#eceef2;cursor:pointer;">
                    <input type="checkbox" id="pano-eq-chk" checked />
                    <span>Harmoniser automatiquement la luminosité entre les vues</span>
                </label>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary" id="pano-run-btn" ${count < 2 ? 'disabled' : ''}>🌄 Assembler le Panorama</button>
            </div>
        </div>
    `);

    const warpSlider = modal.querySelector('#pano-warp-slider');
    const warpVal = modal.querySelector('#pano-warp-val');
    warpSlider?.addEventListener('input', () => {
        warpVal.textContent = `${warpSlider.value} %`;
    });

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#pano-run-btn')?.addEventListener('click', async () => {
        const projection = modal.querySelector('#pano-projection-select')?.value || 'cylindrical';
        const boundaryWarp = Number(warpSlider?.value || 85);
        const equalizeExposure = !!modal.querySelector('#pano-eq-chk')?.checked;
        closeActiveModal();
        if (onRunPanoramaStitch) {
            await onRunPanoramaStitch({ projection, boundaryWarp, equalizeExposure });
        }
    });
}

/**
 * D8 · Assistant discret « Ciel Nocturne, Pollution Lumineuse & Étoiles »
 */
export function openNightSkyAssistantModal({
    currentNightSky = {},
    selectedCount = 1,
    onApplyNightSkySettings,
    onRunStarTrailsStack,
}) {
    const lp = Number(currentNightSky.lightPollutionRemoval ?? 65);
    const mw = Number(currentNightSky.milkyWayClarity ?? 45);
    const sr = Number(currentNightSky.starReduction ?? 25);

    const modal = mountModal(`
        <div class="modal-card" style="width:490px;">
            <div class="modal-header">
                <span class="modal-title">🌌 Ciel Nocturne, Pollution Lumineuse & Étoiles</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;gap:12px;">
                <div style="font-size:11.5px;color:#b8beca;line-height:1.45;">
                    Neutralise le halo orangé des villes sans assombrir les étoiles et révèle la structure de la Voie Lactée en un geste simple.
                </div>

                <div class="form-row">
                    <label class="form-label">Effacer le voile orange urbain : <span id="ns-lp-val">${lp} %</span></label>
                    <input type="range" id="ns-lp-slider" min="0" max="100" step="1" value="${lp}" />
                </div>

                <div class="form-row">
                    <label class="form-label">Clarté Voie Lactée & Nébulosités : <span id="ns-mw-val">${mw} %</span></label>
                    <input type="range" id="ns-mw-slider" min="0" max="100" step="1" value="${mw}" />
                </div>

                <div class="form-row">
                    <label class="form-label">Finesse des étoiles (anti-fourmillement) : <span id="ns-sr-val">${sr} %</span></label>
                    <input type="range" id="ns-sr-slider" min="0" max="100" step="1" value="${sr}" />
                </div>

                ${selectedCount >= 2 ? `
                    <div style="margin-top:4px;padding:10px;border-radius:7px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));display:flex;flex-direction:column;gap:8px;">
                        <div style="font-size:11.5px;font-weight:600;color:#dfe5f2;">✨ Filé d'étoiles (Star Trails) sur les ${selectedCount} poses sélectionnées</div>
                        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                            <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#b8beca;cursor:pointer;">
                                <input type="checkbox" id="ns-comet-chk" checked />
                                <span>Effet queue de comète progressive</span>
                            </label>
                            <button class="btn-subtle" id="ns-startrails-btn">Empiler le filé d'étoiles</button>
                        </div>
                    </div>
                ` : ''}
            </div>
            <div class="modal-footer" style="justify-content:space-between;">
                <button class="btn-subtle" id="ns-reset-btn">Réinitialiser Ciel Nocturne</button>
                <div style="display:flex;gap:8px;">
                    <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                    <button class="btn-primary" id="ns-apply-btn">🌌 Appliquer au développement</button>
                </div>
            </div>
        </div>
    `);

    const bindRange = (sliderId, valId) => {
        const sl = modal.querySelector(sliderId);
        const vl = modal.querySelector(valId);
        sl?.addEventListener('input', () => { vl.textContent = `${sl.value} %`; });
    };
    bindRange('#ns-lp-slider', '#ns-lp-val');
    bindRange('#ns-mw-slider', '#ns-mw-val');
    bindRange('#ns-sr-slider', '#ns-sr-val');

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);

    modal.querySelector('#ns-reset-btn')?.addEventListener('click', () => {
        closeActiveModal();
        if (onApplyNightSkySettings) {
            onApplyNightSkySettings({ enabled: false, lightPollutionRemoval: 0, milkyWayClarity: 0, starReduction: 0 });
        }
    });

    modal.querySelector('#ns-apply-btn')?.addEventListener('click', () => {
        const lightPollutionRemoval = Number(modal.querySelector('#ns-lp-slider')?.value || 0);
        const milkyWayClarity = Number(modal.querySelector('#ns-mw-slider')?.value || 0);
        const starReduction = Number(modal.querySelector('#ns-sr-slider')?.value || 0);
        closeActiveModal();
        if (onApplyNightSkySettings) {
            onApplyNightSkySettings({
                enabled: (lightPollutionRemoval + milkyWayClarity + starReduction) > 0,
                lightPollutionRemoval,
                milkyWayClarity,
                starReduction,
            });
        }
    });

    modal.querySelector('#ns-startrails-btn')?.addEventListener('click', async () => {
        const cometFade = !!modal.querySelector('#ns-comet-chk')?.checked;
        closeActiveModal();
        if (onRunStarTrailsStack) await onRunStarTrailsStack({ cometFade });
    });
}

/**
 * Modale de Copie Sélective des Réglages (`Ctrl+Alt+C`)
 */
export function openSelectiveCopyModal({
    initialGroups = ['light', 'curves', 'color', 'cinema', 'effects'],
    onConfirmCopyGroups,
}) {
    const groupDefs = [
        { id: 'light', label: 'Exposition & Tonalité (Lumière, Hautes lumières, Ombres, Point noir)' },
        { id: 'curves', label: 'Courbes Tonales RVB & Paramétriques' },
        { id: 'color', label: 'Couleur, Balance des Blancs, TSL, ColorSlice Soustractif & Étalonnage' },
        { id: 'cinema', label: ' Profil Look .cube & Rendu Tonal Cinéma (AgX / Filmic)' },
        { id: 'effects', label: 'Effets (Texture, Clarté, Dehaze, Halation, Grain, Vignette)' },
        { id: 'detailOptics', label: 'Détail, Débruitage Spectral & Géométrie / Recadrage' },
        { id: 'localMasks', label: 'Masques locaux & épingles de retouche' },
    ];
    const activeSet = new Set(initialGroups);

    const modal = mountModal(`
        <div class="modal-card" style="width:470px;">
            <div class="modal-header">
                <span class="modal-title">📋 Choisir les groupes de réglages à copier</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="display:flex;flex-direction:column;gap:8px;">
                <div style="display:flex;gap:8px;margin-bottom:4px;">
                    <button class="btn-subtle" id="sc-all-btn" style="font-size:11px;">Tout cocher</button>
                    <button class="btn-subtle" id="sc-none-btn" style="font-size:11px;">Tout décocher</button>
                </div>
                ${groupDefs.map((g) => `
                    <label style="display:flex;align-items:center;gap:8px;padding:6px 8px;border-radius:5px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));cursor:pointer;font-size:12px;color:#eceef2;">
                        <input type="checkbox" class="sc-grp-chk" data-grp="${g.id}" ${activeSet.has(g.id) ? 'checked' : ''} />
                        <span>${escapeHtml(g.label)}</span>
                    </label>
                `).join('')}
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary" id="sc-confirm-btn">Copier ces réglages</button>
            </div>
        </div>
    `);

    modal.querySelector('#sc-all-btn')?.addEventListener('click', () => {
        modal.querySelectorAll('.sc-grp-chk').forEach((el) => { el.checked = true; });
    });
    modal.querySelector('#sc-none-btn')?.addEventListener('click', () => {
        modal.querySelectorAll('.sc-grp-chk').forEach((el) => { el.checked = false; });
    });
    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#sc-confirm-btn')?.addEventListener('click', () => {
        const chosen = Array.from(modal.querySelectorAll('.sc-grp-chk'))
            .filter((el) => el.checked)
            .map((el) => el.dataset.grp);
        closeActiveModal();
        if (onConfirmCopyGroups) onConfirmCopyGroups(chosen);
    });
}

// ============================================================================
// Vague 4 · Studio d'Impression & Planches-Contacts PDF Multi-Pages (%PDF-1.4)
// ============================================================================

export function openPrintContactSheetModal({
    photos = [],
    onExportPdf,
}) {
    const draft = {
        paper: 'a4',
        orientation: 'portrait',
        mode: photos.length > 1 ? 'contact_sheet' : 'single',
        rows: 4,
        cols: 3,
        marginMm: 12,
        gapMm: 5,
        aspectMode: 'fit',
        paperBackground: 'white',
        showCaptions: true,
        showPageNumbers: true,
        showRulers: false,
        identityPlate: 'Kaona Frame — Planche-Contact Studio',
        watermarkText: '',
    };

    const render = () => {
        const pages = computePrintLayoutCells({
            photoCount: Math.max(1, photos.length),
            paper: draft.paper,
            orientation: draft.orientation,
            mode: draft.mode,
            rows: draft.rows,
            cols: draft.cols,
            marginMm: draft.marginMm,
            gapMm: draft.gapMm,
            showCaptions: draft.showCaptions,
            identityPlate: draft.identityPlate,
        });
        const p0 = pages[0];
        const svgW = 240;
        const svgH = Math.round((p0.paper.heightMm / p0.paper.widthMm) * svgW);
        const scale = svgW / p0.paper.widthMm;
        const bgHex = draft.paperBackground === 'dark' ? '#121418' : '#f8f8fa';
        const cellFill = draft.paperBackground === 'dark' ? '#252a34' : '#dfe3ec';
        const strokeHex = draft.paperBackground === 'dark' ? '#4f5768' : '#b2b9c8';

        const modal = mountModal(`
            <div class="modal-card" style="width:740px;max-width:95vw;">
                <div class="modal-header">
                    <span class="modal-title">🖨 Studio d’Impression & Planches-Contacts PDF (%PDF-1.4 Natif · ${photos.length} photo${photos.length > 1 ? 's' : ''})</span>
                    <button class="btn-subtle" id="modal-close-btn">✕</button>
                </div>
                <div class="modal-body" style="display:grid;grid-template-columns:1fr 270px;gap:16px;max-height:76vh;overflow-y:auto;">
                    <div style="display:flex;flex-direction:column;gap:10px;">
                        <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:10px;">
                            <div class="form-row">
                                <label class="form-label">Format Papier (ISO, US, Photo & Formats Japonais L判/はがき/名刺)</label>
                                <select class="form-select" id="pr-paper">
                                    ${PRINT_PAPER_SIZES.map((p) => `<option value="${escapeHtml(p.id)}" ${draft.paper === p.id ? 'selected' : ''}>[${p.category}] ${escapeHtml(p.label)}</option>`).join('')}
                                </select>
                            </div>
                            <div class="form-row">
                                <label class="form-label">Orientation & Disposition</label>
                                <div style="display:flex;gap:6px;">
                                    <select class="form-select" id="pr-orient" style="width:48%;">
                                        <option value="portrait" ${draft.orientation === 'portrait' ? 'selected' : ''}>Portrait</option>
                                        <option value="landscape" ${draft.orientation === 'landscape' ? 'selected' : ''}>Paysage</option>
                                    </select>
                                    <select class="form-select" id="pr-mode" style="width:52%;">
                                        <option value="single" ${draft.mode === 'single' ? 'selected' : ''}>Tirage Unique</option>
                                        <option value="contact_sheet" ${draft.mode === 'contact_sheet' ? 'selected' : ''}>Planche-Contact</option>
                                        <option value="picture_package" ${draft.mode === 'picture_package' ? 'selected' : ''}>Multi-Formats</option>
                                    </select>
                                </div>
                            </div>
                        </div>

                        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px;">
                            <div class="form-row">
                                <label class="form-label">Lignes</label>
                                <input type="number" class="form-input" id="pr-rows" min="1" max="12" value="${draft.rows}" ${draft.mode !== 'contact_sheet' ? 'disabled' : ''} />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Colonnes</label>
                                <input type="number" class="form-input" id="pr-cols" min="1" max="10" value="${draft.cols}" ${draft.mode !== 'contact_sheet' ? 'disabled' : ''} />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Marges (mm)</label>
                                <input type="number" class="form-input" id="pr-margin" min="0" max="50" value="${draft.marginMm}" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Gouttière (mm)</label>
                                <input type="number" class="form-input" id="pr-gap" min="0" max="30" value="${draft.gapMm}" />
                            </div>
                        </div>

                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                            <div class="form-row">
                                <label class="form-label">Ajustement d’image</label>
                                <select class="form-select" id="pr-aspect">
                                    <option value="fit" ${draft.aspectMode === 'fit' ? 'selected' : ''}>Entière sans coupe (Fit)</option>
                                    <option value="fill" ${draft.aspectMode === 'fill' ? 'selected' : ''}>Remplir la cellule (Zoom to Fill)</option>
                                </select>
                            </div>
                            <div class="form-row">
                                <label class="form-label">Fond de planche</label>
                                <select class="form-select" id="pr-bg">
                                    <option value="white" ${draft.paperBackground === 'white' ? 'selected' : ''}>Papier Blanc Galerie</option>
                                    <option value="dark" ${draft.paperBackground === 'dark' ? 'selected' : ''}>Chambre Noire Anthracite</option>
                                </select>
                            </div>
                        </div>

                        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                            <div class="form-row">
                                <label class="form-label">Plaque d’identité (En-tête)</label>
                                <input type="text" class="form-input" id="pr-plate" value="${escapeHtml(draft.identityPlate)}" placeholder="Nom du photographe / Série…" />
                            </div>
                            <div class="form-row">
                                <label class="form-label">Filigrane (Watermark optionnel)</label>
                                <input type="text" class="form-input" id="pr-wm" value="${escapeHtml(draft.watermarkText)}" placeholder="Ex. © Studio Kaona — Épreuve" />
                            </div>
                        </div>

                        <div style="display:flex;flex-wrap:wrap;gap:14px;padding-top:4px;font-size:11.5px;color:#d6d9e0;">
                            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                                <input type="checkbox" id="pr-captions" ${draft.showCaptions ? 'checked' : ''} /> Légendes nom & EXIF
                            </label>
                            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                                <input type="checkbox" id="pr-pagenum" ${draft.showPageNumbers ? 'checked' : ''} /> Numéros de page
                            </label>
                            <label style="display:flex;align-items:center;gap:6px;cursor:pointer;">
                                <input type="checkbox" id="pr-rulers" ${draft.showRulers ? 'checked' : ''} /> Règles millimétrées
                            </label>
                        </div>
                    </div>

                    <div style="background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:6px;padding:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;">
                        <div style="font-size:11px;color:#9da3b0;font-weight:600;">Aperçu Page 1 / ${pages.length} (${p0.paper.widthMm} × ${p0.paper.heightMm} mm)</div>
                        <svg width="${svgW}" height="${Math.min(310, svgH)}" viewBox="0 0 ${svgW} ${svgH}" style="border-radius:3px;box-shadow:0 6px 18px rgba(0,0,0,0.55);border:1px solid #353945;">
                            <rect x="0" y="0" width="${svgW}" height="${svgH}" fill="${bgHex}" />
                            ${p0.cells.map((c, idx) => `
                                <rect x="${(c.xMm * scale).toFixed(1)}" y="${(c.yMm * scale).toFixed(1)}" width="${(c.wMm * scale).toFixed(1)}" height="${(c.hMm * scale).toFixed(1)}" fill="${cellFill}" stroke="${strokeHex}" stroke-width="0.8" />
                                <text x="${((c.xMm + c.wMm * 0.5) * scale).toFixed(1)}" y="${((c.yMm + c.hMm * 0.54) * scale).toFixed(1)}" text-anchor="middle" fill="${strokeHex}" font-size="8" font-family="sans-serif">#${idx + 1}</text>
                            `).join('')}
                        </svg>
                        <div style="font-size:10.5px;color:#8c92a0;text-align:center;">
                            Total généré : <strong>${pages.length} page${pages.length > 1 ? 's' : ''} PDF 1.4</strong> (${photos.length} photo${photos.length > 1 ? 's' : ''})
                        </div>
                    </div>
                </div>
                <div class="modal-footer">
                    <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                    <button class="btn-primary accent-btn" id="pr-export-btn">📄 Générer & Exporter le PDF Multi-Pages</button>
                </div>
            </div>
        `);

        const syncDraft = () => {
            draft.paper = modal.querySelector('#pr-paper')?.value || 'a4';
            draft.orientation = modal.querySelector('#pr-orient')?.value || 'portrait';
            draft.mode = modal.querySelector('#pr-mode')?.value || 'contact_sheet';
            draft.rows = Math.max(1, Math.min(12, Number(modal.querySelector('#pr-rows')?.value) || 4));
            draft.cols = Math.max(1, Math.min(10, Number(modal.querySelector('#pr-cols')?.value) || 3));
            draft.marginMm = Math.max(0, Math.min(50, Number(modal.querySelector('#pr-margin')?.value) || 12));
            draft.gapMm = Math.max(0, Math.min(30, Number(modal.querySelector('#pr-gap')?.value) || 5));
            draft.aspectMode = modal.querySelector('#pr-aspect')?.value || 'fit';
            draft.paperBackground = modal.querySelector('#pr-bg')?.value || 'white';
            draft.identityPlate = modal.querySelector('#pr-plate')?.value || '';
            draft.watermarkText = modal.querySelector('#pr-wm')?.value || '';
            draft.showCaptions = !!modal.querySelector('#pr-captions')?.checked;
            draft.showPageNumbers = !!modal.querySelector('#pr-pagenum')?.checked;
            draft.showRulers = !!modal.querySelector('#pr-rulers')?.checked;
        };

        for (const sel of ['#pr-paper', '#pr-orient', '#pr-mode', '#pr-rows', '#pr-cols', '#pr-margin', '#pr-gap', '#pr-aspect', '#pr-bg']) {
            modal.querySelector(sel)?.addEventListener('change', () => {
                syncDraft();
                render();
            });
        }
        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#pr-export-btn')?.addEventListener('click', async () => {
            syncDraft();
            closeActiveModal();
            if (onExportPdf) await onExportPdf({ ...draft });
        });
    };

    render();
}

// ============================================================================
// Vague 4 · Diaporama Plein Écran 60 fps + Export Vidéo WebM & PDF
// ============================================================================

export function openSlideshowModal({
    photos = [],
    resolvePhotoUrl,
    onExportPdfFromSlideshow,
    onSaveWebmBytes,
    showToast,
}) {
    if (!photos.length) return;
    let slideDurationSec = 3.5;
    let transitionSec = 0.8;
    let shuffle = false;
    let loop = true;
    let playing = true;
    let elapsedSec = 0;
    let rafId = null;
    let lastTs = performance.now();

    const loadedImages = new Map();
    for (const p of photos) {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = resolvePhotoUrl ? resolvePhotoUrl(p) : (p.previewPath || '');
        loadedImages.set(p.id, img);
    }

    let timeline = buildSlideshowTimeline(photos, { slideDurationSec, transitionSec, shuffle, includeIntro: true, title: 'Kaona Frame' });

    const stopLoop = () => {
        if (rafId) cancelAnimationFrame(rafId);
        rafId = null;
    };

    const modal = mountModal(`
        <div class="modal-card" style="width:94vw;max-width:1260px;height:88vh;display:flex;flex-direction:column;background:#08090c;">
            <div class="modal-header" style="background:#0f1116;">
                <span class="modal-title">🎞 Diaporama Plein Écran (${photos.length} photos · Fondu enchaîné 60 fps)</span>
                <div style="display:flex;align-items:center;gap:8px;">
                    <label style="font-size:11px;color:#b8bcc6;">Durée :
                        <select id="ss-dur" class="form-select" style="width:74px;display:inline-block;height:26px;padding:0 6px;">
                            <option value="2">2 s</option>
                            <option value="3.5" selected>3,5 s</option>
                            <option value="5">5 s</option>
                            <option value="8">8 s</option>
                        </select>
                    </label>
                    <label style="font-size:11px;color:#b8bcc6;display:flex;align-items:center;gap:4px;cursor:pointer;">
                        <input type="checkbox" id="ss-shuffle" /> Aléatoire
                    </label>
                    <button class="btn-subtle" id="ss-export-webm-btn" title="Exporter le diaporama en vidéo WebM">🎬 Exporter Vidéo WebM</button>
                    <button class="btn-subtle" id="ss-export-pdf-btn" title="Exporter les diapositives en PDF">📄 Exporter PDF</button>
                    <button class="btn-subtle" id="ss-close-btn">✕</button>
                </div>
            </div>
            <div style="flex:1;display:flex;align-items:center;justify-content:center;background:#050608;position:relative;overflow:hidden;">
                <canvas id="ss-stage-canvas" width="1280" height="720" style="max-width:100%;max-height:100%;object-fit:contain;"></canvas>
            </div>
            <div class="modal-footer" style="justify-content:space-between;background:#0f1116;">
                <div style="display:flex;align-items:center;gap:8px;">
                    <button class="btn-primary" id="ss-play-btn" style="min-width:92px;">⏸ Pause</button>
                    <button class="btn-subtle" id="ss-restart-btn">⏮ Début</button>
                </div>
                <input type="range" id="ss-scrub" min="0" max="${timeline.totalDurationSec}" step="0.05" value="0" style="flex:1;margin:0 16px;" />
                <span id="ss-time-lbl" style="font-family:var(--font-mono);font-size:11px;color:#b8bcc6;">0.0 s / ${timeline.totalDurationSec.toFixed(1)} s</span>
            </div>
        </div>
    `);

    const canvas = modal.querySelector('#ss-stage-canvas');
    const ctx = canvas.getContext('2d');
    const scrubEl = modal.querySelector('#ss-scrub');
    const timeLbl = modal.querySelector('#ss-time-lbl');
    const playBtn = modal.querySelector('#ss-play-btn');

    const drawContain = (img, alpha = 1) => {
        if (!img || !img.complete || !img.naturalWidth) return;
        const cw = canvas.width;
        const ch = canvas.height;
        const scale = Math.min((cw - 40) / img.naturalWidth, (ch - 64) / img.naturalHeight);
        const dw = img.naturalWidth * scale;
        const dh = img.naturalHeight * scale;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, (cw - dw) * 0.5, (ch - dh) * 0.5 - 8, dw, dh);
        ctx.restore();
    };

    const drawAt = (tSec) => {
        ctx.fillStyle = '#07080b';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const state = evaluateSlideshowFrameAt(timeline, tSec);
        if (state.mode === 'intro') {
            ctx.fillStyle = `rgba(224, 164, 88, ${Math.sin(state.mix * Math.PI).toFixed(3)})`;
            ctx.font = '600 34px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('Kaona Frame', canvas.width * 0.5, canvas.height * 0.48);
            ctx.fillStyle = 'rgba(200,205,215,0.75)';
            ctx.font = '16px system-ui, sans-serif';
            ctx.fillText(`${photos.length} photographies`, canvas.width * 0.5, canvas.height * 0.55);
            return;
        }
        if (state.primary?.photo) {
            drawContain(loadedImages.get(state.primary.photo.id), state.mode === 'dissolve' ? (1 - state.mix) : 1);
        }
        if (state.mode === 'dissolve' && state.secondary?.photo) {
            drawContain(loadedImages.get(state.secondary.photo.id), state.mix);
        }
        const captionPhoto = (state.mix > 0.5 && state.secondary?.photo) ? state.secondary.photo : state.primary?.photo;
        if (captionPhoto) {
            ctx.fillStyle = 'rgba(225,228,236,0.82)';
            ctx.font = '13px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText(captionPhoto.fileName || '', canvas.width * 0.5, canvas.height - 16);
        }
    };

    const tick = (now) => {
        if (!document.body.contains(modal)) {
            stopLoop();
            return;
        }
        const dt = Math.min(0.1, (now - lastTs) / 1000);
        lastTs = now;
        if (playing) {
            elapsedSec += dt;
            if (elapsedSec >= timeline.totalDurationSec) {
                if (loop) elapsedSec = 0;
                else {
                    elapsedSec = timeline.totalDurationSec;
                    playing = false;
                    if (playBtn) playBtn.textContent = '▶ Lecture';
                }
            }
            if (scrubEl) scrubEl.value = String(elapsedSec);
            if (timeLbl) timeLbl.textContent = `${elapsedSec.toFixed(1)} s / ${timeline.totalDurationSec.toFixed(1)} s`;
        }
        drawAt(elapsedSec);
        rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const rebuild = () => {
        timeline = buildSlideshowTimeline(photos, { slideDurationSec, transitionSec, shuffle, includeIntro: true });
        elapsedSec = 0;
        if (scrubEl) scrubEl.max = String(timeline.totalDurationSec);
    };

    modal.querySelector('#ss-dur')?.addEventListener('change', (e) => {
        slideDurationSec = Number(e.target.value) || 3.5;
        rebuild();
    });
    modal.querySelector('#ss-shuffle')?.addEventListener('change', (e) => {
        shuffle = !!e.target.checked;
        rebuild();
    });
    playBtn?.addEventListener('click', () => {
        playing = !playing;
        playBtn.textContent = playing ? '⏸ Pause' : '▶ Lecture';
    });
    modal.querySelector('#ss-restart-btn')?.addEventListener('click', () => {
        elapsedSec = 0;
        playing = true;
        if (playBtn) playBtn.textContent = '⏸ Pause';
    });
    scrubEl?.addEventListener('input', (e) => {
        elapsedSec = Number(e.target.value) || 0;
        drawAt(elapsedSec);
    });
    modal.querySelector('#ss-export-pdf-btn')?.addEventListener('click', async () => {
        stopLoop();
        closeActiveModal();
        if (onExportPdfFromSlideshow) await onExportPdfFromSlideshow();
    });
    modal.querySelector('#ss-export-webm-btn')?.addEventListener('click', async () => {
        if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
            showToast?.('MediaRecorder WebM indisponible sur cette plateforme.');
            return;
        }
        showToast?.('Encodage vidéo WebM du diaporama en cours…');
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
        const stream = canvas.captureStream(30);
        const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
        const chunks = [];
        rec.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
        rec.onstop = async () => {
            const blob = new Blob(chunks, { type: 'video/webm' });
            const u8 = new Uint8Array(await blob.arrayBuffer());
            if (onSaveWebmBytes) await onSaveWebmBytes(u8);
        };
        elapsedSec = 0;
        playing = true;
        loop = false;
        rec.start();
        const checkDone = setInterval(() => {
            if (!playing || elapsedSec >= timeline.totalDurationSec - 0.05 || !document.body.contains(modal)) {
                clearInterval(checkDone);
                if (rec.state !== 'inactive') rec.stop();
            }
        }, 150);
    });
    modal.querySelector('#ss-close-btn')?.addEventListener('click', () => {
        stopLoop();
        closeActiveModal();
    });
}

// ============================================================================
// Vague 4 · Géotagging GPX, Personnes / Visages & Catalogue .lrcat / Surveillance
// ============================================================================

export function openGeoAndPeopleModal({
    photos = [],
    activePhoto = null,
    watchedFolders = [],
    onImportGpx,
    onAddFaceTag,
    onFilterByPerson,
    onImportLrcat,
    onAddWatchedFolder,
    onRemoveWatchedFolder,
}) {
    let tab = 'people'; // 'people' | 'gpx' | 'lrcat'
    let clockOffsetSec = 0;

    const render = () => {
        const people = groupPhotosByPeople(photos);
        const activeFaces = Array.isArray(activePhoto?.faceRegions) ? activePhoto.faceRegions : [];
        const activeGps = activePhoto?.gps || null;

        const modal = mountModal(`
            <div class="modal-card" style="width:650px;max-width:95vw;">
                <div class="modal-header">
                    <span class="modal-title">🌍 Personnes, Géolocalisation GPX & Catalogues .lrcat</span>
                    <button class="btn-subtle" id="modal-close-btn">✕</button>
                </div>
                <div class="modal-body" style="gap:12px;max-height:75vh;overflow-y:auto;">
                    <div style="display:flex;gap:6px;border-bottom:1px solid #282c36;padding-bottom:8px;">
                        <button class="${tab === 'people' ? 'btn-primary' : 'btn-subtle'}" data-tab="people">👤 Personnes & Visages (${people.length})</button>
                        <button class="${tab === 'gpx' ? 'btn-primary' : 'btn-subtle'}" data-tab="gpx">📍 Trace GPS .GPX & Lieux</button>
                        <button class="${tab === 'lrcat' ? 'btn-primary' : 'btn-subtle'}" data-tab="lrcat">📂 Catalogue .lrcat & Dossiers Surveillés</button>
                    </div>

                    ${tab === 'people' ? `
                        <div style="font-size:11.5px;color:#b8bcc6;line-height:1.45;">
                            Indexation 100 % locale compatible <code>mwg-rs:Regions</code> (XMP). Cliquez sur une personne pour filtrer la bibliothèque, ou identifiez un visage sur la photo active.
                        </div>
                        <div style="display:flex;flex-wrap:wrap;gap:8px;">
                            ${people.length ? people.map((p) => `
                                <button class="btn-subtle person-chip-btn" data-person="${escapeHtml(p.name)}" style="padding:6px 10px;display:flex;align-items:center;gap:6px;">
                                    <span>👤 <strong>${escapeHtml(p.name)}</strong></span>
                                    <span class="badge-pill">${p.count}</span>
                                </button>
                            `).join('') : '<div style="font-size:11.5px;color:#7e8494;">Aucune personne identifiée pour le moment.</div>'}
                        </div>
                        ${activePhoto ? `
                            <div style="background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:6px;padding:10px;display:flex;flex-direction:column;gap:8px;">
                                <div style="font-size:11.5px;font-weight:600;color:#e6e8ee;">Photo active : ${escapeHtml(activePhoto.fileName)} (${activeFaces.length} région${activeFaces.length > 1 ? 's' : ''})</div>
                                <div style="display:flex;gap:8px;">
                                    <input type="text" class="form-input" id="face-name-inp" placeholder="Nom de la personne (ex. Clara, Malo…)" style="flex:1;" />
                                    <button class="btn-primary" id="face-add-btn">+ Associer à cette photo</button>
                                </div>
                            </div>
                        ` : ''}
                    ` : ''}

                    ${tab === 'gpx' ? `
                        <div style="font-size:11.5px;color:#b8bcc6;line-height:1.45;">
                            Associe automatiquement les coordonnées GPS et l’altitude aux photos du catalogue par interpolation horodatée d’un fichier <code>.gpx</code>, suivi d’un <strong>géocodage inverse mondial 100 % hors-ligne</strong> (ville, pays, DMS).
                        </div>
                        ${activeGps ? `
                            <div style="padding:9px 12px;background:rgba(70,167,88,0.12);border:1px solid rgba(70,167,88,0.38);border-radius:5px;font-size:11.5px;color:#92eba6;">
                                📍 <strong>${escapeHtml(activePhoto.fileName)}</strong> : ${escapeHtml(activeGps.place?.label || '')} · <code>${escapeHtml(activeGps.place?.dms || `${activeGps.lat}, ${activeGps.lon}`)}</code> (${activeGps.ele || 0} m)
                            </div>
                        ` : ''}
                        <div class="form-row">
                            <label class="form-label">Décalage horloge boîtier photo (en secondes, si fuseau différent)</label>
                            <input type="number" class="form-input" id="gpx-offset-sec" value="${clockOffsetSec}" step="60" />
                        </div>
                        <div>
                            <button class="btn-primary accent-btn" id="gpx-import-btn">📍 Importer une trace GPS (.GPX) et géolocaliser les photos</button>
                        </div>
                    ` : ''}

                    ${tab === 'lrcat' ? `
                        <div style="background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:6px;padding:12px;display:flex;flex-direction:column;gap:8px;">
                            <div style="font-size:12px;font-weight:700;color:#e0a458;">Migration directe d'un catalogue Lightroom Classic (.lrcat)</div>
                            <div style="font-size:11px;color:#b8bcc6;line-height:1.45;">
                                Lit nativement en lecture seule la base SQLite <code>.lrcat</code> : importe vos photos, notes (★ 1–5), drapeaux Retenue/Rejetée, libellés couleur, collections et recettes de développement (Exposition, Contraste, TSL, Clarté, Grain…).
                            </div>
                            <div>
                                <button class="btn-primary accent-btn" id="lrcat-pick-btn">📥 Importer un catalogue Lightroom (.lrcat)…</button>
                            </div>
                        </div>

                        <div style="background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:6px;padding:12px;display:flex;flex-direction:column;gap:8px;">
                            <div style="display:flex;align-items:center;justify-content:space-between;">
                                <span style="font-size:12px;font-weight:700;color:#eceef4;">Dossiers Surveillés Temps Réel (Auto-Import)</span>
                                <button class="btn-subtle" id="watch-add-btn">+ Ajouter un dossier surveillé</button>
                            </div>
                            <div style="font-size:11px;color:#9da3b2;">
                                Dès qu’un boîtier captif (tethered) ou Nextcloud dépose un nouveau <code>.DNG / .CR3 / .JPG</code>, il apparaît automatiquement dans Kaona Frame.
                            </div>
                            ${watchedFolders.length ? watchedFolders.map((dir) => `
                                <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:4px;font-size:11px;">
                                    <code style="color:#cfd3de;">${escapeHtml(dir)}</code>
                                    <button class="btn-subtle watch-rm-btn" data-dir="${escapeHtml(dir)}" style="padding:2px 7px;font-size:10px;">Retirer</button>
                                </div>
                            `).join('') : '<div style="font-size:11px;color:#787e8e;">Aucun dossier surveillé personnalisé actif.</div>'}
                        </div>
                    ` : ''}
                </div>
                <div class="modal-footer">
                    <button class="btn-primary" id="modal-done-btn">Fermer</button>
                </div>
            </div>
        `);

        modal.querySelectorAll('[data-tab]').forEach((btn) => {
            btn.addEventListener('click', () => {
                tab = btn.dataset.tab;
                render();
            });
        });
        modal.querySelectorAll('.person-chip-btn').forEach((btn) => {
            btn.addEventListener('click', () => {
                const person = btn.dataset.person;
                closeActiveModal();
                onFilterByPerson?.(person);
            });
        });
        modal.querySelector('#face-add-btn')?.addEventListener('click', async () => {
            const name = modal.querySelector('#face-name-inp')?.value.trim();
            if (!name) return;
            await onAddFaceTag?.(name);
            render();
        });
        modal.querySelector('#gpx-import-btn')?.addEventListener('click', async () => {
            clockOffsetSec = Number(modal.querySelector('#gpx-offset-sec')?.value) || 0;
            closeActiveModal();
            await onImportGpx?.({ clockOffsetSeconds: clockOffsetSec });
        });
        modal.querySelector('#lrcat-pick-btn')?.addEventListener('click', async () => {
            closeActiveModal();
            await onImportLrcat?.();
        });
        modal.querySelector('#watch-add-btn')?.addEventListener('click', async () => {
            await onAddWatchedFolder?.();
            render();
        });
        modal.querySelectorAll('.watch-rm-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                await onRemoveWatchedFolder?.(btn.dataset.dir);
                render();
            });
        });
        modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
        modal.querySelector('#modal-done-btn')?.addEventListener('click', closeActiveModal);
    };

    render();
}

// ============================================================================
// Vagues 5 & 6 · Espace Dédié « Sélectionner et Masquer » + Segmentation Locale
// ============================================================================

export function openSelectAndMaskModal({
    rgba,
    initialMask,
    width,
    height,
    onApplyRefinedSelection,
}) {
    if (!rgba || !width || !height) return;
    let baseMask = initialMask && initialMask.length === width * height
        ? new Uint8Array(initialMask)
        : new Uint8Array(width * height).fill(255);

    const params = {
        viewMode: 'rubylith',
        radius: 5,
        smooth: 1,
        feather: 1,
        contrast: 20,
        shiftEdge: 0,
        decontaminate: true,
        decontaminateAmount: 80,
        outputMode: 'layer_mask', // 'selection' | 'layer_mask' | 'new_layer'
        promptText: '',
    };

    let latestRefinedMask = baseMask;

    const modal = mountModal(`
        <div class="modal-card" style="width:920px;max-width:96vw;">
            <div class="modal-header">
                <span class="modal-title">✂️ Sélectionner et Masquer — Détourage Cheveux, Décontamination & IA Locale Zéro-Cloud</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="display:grid;grid-template-columns:1fr 290px;gap:14px;max-height:78vh;overflow-y:auto;">
                <div style="display:flex;flex-direction:column;gap:8px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:6px;padding:10px;align-items:center;justify-content:center;">
                    <canvas id="sam-preview-canvas" width="${width}" height="${height}" style="max-width:100%;max-height:56vh;object-fit:contain;cursor:crosshair;border:1px solid #2b2f3a;"></canvas>
                    <div style="font-size:11px;color:#9aa0ae;">
                        Astuce : cliquez directement sur un objet dans l’aperçu pour le segmenter localement en Oklab, ou saisissez un prompt ci-contre (<code>ciel</code>, <code>sujet</code>, <code>végétation</code>, <code>eau</code>…).
                    </div>
                </div>

                <div style="display:flex;flex-direction:column;gap:9px;">
                    <div class="form-row">
                        <label class="form-label">Segmentation IA Locale (Prompt FR/EN hors-ligne)</label>
                        <div style="display:flex;gap:5px;">
                            <input type="text" class="form-input" id="sam-prompt" placeholder="ciel, sujet, peau, végétation…" />
                            <button class="btn-subtle" id="sam-run-prompt-btn">Isoler</button>
                        </div>
                    </div>

                    <div class="form-row">
                        <label class="form-label">Mode d’aperçu</label>
                        <select class="form-select" id="sam-view">
                            <option value="rubylith" selected>Rubylith (Masque rouge translucide)</option>
                            <option value="on_black">Sur fond Noir</option>
                            <option value="on_white">Sur fond Blanc</option>
                            <option value="checkerboard">Sur Damier Transparent</option>
                            <option value="bw_matte">Matte Alpha Noir & Blanc</option>
                        </select>
                    </div>

                    <div class="form-row">
                        <label class="form-label">Rayon de détection des bords / cheveux (<span id="sam-rad-v">5</span> px)</label>
                        <input type="range" id="sam-rad" min="1" max="18" value="5" />
                    </div>
                    <div class="form-row">
                        <label class="form-label">Contraste du contour (<span id="sam-cont-v">20</span> %)</label>
                        <input type="range" id="sam-cont" min="0" max="100" value="20" />
                    </div>
                    <div class="form-row">
                        <label class="form-label">Décalage du contour (<span id="sam-shift-v">0</span> %)</label>
                        <input type="range" id="sam-shift" min="-100" max="100" value="0" />
                    </div>
                    <div class="form-row">
                        <label class="form-label">Contour progressif / Lissage (<span id="sam-feath-v">1</span> px)</label>
                        <input type="range" id="sam-feath" min="0" max="8" value="1" />
                    </div>

                    <label style="display:flex;align-items:center;gap:7px;font-size:11.5px;color:#dfe2ea;cursor:pointer;margin-top:2px;">
                        <input type="checkbox" id="sam-decont" checked />
                        <span>Décontaminer les couleurs de frange</span>
                    </label>

                    <div class="form-row">
                        <label class="form-label">Sortie vers</label>
                        <select class="form-select" id="sam-out">
                            <option value="layer_mask" selected>Masque de fusion du calque actif</option>
                            <option value="new_layer">Nouveau calque détouré</option>
                            <option value="selection">Sélection active uniquement</option>
                        </select>
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary accent-btn" id="sam-apply-btn">✓ Appliquer le détourage affiné</button>
            </div>
        </div>
    `);

    const canvas = modal.querySelector('#sam-preview-canvas');
    const ctx = canvas.getContext('2d');

    const updatePreview = () => {
        params.viewMode = modal.querySelector('#sam-view')?.value || 'rubylith';
        params.radius = Number(modal.querySelector('#sam-rad')?.value) || 5;
        params.contrast = Number(modal.querySelector('#sam-cont')?.value) || 20;
        params.shiftEdge = Number(modal.querySelector('#sam-shift')?.value) || 0;
        params.feather = Number(modal.querySelector('#sam-feath')?.value) || 1;
        params.decontaminate = !!modal.querySelector('#sam-decont')?.checked;
        params.outputMode = modal.querySelector('#sam-out')?.value || 'layer_mask';

        modal.querySelector('#sam-rad-v').textContent = String(params.radius);
        modal.querySelector('#sam-cont-v').textContent = String(params.contrast);
        modal.querySelector('#sam-shift-v').textContent = String(params.shiftEdge);
        modal.querySelector('#sam-feath-v').textContent = String(params.feather);

        latestRefinedMask = refineSelectionEdgeMattingRgba(rgba, baseMask, width, height, {
            radius: params.radius,
            contrast: params.contrast,
            shiftEdge: params.shiftEdge,
            smooth: params.feather,
            feather: params.feather,
        });
        const srcPixels = params.decontaminate
            ? decontaminateEdgeColorsRgba(rgba, latestRefinedMask, width, height, 0.85)
            : rgba;
        const previewRgba = renderSelectAndMaskPreviewRgba(srcPixels, latestRefinedMask, width, height, params.viewMode);
        ctx.putImageData(new ImageData(previewRgba, width, height), 0, 0);
    };

    canvas.addEventListener('click', (ev) => {
        const rect = canvas.getBoundingClientRect();
        const cx = Math.round(((ev.clientX - rect.left) / Math.max(1, rect.width)) * (width - 1));
        const cy = Math.round(((ev.clientY - rect.top) / Math.max(1, rect.height)) * (height - 1));
        baseMask = segmentObjectAtPointOrPrompt(rgba, width, height, { clickX: cx, clickY: cy, tolerance: 0.20 });
        updatePreview();
    });

    modal.querySelector('#sam-run-prompt-btn')?.addEventListener('click', () => {
        const prompt = modal.querySelector('#sam-prompt')?.value.trim();
        if (!prompt) return;
        baseMask = segmentObjectAtPointOrPrompt(rgba, width, height, { prompt });
        updatePreview();
    });

    for (const sel of ['#sam-view', '#sam-rad', '#sam-cont', '#sam-shift', '#sam-feath', '#sam-decont', '#sam-out']) {
        modal.querySelector(sel)?.addEventListener('input', updatePreview);
        modal.querySelector(sel)?.addEventListener('change', updatePreview);
    }

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#sam-apply-btn')?.addEventListener('click', () => {
        const finalRgba = params.decontaminate
            ? decontaminateEdgeColorsRgba(rgba, latestRefinedMask, width, height, 0.85)
            : new Uint8ClampedArray(rgba);
        closeActiveModal();
        onApplyRefinedSelection?.({
            mask: latestRefinedMask,
            decontaminatedRgba: finalRgba,
            outputMode: params.outputMode,
        });
    });

    updatePreview();
}

// ============================================================================
// Vague 5 · Processeur d'Images Batch & Actions (.ATN)
// ============================================================================

export function openBatchImageProcessorModal({
    openTabCount = 1,
    importedActions = [],
    onImportAtnFile,
    onRunBatchProcessor,
}) {
    const modal = mountModal(`
        <div class="modal-card" style="width:540px;max-width:95vw;">
            <div class="modal-header">
                <span class="modal-title">Processeur d’Images Batch & Scripts d’Actions (.ATN)</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="gap:11px;">
                <div style="font-size:11.5px;color:#b8bcc6;line-height:1.45;">
                    Applique une action <code>.ATN</code> et/ou une conversion multi-formats (<code>.PNG</code>, <code>.ORA</code>, <code>.PSD</code>, <code>.HDR</code>) à l’ensemble des <strong>${openTabCount} document${openTabCount > 1 ? 's' : ''} ouvert${openTabCount > 1 ? 's' : ''}</strong> dans l’Atelier.
                </div>

                <div class="form-row">
                    <label class="form-label">1. Action (.ATN) à appliquer</label>
                    <div style="display:flex;gap:6px;">
                        <select class="form-select" id="bp-action-sel" style="flex:1;">
                            <option value="">(Aucune action — conversion / redimensionnement seul)</option>
                            <option value="builtin:auto-levels">Action intégrée : Niveaux Automatiques</option>
                            <option value="builtin:bw-contrast">Action intégrée : Noir & Blanc Contrasté</option>
                            <option value="builtin:warm-editorial">Action intégrée : Virage Éditorial Chaud</option>
                            ${importedActions.map((a, idx) => `<option value="atn:${idx}">[.ATN] ${escapeHtml(a.name)} (${a.steps?.length || 0} étapes)</option>`).join('')}
                        </select>
                        <button class="btn-subtle" id="bp-load-atn-btn">+ Charger .ATN</button>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                    <div class="form-row">
                        <label class="form-label">2. Format de sortie</label>
                        <select class="form-select" id="bp-format">
                            <option value="png" selected>PNG 8-bit sans perte (.png)</option>
                            <option value="ora">OpenRaster Multi-Calques (.ora)</option>
                            <option value="psd">PSD multi-calques (.psd)</option>
                            <option value="hdr">Radiance HDR 32-bit (.hdr)</option>
                        </select>
                    </div>
                    <div class="form-row">
                        <label class="form-label">3. Redimensionnement max (px, 0 = original)</label>
                        <input type="number" class="form-input" id="bp-maxdim" value="0" min="0" max="16384" step="100" />
                    </div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary accent-btn" id="bp-run-btn">⚡ Exécuter sur les ${openTabCount} document${openTabCount > 1 ? 's' : ''}</button>
            </div>
        </div>
    `);

    modal.querySelector('#bp-load-atn-btn')?.addEventListener('click', async () => {
        closeActiveModal();
        await onImportAtnFile?.();
    });
    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#bp-run-btn')?.addEventListener('click', async () => {
        const actionId = modal.querySelector('#bp-action-sel')?.value || '';
        const format = modal.querySelector('#bp-format')?.value || 'png';
        const maxDim = Number(modal.querySelector('#bp-maxdim')?.value) || 0;
        closeActiveModal();
        await onRunBatchProcessor?.({ actionId, format, maxDim });
    });
}

// ============================================================================
// v2.0 · Fusion HDR Multi-Exposition 32-bit, Renommage par Lots (F2),
//        Heure de Capture & Filtre RAW Non-Destructif (Ctrl+Shift+A)
// ============================================================================

export function openHdrMergeModal({
    selectedPhotos = [],
    onRunHdrMerge,
    onMergeHdr,
}) {
    const count = selectedPhotos.length;
    const modal = mountModal(`
        <div class="modal-card" style="width:540px;max-width:95vw;">
            <div class="modal-header">
                <span class="modal-title">☀️ Fusion HDR Multi-Exposition 32-bit Float (${Math.max(1, count)} pose${count > 1 ? 's' : ''})</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="gap:11px;">
                <div style="font-size:11.5px;color:#b8bcc6;line-height:1.45;">
                    Fusionne les expositions bracketées (<code>-2 EV / 0 EV / +2 EV</code>…) en carte de radiance linéaire <strong>32-bit Float</strong> selon Debevec-Malik avec alignement automatique Greg Ward MTB et suppression des fantômes en mouvement.
                </div>

                <div style="display:flex;flex-wrap:wrap;gap:6px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:5px;padding:8px;">
                    ${selectedPhotos.slice(0, 9).map((p, idx) => `
                        <span class="badge-pill" style="background:#1c2029;color:#dfe3ec;">
                            #${idx + 1} · ${escapeHtml(p.fileName || p.name || `Pose ${idx + 1}`)}
                            ${p.shutter || p.shutterSpeed ? ` · ${escapeHtml(String(p.shutter || p.shutterSpeed))}` : ''}
                        </span>
                    `).join('')}
                </div>

                <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#e6e8ee;cursor:pointer;">
                    <input type="checkbox" id="hdr-align-chk" checked />
                    <span>Alignement automatique à main levée (Greg Ward Median Threshold Bitmap)</span>
                </label>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                    <div class="form-row">
                        <label class="form-label">Correction des fantômes (Deghosting)</label>
                        <select class="form-select" id="hdr-deghost-sel">
                            <option value="0">Aucune (Trépied fixe)</option>
                            <option value="0.35">Faible (Feuillage léger)</option>
                            <option value="0.65" selected>Moyenne (Scène extérieure)</option>
                            <option value="0.90">Élevée (Passants / véhicules)</option>
                        </select>
                    </div>
                    <div class="form-row">
                        <label class="form-label">Destination de la fusion</label>
                        <select class="form-select" id="hdr-dest-sel">
                            <option value="catalog" selected>Importer le Master HDR 32-bit au Catalogue</option>
                            <option value="studio_32bit">Ouvrir directement dans l’Atelier en 32-bit Float</option>
                            <option value="exr_disk">Exporter en Master OpenEXR 32-bit (.exr)</option>
                            <option value="tiff16_disk">Exporter en TIFF 16-bit linéaire (.tiff)</option>
                        </select>
                    </div>
                </div>

                <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:#e0a458;cursor:pointer;">
                    <input type="checkbox" id="hdr-autotone-chk" checked />
                    <span>Appliquer le Tone Mapping Local Guidé automatique sur l’aperçu fusionné</span>
                </label>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary accent-btn" id="hdr-merge-run-btn" ${count < 1 ? 'disabled' : ''}>☀️ Fusionner en HDR 32-bit</button>
            </div>
        </div>
    `);

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#hdr-merge-run-btn')?.addEventListener('click', async () => {
        const alignMtb = !!modal.querySelector('#hdr-align-chk')?.checked;
        const deghostStrength = Number(modal.querySelector('#hdr-deghost-sel')?.value ?? 0.65);
        const destination = modal.querySelector('#hdr-dest-sel')?.value || 'catalog';
        const autoTone = !!modal.querySelector('#hdr-autotone-chk')?.checked;
        closeActiveModal();
        if (onMergeHdr) {
            await onMergeHdr({
                autoAlign: alignMtb,
                deghostStrength,
                baseToneMap: autoTone,
                outputMode: destination,
            });
        } else {
            await onRunHdrMerge?.({ alignMtb, deghostStrength, destination, autoTone });
        }
    });
}

export function openBatchRenameModal({
    selectedPhotos = [],
    onConfirmBatchRename,
    onConfirmRename,
}) {
    if (!selectedPhotos.length) return;
    let template = BATCH_RENAME_PRESETS[0].template;
    let customText = 'Shooting_Kaona';
    let startSequence = 1;

    const modal = mountModal(`
        <div class="modal-card" style="width:580px;max-width:95vw;">
            <div class="modal-header">
                <span class="modal-title">🏷️ Renommer ${selectedPhotos.length} photo${selectedPhotos.length > 1 ? 's' : ''} par lots (F2)</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="gap:10px;">
                <div style="font-size:11px;color:#aeb3c0;line-height:1.45;">
                    Renomme proprement les fichiers originaux sur votre disque dur <strong>ainsi que leurs fichiers sidecar <code>.xmp</code> associés</strong>, sans casser les liens du catalogue SQLite.
                </div>

                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
                    <div class="form-row">
                        <label class="form-label">Préréglage de nommage</label>
                        <select class="form-select" id="br-preset-sel">
                            ${BATCH_RENAME_PRESETS.map((p) => `<option value="${escapeHtml(p.template)}">${escapeHtml(p.label)} (${escapeHtml(p.template)})</option>`).join('')}
                        </select>
                    </div>
                    <div class="form-row">
                        <label class="form-label">Gabarit libre (<code>{date}</code>, <code>{custom}</code>, <code>{seq:4}</code>, <code>{camera}</code>, <code>{iso}</code>)</label>
                        <input type="text" class="form-input" id="br-template-inp" value="${escapeHtml(template)}" />
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:1fr 130px;gap:10px;">
                    <div class="form-row">
                        <label class="form-label">Texte personnalisé (<code>{custom}</code>)</label>
                        <input type="text" class="form-input" id="br-custom-inp" value="${escapeHtml(customText)}" />
                    </div>
                    <div class="form-row">
                        <label class="form-label">N° de départ</label>
                        <input type="number" class="form-input" id="br-seq-inp" value="1" min="1" max="999999" />
                    </div>
                </div>

                <div style="background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:5px;padding:8px 10px;max-height:185px;overflow-y:auto;">
                    <div style="font-size:10.5px;font-weight:700;color:#9da3b2;margin-bottom:6px;text-transform:uppercase;">Aperçu en direct (sans collision) :</div>
                    <div id="br-preview-list" style="display:flex;flex-direction:column;gap:4px;font-family:var(--font-mono);font-size:11px;"></div>
                </div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary accent-btn" id="br-confirm-btn">✓ Renommer sur le disque (+ .xmp)</button>
            </div>
        </div>
    `);

    const previewEl = modal.querySelector('#br-preview-list');
    let latestPlan = [];

    const updatePreview = () => {
        template = modal.querySelector('#br-template-inp')?.value.trim() || '{custom}_{seq:4}';
        customText = modal.querySelector('#br-custom-inp')?.value.trim() || 'Kaona';
        startSequence = Math.max(1, parseInt(modal.querySelector('#br-seq-inp')?.value, 10) || 1);
        latestPlan = formatBatchRenamePlan(selectedPhotos, { template, customText, startSequence });
        if (previewEl) {
            previewEl.innerHTML = latestPlan.slice(0, 30).map((row) => `
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid #1b1e27;padding-bottom:3px;">
                    <span style="color:#8b91a0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(row.oldName)}</span>
                    <span style="color:#e0a458;">→</span>
                    <span style="color:#8ce8a0;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(row.newName)}</span>
                </div>
            `).join('');
        }
    };

    modal.querySelector('#br-preset-sel')?.addEventListener('change', (e) => {
        const inp = modal.querySelector('#br-template-inp');
        if (inp) inp.value = e.target.value;
        updatePreview();
    });
    for (const sel of ['#br-template-inp', '#br-custom-inp', '#br-seq-inp']) {
        modal.querySelector(sel)?.addEventListener('input', updatePreview);
    }

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#br-confirm-btn')?.addEventListener('click', async () => {
        updatePreview();
        closeActiveModal();
        await (onConfirmBatchRename || onConfirmRename)?.(latestPlan);
    });

    updatePreview();
}

export function openCaptureTimeModal({
    selectedPhotos = [],
    onConfirmShiftCaptureTime,
    onConfirmShift,
}) {
    if (!selectedPhotos.length) return;
    const firstIso = selectedPhotos[0].capturedAt || new Date().toISOString();

    const modal = mountModal(`
        <div class="modal-card" style="width:480px;max-width:95vw;">
            <div class="modal-header">
                <span class="modal-title">🕒 Modifier l’heure de capture (${selectedPhotos.length} photo${selectedPhotos.length > 1 ? 's' : ''})</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="gap:10px;">
                <div style="font-size:11.5px;color:#b8bcc6;line-height:1.45;">
                    Corrige un décalage de fuseau horaire ou synchronise les horloges de plusieurs boîtiers en conservant les intervalles exacts entre chaque déclenchement.
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;">
                    <div class="form-row">
                        <label class="form-label">Heures (±)</label>
                        <input type="number" class="form-input" id="ct-hours" value="0" min="-48" max="48" step="1" />
                    </div>
                    <div class="form-row">
                        <label class="form-label">Minutes (±)</label>
                        <input type="number" class="form-input" id="ct-mins" value="0" min="-59" max="59" step="1" />
                    </div>
                    <div class="form-row">
                        <label class="form-label">Secondes (±)</label>
                        <input type="number" class="form-input" id="ct-secs" value="0" min="-59" max="59" step="1" />
                    </div>
                </div>
                <div id="ct-preview-box" style="padding:8px 10px;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:5px;font-family:var(--font-mono);font-size:11px;color:#d6dae4;"></div>
            </div>
            <div class="modal-footer">
                <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                <button class="btn-primary accent-btn" id="ct-apply-btn">✓ Appliquer le décalage horaire</button>
            </div>
        </div>
    `);

    const previewBox = modal.querySelector('#ct-preview-box');
    let latestPlan = [];
    const update = () => {
        const hoursOffset = Number(modal.querySelector('#ct-hours')?.value) || 0;
        const minutesOffset = Number(modal.querySelector('#ct-mins')?.value) || 0;
        const secondsOffset = Number(modal.querySelector('#ct-secs')?.value) || 0;
        latestPlan = shiftCaptureTimestamps(selectedPhotos, { hoursOffset, minutesOffset, secondsOffset });
        if (previewBox && latestPlan[0]) {
            previewBox.innerHTML = `1re photo : <code>${escapeHtml(firstIso)}</code> → <strong style="color:#8ce8a0;">${escapeHtml(latestPlan[0].newCapturedAt)}</strong>`;
        }
    };
    for (const sel of ['#ct-hours', '#ct-mins', '#ct-secs']) {
        modal.querySelector(sel)?.addEventListener('input', update);
    }
    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#ct-apply-btn')?.addEventListener('click', async () => {
        const hoursOffset = Number(modal.querySelector('#ct-hours')?.value) || 0;
        const minutesOffset = Number(modal.querySelector('#ct-mins')?.value) || 0;
        const secondsOffset = Number(modal.querySelector('#ct-secs')?.value) || 0;
        update();
        closeActiveModal();
        if (onConfirmShift) {
            await onConfirmShift({
                mode: 'offset',
                offsetSeconds: hoursOffset * 3600 + minutesOffset * 60 + secondsOffset,
                hoursOffset,
                minutesOffset,
                secondsOffset,
                updates: latestPlan,
            });
        } else {
            await onConfirmShiftCaptureTime?.(latestPlan);
        }
    });
    update();
}

export function openRawFilterModal({
    layerName,
    layer = null,
    studio = null,
    rgba,
    width,
    height,
    initialSettings = null,
    onApplyRawFilter,
    onCommitFilter,
}) {
    const srcRgba = rgba || layer?.rgba;
    const srcW = width || layer?.width || studio?.width;
    const srcH = height || layer?.height || studio?.height;
    const effLayerName = layerName || layer?.name || 'Calque';
    const effInit = initialSettings || layer?.cameraRawFilter || null;
    if (!srcRgba || !srcW || !srcH) return;
    const settings = {
        ...defaultDevelopSettings(),
        ...(effInit || {}),
        localToneMapping: true,
    };

    // Générer une miniature de travail rapide (max 560 px) pour un aperçu 60 fps fluide
    const maxPrev = 560;
    const scale = Math.min(1, maxPrev / Math.max(srcW, srcH));
    const pw = Math.max(1, Math.round(srcW * scale));
    const ph = Math.max(1, Math.round(srcH * scale));
    const prevSrc = new Uint8Array(pw * ph * 4);
    for (let y = 0; y < ph; y++) {
        const sy = Math.min(srcH - 1, Math.floor(y / scale));
        for (let x = 0; x < pw; x++) {
            const sx = Math.min(srcW - 1, Math.floor(x / scale));
            const sp = (sy * srcW + sx) * 4;
            const dp = (y * pw + x) * 4;
            prevSrc[dp] = srcRgba[sp];
            prevSrc[dp + 1] = srcRgba[sp + 1];
            prevSrc[dp + 2] = srcRgba[sp + 2];
            prevSrc[dp + 3] = srcRgba[sp + 3];
        }
    }

    const sliders = [
        { key: 'wbKelvin', label: 'Température (K)', min: 2000, max: 14000, step: 50, def: 5500 },
        { key: 'tint', label: 'Teinte', min: -100, max: 100, step: 1, def: 0 },
        { key: 'exposure', label: 'Exposition (EV)', min: -4, max: 4, step: 0.05, def: 0 },
        { key: 'contrast', label: 'Contraste', min: -100, max: 100, step: 1, def: 0 },
        { key: 'highlights', label: 'Hautes lumières (Guidé)', min: -100, max: 100, step: 1, def: 0 },
        { key: 'shadows', label: 'Ombres (Guidé)', min: -100, max: 100, step: 1, def: 0 },
        { key: 'whites', label: 'Blancs', min: -100, max: 100, step: 1, def: 0 },
        { key: 'blacks', label: 'Noirs', min: -100, max: 100, step: 1, def: 0 },
        { key: 'texture', label: 'Texture', min: -100, max: 100, step: 1, def: 0 },
        { key: 'clarity', label: 'Clarté', min: -100, max: 100, step: 1, def: 0 },
        { key: 'dehaze', label: 'Correction du voile', min: -100, max: 100, step: 1, def: 0 },
        { key: 'vibrance', label: 'Vibrance', min: -100, max: 100, step: 1, def: 0 },
        { key: 'saturation', label: 'Saturation', min: -100, max: 100, step: 1, def: 0 },
        { key: 'grainAmount', label: 'Grain Argentique', min: 0, max: 100, step: 1, def: 0 },
        { key: 'vignette', label: 'Vignette Optique', min: 0, max: 100, step: 1, def: 0 },
    ];

    const modal = mountModal(`
        <div class="modal-card" style="width:940px;max-width:96vw;">
            <div class="modal-header">
                <span class="modal-title">🎞️ Filtre RAW Non-Destructif (Ctrl+Shift+A) — « ${escapeHtml(effLayerName)} »</span>
                <button class="btn-subtle" id="modal-close-btn">✕</button>
            </div>
            <div class="modal-body" style="display:grid;grid-template-columns:1fr 310px;gap:14px;max-height:78vh;overflow:hidden;">
                <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;background:var(--kg-hover,rgba(255,255,255,0.05));border:1px solid var(--kg-line,rgba(255,255,255,0.08));border-radius:6px;padding:10px;overflow:hidden;">
                    <canvas id="rawf-prev-canvas" width="${pw}" height="${ph}" style="max-width:100%;max-height:60vh;object-fit:contain;border:1px solid #2b303d;"></canvas>
                    <div style="font-size:11px;color:#989fae;margin-top:6px;">
                        Smart Filter rééditable à l’infini · Canal Alpha du calque intégralement préservé · Tone Mapping Local Guidé actif
                    </div>
                </div>
                <div style="display:flex;flex-direction:column;gap:7px;overflow-y:auto;padding-right:4px;">
                    ${sliders.map((s) => {
                        const val = settings[s.key] ?? s.def;
                        return `
                            <div style="display:flex;flex-direction:column;gap:2px;">
                                <div style="display:flex;justify-content:space-between;font-size:11px;color:#d6dae4;">
                                    <span>${escapeHtml(s.label)}</span>
                                    <code id="rawf-val-${s.key}" style="color:#e0a458;">${val}</code>
                                </div>
                                <input type="range" data-rawf-key="${s.key}" min="${s.min}" max="${s.max}" step="${s.step}" value="${val}" />
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
            <div class="modal-footer" style="justify-content:space-between;">
                <button class="btn-subtle" id="rawf-reset-btn">↺ Réinitialiser le filtre RAW</button>
                <div style="display:flex;gap:8px;">
                    <button class="btn-subtle" id="modal-cancel-btn">Annuler</button>
                    <button class="btn-primary accent-btn" id="rawf-apply-btn">✓ Appliquer le filtre RAW dynamique</button>
                </div>
            </div>
        </div>
    `);

    const canvas = modal.querySelector('#rawf-prev-canvas');
    const ctx = canvas.getContext('2d');

    const renderPreview = () => {
        if (Math.abs((settings.wbKelvin || 5500) - 5500) > 40) {
            settings.wbMode = 'custom';
        }
        const out = applyRawFilterToRgba(prevSrc, pw, ph, settings);
        ctx.putImageData(new ImageData(new Uint8ClampedArray(out.buffer, out.byteOffset, pw * ph * 4), pw, ph), 0, 0);
    };

    modal.querySelectorAll('[data-rawf-key]').forEach((inp) => {
        inp.addEventListener('input', () => {
            const k = inp.dataset.acrKey;
            const v = Number(inp.value);
            settings[k] = v;
            const lbl = modal.querySelector(`#rawf-val-${k}`);
            if (lbl) lbl.textContent = String(v);
            renderPreview();
        });
    });

    modal.querySelector('#rawf-reset-btn')?.addEventListener('click', () => {
        const fresh = defaultDevelopSettings();
        for (const s of sliders) {
            settings[s.key] = fresh[s.key] ?? s.def;
            const inp = modal.querySelector(`[data-rawf-key="${s.key}"]`);
            if (inp) inp.value = String(settings[s.key]);
            const lbl = modal.querySelector(`#rawf-val-${s.key}`);
            if (lbl) lbl.textContent = String(settings[s.key]);
        }
        renderPreview();
    });

    modal.querySelector('#modal-close-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#modal-cancel-btn')?.addEventListener('click', closeActiveModal);
    modal.querySelector('#rawf-apply-btn')?.addEventListener('click', () => {
        if (Math.abs((settings.wbKelvin || 5500) - 5500) > 40) settings.wbMode = 'custom';
        closeActiveModal();
        (onApplyRawFilter || onCommitFilter)?.({ ...settings });
    });

    renderPreview();
}


