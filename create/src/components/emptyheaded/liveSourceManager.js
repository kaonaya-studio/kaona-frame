// Live Real-Time Video & Audio Source Manager for Kaona Create v1.7.0:
// - Captures Application Windows, Browser Tabs playing YouTube, Full Monitors,
//   USB Webcams, and HDMI Capture Cards (Elgato / Cam Link / Blackmagic / OBS).
// - Feeds live <video> elements directly into the WebGL2 compositor (59 GPU FX,
//   Chroma Key Pro, Track Mattes, 2.5D Camera & Scopes).
// - Extracts real-time FFT + Waveform data via WebAudio AnalyserNode (without
//   speaker feedback) to drive audio modulation and the GPU Audio Visualizer.
// - Supports baking any live segment into a permanent project clip via MediaRecorder.

const HDMI_CAPTURE_KEYWORDS = /cam\s*link|elgato|hdmi|capture|blackmagic|aver|magewell|obs\s*virtual|atem|uvc/i;

export function isLikelyCaptureCard(label = '') {
    return HDMI_CAPTURE_KEYWORDS.test(String(label || ''));
}

export async function listLiveMediaDevices({ promptPermission = false } = {}) {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
        return { videoDevices: [], audioDevices: [] };
    }
    if (promptPermission && navigator.mediaDevices.getUserMedia) {
        try {
            const temp = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
            temp.getTracks().forEach((tr) => tr.stop());
        } catch {
            // User declined or no camera attached; still enumerate available devices
        }
    }
    try {
        const list = await navigator.mediaDevices.enumerateDevices();
        const videoDevices = list
            .filter((d) => d.kind === 'videoinput')
            .map((d, idx) => ({
                deviceId: d.deviceId,
                label: d.label || `Caméra / HDMI ${idx + 1}`,
                isCaptureCard: isLikelyCaptureCard(d.label),
            }));
        const audioDevices = list
            .filter((d) => d.kind === 'audioinput')
            .map((d, idx) => ({
                deviceId: d.deviceId,
                label: d.label || `Entrée Audio ${idx + 1}`,
            }));
        return { videoDevices, audioDevices };
    } catch {
        return { videoDevices: [], audioDevices: [] };
    }
}

export async function listDesktopCaptureSources() {
    if (typeof window !== 'undefined' && typeof window.kaonaCreateDesktop?.listCaptureSources === 'function') {
        try {
            const items = await window.kaonaCreateDesktop.listCaptureSources();
            return Array.isArray(items) ? items : [];
        } catch {
            return [];
        }
    }
    return [];
}

function pickSupportedRecorderMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const candidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
    ];
    for (const mime of candidates) {
        try {
            if (MediaRecorder.isTypeSupported(mime)) return mime;
        } catch {
            // Ignore
        }
    }
    return '';
}

export function createLiveSourceManager({ onStateChange } = {}) {
    const entries = new Map(); // layerId -> { stream, videoEl, sourceInfo, recorder, chunks, startedAt }
    let audioCtx = null;
    let analyserL = null;
    let analyserFreq = null;
    let audioSourceNode = null;
    let dedicatedAudioStream = null;
    let activeAudioLabel = '';
    let freqBuf = null;
    let timeBuf = null;
    const smoothBands = { sub: 0, bass: 0, mids: 0, highs: 0, rms: 0 };

    const notify = () => {
        onStateChange?.(getSnapshot());
    };

    const ensureAudioContext = () => {
        if (typeof window === 'undefined') return null;
        const Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        if (!audioCtx || audioCtx.state === 'closed') {
            audioCtx = new Ctor();
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
        return audioCtx;
    };

    const attachAudioStreamToAnalyser = (stream, label = 'Live Audio') => {
        if (!stream || stream.getAudioTracks().length === 0) return false;
        const ctx = ensureAudioContext();
        if (!ctx) return false;
        try {
            if (audioSourceNode) {
                try { audioSourceNode.disconnect(); } catch { /* ignore */ }
                audioSourceNode = null;
            }
            if (!analyserFreq) {
                analyserFreq = ctx.createAnalyser();
                analyserFreq.fftSize = 2048;
                analyserFreq.smoothingTimeConstant = 0.72;
                analyserFreq.minDecibels = -92;
                analyserFreq.maxDecibels = -12;
                freqBuf = new Uint8Array(analyserFreq.frequencyBinCount);
                timeBuf = new Float32Array(analyserFreq.fftSize);
            }
            audioSourceNode = ctx.createMediaStreamSource(stream);
            // Intentionally NOT connected to ctx.destination to avoid speaker feedback loops
            audioSourceNode.connect(analyserFreq);
            activeAudioLabel = label;
            notify();
            return true;
        } catch {
            return false;
        }
    };

    const openLiveAudioInput = async ({ deviceId = '', systemLoopback = false } = {}) => {
        stopLiveAudioInput();
        let stream = null;
        let label = 'Entrée Audio Live';
        if (systemLoopback) {
            if (typeof window !== 'undefined' && window.kaonaCreateDesktop?.prepareDisplayCapture) {
                const sources = await listDesktopCaptureSources();
                const firstScreen = sources.find((s) => s.kind === 'screen') || sources[0];
                await window.kaonaCreateDesktop.prepareDisplayCapture({
                    sourceId: firstScreen?.id || null,
                    loopbackAudio: true,
                });
            }
            stream = await navigator.mediaDevices.getDisplayMedia({
                video: true,
                audio: true,
            });
            // Stop video track if we only wanted system loopback audio
            stream.getVideoTracks().forEach((vt) => vt.stop());
            label = 'Audio Système / Navigateur (Loopback)';
        } else {
            stream = await navigator.mediaDevices.getUserMedia({
                video: false,
                audio: {
                    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                },
            });
            const trackLabel = stream.getAudioTracks()[0]?.label;
            if (trackLabel) label = trackLabel;
        }
        dedicatedAudioStream = stream;
        stream.getAudioTracks().forEach((tr) => {
            tr.addEventListener('ended', () => {
                if (dedicatedAudioStream === stream) {
                    stopLiveAudioInput();
                }
            });
        });
        const ok = attachAudioStreamToAnalyser(stream, label);
        return { ok, label };
    };

    const stopLiveAudioInput = () => {
        if (dedicatedAudioStream) {
            dedicatedAudioStream.getTracks().forEach((t) => t.stop());
            dedicatedAudioStream = null;
        }
        if (audioSourceNode) {
            try { audioSourceNode.disconnect(); } catch { /* ignore */ }
            audioSourceNode = null;
        }
        activeAudioLabel = '';
        notify();
    };

    const openLayerStream = async (layerId, config = {}) => {
        closeLayerStream(layerId);
        const {
            sourceType = 'window', // 'window' | 'screen' | 'webcam' | 'displayPicker'
            sourceId = '',
            deviceId = '',
            sourceName = '',
            width = 1920,
            height = 1080,
            fps = 60,
            captureAudio = true,
        } = config;

        let stream = null;
        let resolvedLabel = sourceName || 'Source Live';
        const isDesktop = typeof window !== 'undefined' && Boolean(window.kaonaCreateDesktop);

        if ((sourceType === 'window' || sourceType === 'screen') && isDesktop && sourceId) {
            if (captureAudio && typeof window.kaonaCreateDesktop.prepareDisplayCapture === 'function' && navigator.mediaDevices?.getDisplayMedia) {
                try {
                    await window.kaonaCreateDesktop.prepareDisplayCapture({
                        sourceId,
                        loopbackAudio: true,
                    });
                    stream = await navigator.mediaDevices.getDisplayMedia({
                        video: { frameRate: { ideal: fps, max: fps } },
                        audio: true,
                    });
                } catch {
                    stream = null;
                }
            }
            if (!stream) {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: false,
                    video: {
                        mandatory: {
                            chromeMediaSource: 'desktop',
                            chromeMediaSourceId: sourceId,
                            maxWidth: width,
                            maxHeight: height,
                            maxFrameRate: fps,
                        },
                    },
                });
            }
        } else if (sourceType === 'webcam') {
            stream = await navigator.mediaDevices.getUserMedia({
                video: {
                    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
                    width: { ideal: width },
                    height: { ideal: height },
                    frameRate: { ideal: fps },
                },
                audio: Boolean(captureAudio),
            });
            const vLabel = stream.getVideoTracks()[0]?.label;
            if (vLabel) resolvedLabel = vLabel;
        } else {
            // Browser native getDisplayMedia (Tab playing YouTube + tab audio, Application Window, or Screen)
            stream = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    width: { ideal: width },
                    height: { ideal: height },
                    frameRate: { ideal: fps },
                },
                audio: Boolean(captureAudio),
            });
            const vLabel = stream.getVideoTracks()[0]?.label;
            if (vLabel) resolvedLabel = vLabel;
        }

        const videoEl = document.createElement('video');
        videoEl.muted = true;
        videoEl.autoplay = true;
        videoEl.playsInline = true;
        videoEl.srcObject = stream;

        await new Promise((resolve) => {
            let settled = false;
            const done = () => {
                if (settled) return;
                settled = true;
                videoEl.play().catch(() => {}).finally(resolve);
            };
            videoEl.onloadedmetadata = done;
            setTimeout(done, 900);
        });

        const hasAudio = stream.getAudioTracks().length > 0;
        if (hasAudio && captureAudio) {
            attachAudioStreamToAnalyser(stream, `${resolvedLabel} (Audio)`);
        }

        const entry = {
            layerId,
            stream,
            videoEl,
            sourceInfo: {
                sourceType,
                sourceId,
                deviceId,
                label: resolvedLabel,
                hasAudio,
                width: videoEl.videoWidth || width,
                height: videoEl.videoHeight || height,
            },
            recorder: null,
            chunks: [],
            recordingStartedAt: 0,
        };
        entries.set(layerId, entry);

        stream.getVideoTracks().forEach((vt) => {
            vt.addEventListener('ended', () => {
                if (entries.get(layerId) === entry) {
                    closeLayerStream(layerId);
                }
            });
        });

        notify();
        return entry;
    };

    const startRecordingClip = (layerId) => {
        const entry = entries.get(layerId);
        if (!entry || !entry.stream || typeof MediaRecorder === 'undefined') return false;
        if (entry.recorder && entry.recorder.state === 'recording') return true;

        const mimeType = pickSupportedRecorderMime();
        const opts = mimeType ? { mimeType, videoBitsPerSecond: 14_000_000 } : { videoBitsPerSecond: 14_000_000 };
        const recorder = new MediaRecorder(entry.stream, opts);
        entry.chunks = [];
        recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) entry.chunks.push(ev.data);
        };
        recorder.start(200);
        entry.recorder = recorder;
        entry.recordingStartedAt = performance.now();
        notify();
        return true;
    };

    const stopRecordingClip = (layerId) => {
        const entry = entries.get(layerId);
        if (!entry || !entry.recorder) return Promise.resolve(null);
        const recorder = entry.recorder;
        entry.recorder = null;
        return new Promise((resolve) => {
            recorder.onstop = () => {
                const mime = recorder.mimeType || 'video/webm';
                const ext = mime.includes('mp4') ? 'mp4' : 'webm';
                const blob = new Blob(entry.chunks, { type: mime });
                entry.chunks = [];
                entry.recordingStartedAt = 0;
                notify();
                if (blob.size < 512) {
                    resolve(null);
                    return;
                }
                const cleanName = String(entry.sourceInfo?.label || 'live')
                    .replace(/[^a-zA-Z0-9_-]+/g, '-')
                    .replace(/^-+|-+$/g, '')
                    .slice(0, 28) || 'live';
                const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
                const file = new File([blob], `capture-${cleanName}-${stamp}.${ext}`, { type: mime });
                resolve(file);
            };
            try {
                if (recorder.state !== 'inactive') recorder.stop();
                else resolve(null);
            } catch {
                resolve(null);
            }
        });
    };

    const closeLayerStream = (layerId) => {
        const entry = entries.get(layerId);
        if (!entry) return;
        entries.delete(layerId);
        if (entry.recorder && entry.recorder.state !== 'inactive') {
            try { entry.recorder.stop(); } catch { /* ignore */ }
        }
        if (entry.videoEl) {
            try {
                entry.videoEl.pause();
                entry.videoEl.srcObject = null;
            } catch { /* ignore */ }
        }
        if (entry.stream) {
            entry.stream.getTracks().forEach((tr) => tr.stop());
        }
        notify();
    };

    const sampleLiveAudio = () => {
        if (!analyserFreq || !audioSourceNode || !freqBuf || !timeBuf) {
            return null;
        }
        try {
            analyserFreq.getByteFrequencyData(freqBuf);
            analyserFreq.getFloatTimeDomainData(timeBuf);
        } catch {
            return null;
        }
        const sr = audioCtx?.sampleRate || 48000;
        const binHz = sr / analyserFreq.fftSize;
        const bandEnergy = (fLow, fHigh, gain) => {
            const b0 = Math.max(1, Math.floor(fLow / binHz));
            const b1 = Math.min(freqBuf.length - 1, Math.ceil(fHigh / binHz));
            if (b1 < b0) return 0;
            let sum = 0;
            for (let b = b0; b <= b1; b++) sum += freqBuf[b] / 255;
            return Math.min(1, (sum / (b1 - b0 + 1)) * gain);
        };
        const rawSub = bandEnergy(20, 65, 1.35);
        const rawBass = bandEnergy(65, 250, 1.35);
        const rawMids = bandEnergy(250, 2200, 1.45);
        const rawHighs = bandEnergy(2200, 14000, 1.75);
        let sumSq = 0;
        for (let i = 0; i < timeBuf.length; i++) sumSq += timeBuf[i] * timeBuf[i];
        const rawRms = Math.min(1, Math.sqrt(sumSq / timeBuf.length) * 2.8);

        const smooth = (prev, cur) => (cur >= prev ? prev * 0.32 + cur * 0.68 : prev * 0.8 + cur * 0.2);
        smoothBands.sub = smooth(smoothBands.sub, rawSub);
        smoothBands.bass = smooth(smoothBands.bass, rawBass);
        smoothBands.mids = smooth(smoothBands.mids, rawMids);
        smoothBands.highs = smooth(smoothBands.highs, rawHighs);
        smoothBands.rms = smooth(smoothBands.rms, rawRms);

        return {
            label: activeAudioLabel,
            bands: { ...smoothBands },
            visInput: {
                liveFreqBytes: freqBuf,
                liveTimeLeft: timeBuf,
                liveTimeRight: timeBuf,
            },
        };
    };

    const getSnapshot = () => {
        const byLayer = {};
        for (const [id, entry] of entries.entries()) {
            byLayer[id] = {
                ...entry.sourceInfo,
                recording: Boolean(entry.recorder && entry.recorder.state === 'recording'),
                recordingStartedAt: entry.recordingStartedAt,
            };
        }
        return {
            byLayer,
            liveAudioActive: Boolean(audioSourceNode),
            liveAudioLabel: activeAudioLabel,
        };
    };

    const dispose = () => {
        for (const id of [...entries.keys()]) closeLayerStream(id);
        stopLiveAudioInput();
        if (audioCtx && audioCtx.state !== 'closed') {
            audioCtx.close().catch(() => {});
        }
        audioCtx = null;
        analyserFreq = null;
        analyserL = null;
    };

    return {
        openLayerStream,
        closeLayerStream,
        startRecordingClip,
        stopRecordingClip,
        openLiveAudioInput,
        stopLiveAudioInput,
        sampleLiveAudio,
        getEntry: (layerId) => entries.get(layerId) || null,
        getSnapshot,
        dispose,
    };
}
