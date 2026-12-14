'use client';

// Viewer side of a /visuals live WebRTC broadcast (broadcast.js has the studio side).

import { useEffect, useRef, useState } from 'react';
import { ICE_SERVERS, waitForIce } from './broadcast';
import { useI18n } from './i18n';
import { publicAsset } from './frameEmbed.js';

export default function LiveViewer({ id }) {
    const { lang, dir, setLang, t, tx } = useI18n();
    const videoRef = useRef(null);
    const [status, setStatus] = useState('joining');
    const [hint, setHint] = useState(true);

    const messages = {
        joining: t('live.connecting'),
        waiting: tx('En attente de la diffusion…', 'Waiting for broadcast stream…'),
        connecting: t('live.connecting'),
        offair: tx('La diffusion est en pause. Elle reprendra ici.', 'Broadcast is paused. It will resume automatically.'),
        ended: t('live.ended'),
        full: tx('Ce direct est complet pour le moment.', 'This live room is currently full.'),
        error: tx('Connexion impossible. Nouvel essai dans quelques secondes…', 'Connection lost. Retrying in a few seconds…'),
    };

    useEffect(() => {
        let stopped = false;
        let pc = null;
        let viewerId = null;
        let timer = 0;
        const base = `/api/live/${encodeURIComponent(id)}`;
        const wait = (ms) => new Promise((r) => {
            timer = setTimeout(r, ms);
        });
        const post = (body) => fetch(base, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const status_ = async () => {
            const r = await fetch(`${base}?viewer=${viewerId}`, { cache: 'no-store' }).catch(() => null);
            const data = r ? await r.json().catch(() => ({})) : {};
            return { gone: r?.status === 404 || !!data.ended, ...data };
        };

        const session = async () => {
            while (!stopped) {
                pc?.close();
                pc = null;
                const res = await post({ action: 'join' }).catch(() => null);
                if (stopped) return;
                if (!res) {
                    setStatus('error');
                    await wait(4000);
                    continue;
                }
                if (res.status === 404 || res.status === 410) {
                    setStatus('ended');
                    return;
                }
                if (!res.ok) {
                    setStatus(res.status === 409 ? 'full' : 'error');
                    await wait(8000);
                    continue;
                }
                viewerId = (await res.json()).viewerId;
                setStatus('waiting');
                let offer = null;
                while (!stopped && !offer) {
                    const s = await status_();
                    if (s.gone) {
                        setStatus('ended');
                        return;
                    }
                    if (!s.known) break;
                    setStatus(s.live ? 'connecting' : 'offair');
                    offer = s.offer;
                    if (!offer) await wait(1000);
                }
                if (stopped || !offer) continue;

                const thisPc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
                pc = thisPc;
                thisPc.ontrack = (e) => {
                    const v = videoRef.current;
                    if (!v) return;
                    v.srcObject = e.streams[0] || new MediaStream([e.track]);
                    v.play().catch(() => {});
                    setStatus('live');
                };
                try {
                    await thisPc.setRemoteDescription({ type: 'offer', sdp: offer });
                    await thisPc.setLocalDescription(await thisPc.createAnswer());
                    await waitForIce(thisPc);
                    const sent = await post({ action: 'answer', viewerId, sdp: thisPc.localDescription.sdp });
                    if (!sent.ok) throw new Error(`answer: HTTP ${sent.status}`);
                } catch {
                    setStatus('error');
                    await wait(3000);
                    continue;
                }

                const started = Date.now();
                while (!stopped && pc === thisPc) {
                    await wait(2000);
                    const state = thisPc.connectionState;
                    if (state === 'failed' || state === 'closed' || (state !== 'connected' && Date.now() - started > 15000)) break;
                    const s = await status_();
                    if (s.gone) {
                        setStatus('ended');
                        thisPc.close();
                        return;
                    }
                    if (s.known === false) break;
                    if (state === 'connected') setStatus(s.live ? 'live' : 'offair');
                }
                if (!stopped) setStatus('connecting');
            }
        };
        session();

        const leave = () => {
            if (!viewerId) return;
            try {
                navigator.sendBeacon?.(base, JSON.stringify({ action: 'leave', viewerId }));
            } catch {
                // Ignored
            }
        };
        window.addEventListener('pagehide', leave);
        return () => {
            stopped = true;
            clearTimeout(timer);
            window.removeEventListener('pagehide', leave);
            leave();
            pc?.close();
        };
    }, [id]);

    useEffect(() => {
        if (!hint || status !== 'live') return undefined;
        const timer = setTimeout(() => setHint(false), 4000);
        return () => clearTimeout(timer);
    }, [status, hint]);

    const fullscreen = () => {
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        else document.documentElement.requestFullscreen().catch(() => {});
    };

    return (
        <main lang={lang} dir={dir} className="fixed inset-0 z-[60] bg-black text-white" onDoubleClick={fullscreen} onMouseMove={() => setHint(true)}>
            <video ref={videoRef} className="h-full w-full object-contain" autoPlay playsInline muted />
            {status !== 'live' && (
                <p className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-sm text-white/70">{messages[status]}</p>
            )}
            {(hint || status !== 'live') && (
                <div className="absolute inset-x-0 top-0 flex items-center justify-between p-4 text-[12px] text-white/60">
                    <span className="flex items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                            src={publicAsset('kaona-create-icon.png')}
                            alt="Kaona Frame"
                            className="h-5 w-5 rounded border border-white/15 object-cover"
                        />
                        <span className="font-semibold text-white/85">Kaona Frame</span> ·{' '}
                        {status === 'live' ? <span className="text-red-400">● {t('live.onAir')}</span> : t('live.onAir')}
                    </span>
                    <span className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => setLang(lang === 'fr' ? 'en' : 'fr')}
                            className="rounded-md border border-white/20 px-2 py-1 hover:text-white"
                            aria-label={tx('Langue : passer en anglais', 'Language: switch to French')}
                            title={tx('Langue : passer en anglais', 'Language: switch to French')}
                        >
                            <span className={lang === 'en' ? 'text-white' : 'text-white/40'}>EN</span>
                            <span className="text-white/25"> / </span>
                            <span className={lang === 'fr' ? 'text-white' : 'text-white/40'}>FR</span>
                        </button>
                        <button type="button" onClick={fullscreen} className="rounded-md border border-white/20 px-2 py-1 hover:text-white">
                            {t('top.fullscreen')}
                        </button>
                    </span>
                </div>
            )}
        </main>
    );
}
