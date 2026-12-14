// Live broadcast of the /visuals preview, the studio's side.
//
// The preview canvas becomes a video stream (captureStream), sent to each
// viewer over its own WebRTC connection, straight from this computer: the
// site only passes the connection details along (/api/live, see
// src/lib/liveSessions.js). Each viewer costs one upload stream at the
// chosen bitrate, so a home connection carries a handful of viewers.
//
// Connections are made without a relay server (STUN only): most networks
// connect, a few strict ones (some offices, some mobile carriers) cannot.

export const ICE_SERVERS = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
const POLL_MS = 1000;

// The full offer or answer, with every network route found: sent in one
// go rather than trickled, which keeps the exchange to two messages.
export function waitForIce(pc, ms = 2500) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return new Promise((resolve) => {
        const done = () => {
            pc.removeEventListener('icegatheringstatechange', check);
            clearTimeout(timer);
            resolve();
        };
        const check = () => {
            if (pc.iceGatheringState === 'complete') done();
        };
        const timer = setTimeout(done, ms);
        pc.addEventListener('icegatheringstatechange', check);
    });
}

/**
 * Starts broadcasting `canvas`. Resolves to a controller { id, link, stop(),
 * setBitrate(bps) }, or rejects (401 when the admin session is missing).
 * onChange({ viewers, connected }) is called as viewers come and go.
 */
export async function startBroadcast({ canvas, bitrate = 8e6, fps = 60, onChange, onEnded }) {
    const res = await fetch('/api/live', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (!res.ok) {
        const err = new Error(res.status === 401 ? 'login' : (await res.json().catch(() => ({}))).error || `HTTP ${res.status}`);
        err.status = res.status;
        throw err;
    }
    const { id, key } = await res.json();
    const stream = canvas.captureStream(fps);
    const track = stream.getVideoTracks()[0];
    // Smooth motion over sharp detail when the bandwidth runs short.
    if (track) track.contentHint = 'motion';
    const peers = new Map(); // viewer id -> RTCPeerConnection
    let maxBitrate = bitrate;
    let stopped = false;
    let timer = 0;

    const api = (body, keepalive = false) => fetch(`/api/live/${id}`, {
        method: 'POST',
        keepalive,
        headers: { 'Content-Type': 'application/json', 'X-Live-Key': key },
        body: JSON.stringify(body),
    });

    const report = () => {
        let connected = 0;
        for (const pc of peers.values()) if (pc.connectionState === 'connected') connected++;
        onChange?.({ viewers: peers.size, connected });
    };

    const applyBitrate = async (pc) => {
        for (const sender of pc.getSenders()) {
            const p = sender.getParameters();
            if (!p.encodings?.length) p.encodings = [{}];
            p.encodings[0].maxBitrate = maxBitrate;
            p.encodings[0].maxFramerate = fps;
            // Short of bandwidth, give up a little of both rather than
            // dropping to a postage stamp or to a slideshow.
            p.degradationPreference = 'balanced';
            try {
                await sender.setParameters(p);
            } catch {
                // Some browsers refuse before the connection is up: retried then.
            }
        }
    };

    const connect = async (viewerId) => {
        const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
        peers.set(viewerId, pc);
        pc.addTransceiver(track, { direction: 'sendonly', streams: [stream], sendEncodings: [{ maxBitrate, maxFramerate: fps }] });
        pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'connected') applyBitrate(pc);
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
                pc.close();
                peers.delete(viewerId);
            }
            report();
        };
        await pc.setLocalDescription(await pc.createOffer());
        await waitForIce(pc);
        await api({ action: 'offer', viewerId, sdp: pc.localDescription.sdp });
        report();
    };

    const poll = async () => {
        if (stopped) return;
        try {
            const r = await fetch(`/api/live/${id}?role=broadcaster`, { headers: { 'X-Live-Key': key }, cache: 'no-store' });
            if (r.status === 404 || r.status === 410) {
                // The server forgot the session (a restart): the link is dead.
                stop(false);
                onEnded?.();
                return;
            }
            const data = await r.json();
            const present = new Set();
            for (const v of data.viewers || []) {
                present.add(v.id);
                const pc = peers.get(v.id);
                if (!pc && !v.offered) connect(v.id).catch(() => peers.delete(v.id));
                else if (pc && v.answer && pc.signalingState === 'have-local-offer') {
                    pc.setRemoteDescription({ type: 'answer', sdp: v.answer }).catch(() => {});
                }
            }
            for (const [vid, pc] of peers) {
                if (!present.has(vid)) {
                    pc.close();
                    peers.delete(vid);
                }
            }
            report();
        } catch {
            // A missed poll: the next one catches up.
        }
        if (!stopped) timer = setTimeout(poll, POLL_MS);
    };

    const stop = (tell = true) => {
        if (stopped) return;
        stopped = true;
        clearTimeout(timer);
        for (const pc of peers.values()) pc.close();
        peers.clear();
        track?.stop();
        // keepalive: sent even when the page is closing.
        if (tell) api({ action: 'end' }, true).catch(() => {});
        report();
    };

    poll();
    return {
        id,
        link: `${window.location.origin}/visuals/live/${id}`,
        stop,
        setBitrate(bps) {
            maxBitrate = bps;
            for (const pc of peers.values()) applyBitrate(pc);
        },
    };
}
