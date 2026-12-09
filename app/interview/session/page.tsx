'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Activity,
  MessageSquare,
  AlertCircle,
  Settings2,
  Loader2,
  Camera,
  CheckCircle2,
  Send,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';
import * as motion from 'motion/react-client';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveAPI } from '@/hooks/use-live-api';
import ReactMarkdown from 'react-markdown';
import { listQuestionsByCategory, listScoringCriteria, saveConversationLogs, updateSession } from '@/lib/data-service';
import { useAuth } from '@/hooks/use-auth';
import { useFaceExpression } from '@/hooks/use-face-expression';

type PermissionStatus = 'idle' | 'requesting' | 'granted' | 'denied';
type CameraPermissionStatus = PermissionStatus | 'unavailable';

function InterviewSessionContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();

  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showAudioSettings, setShowAudioSettings] = useState(false);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [questionBankGuide, setQuestionBankGuide] = useState('');
  const [scoringGuide, setScoringGuide] = useState('');
  const [guidesLoaded, setGuidesLoaded] = useState(false);
  const [selectedInputDeviceId, setSelectedInputDeviceId] = useState<string | null>(null);
  const [selectedOutputDeviceId, setSelectedOutputDeviceId] = useState<string | null>(null);

  // Pre-flight mic & camera permission gate state
  const [micStatus, setMicStatus] = useState<PermissionStatus>('idle');
  const [cameraStatus, setCameraStatus] = useState<CameraPermissionStatus>('idle');
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [previewAudioLevel, setPreviewAudioLevel] = useState(0);

  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const hasStartedGreeting = useRef(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const activeCameraStreamRef = useRef<MediaStream | null>(null);
  const previewMeterCleanupRef = useRef<(() => void) | null>(null);

  const { isModelLoaded, isCameraActive, currentExpression, startDetection, stopDetection, getExpressionSummary } =
    useFaceExpression();

  const role = searchParams.get('role') || 'Software Engineer';
  const language = searchParams.get('language') || 'English';
  const requestedVoice = searchParams.get('voice') || 'Zephyr';
  const allowedVoices = ['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir'];
  const voice = allowedVoices.includes(requestedVoice) ? requestedVoice : 'Zephyr';
  const name = searchParams.get('name') || 'Candidate';
  const personality = searchParams.get('personality') || 'technical';
  const difficulty = searchParams.get('difficulty') || 'medium';
  const jobDescription = searchParams.get('jobDescription') || '';
  const focusAreas = searchParams.get('focusAreas') || '';
  const sessionId = searchParams.get('sessionId');
  const interviewType = searchParams.get('interviewType') || 'Profesional';
  const moduleCategory = searchParams.get('moduleCategory') || 'General Interview';
  const moduleCategoryId = searchParams.get('moduleCategoryId') || '';
  const inputDeviceParam = searchParams.get('inputDeviceId') || '';
  const outputDeviceParam = searchParams.get('outputDeviceId') || '';
  const inputDeviceId = selectedInputDeviceId ?? inputDeviceParam;
  const outputDeviceId = selectedOutputDeviceId ?? outputDeviceParam;

  const systemInstruction = `**Persona:**
You are Intervox, an experienced human interviewer conducting a voice interview for "${role}".
Style: ${personality}. Difficulty: ${difficulty}.
You speak ONLY in ${language} with natural, clear pronunciation regardless of what language the candidate uses.
${jobDescription ? `\nJob context:\n${jobDescription}\n` : ''}
${focusAreas ? `\nKey focus areas: ${focusAreas}.\n` : ''}

**Strict Turn-Taking & Pacing Rules:**
1. Keep every turn concise and spoken naturally: MAXIMUM 2-3 short sentences (or ONE clear question at a time).
2. After greeting or asking a single question, STOP IMMEDIATELY and wait silently for the candidate's response.
3. NEVER repeat your greeting, NEVER answer your own question, and NEVER stack multiple questions in one turn.
4. Wait until the candidate finishes speaking. Acknowledge their answer briefly (1 short sentence) before asking a contextual follow-up or progressing to the next question.
5. Output ONLY words meant to be spoken aloud. No markdown, bullet lists, stage directions, internal thoughts, or robotic filler phrases ("Initiating", "I was interrupted", "Re-engaging").
${questionBankGuide ? `\n**Primary Question Bank (ask one by one across turns with natural follow-ups):**\n${questionBankGuide}\n` : ''}
${scoringGuide ? `\n**Evaluation Rubric (internal guidance, do not recite aloud):**\n${scoringGuide}\n` : ''}
**Guardrails:**
1. Stay strictly focused on the interview. If the candidate goes off-topic, politely redirect back to the interview.
2. Never say you are Gemini and never output placeholder brackets like [Name]. You are Intervox.`;

  const {
    isConnected,
    isConnecting,
    turnState,
    isAutoMuted,
    isUserMuted,
    error,
    transcript,
    audioLevel,
    connect,
    disconnect,
    toggleMute,
    sendText,
    finishUserTurn,
    changeInputDevice,
    changeOutputDevice,
  } = useLiveAPI({
    systemInstruction,
    voiceName: voice,
    language,
    inputDeviceId,
    outputDeviceId,
  });

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices.filter((d) => d.kind === 'audioinput');
      const outputs = devices.filter((d) => d.kind === 'audiooutput');
      setAudioInputs(inputs);
      setAudioOutputs(outputs);
      if (!inputDeviceParam && !selectedInputDeviceId && inputs[0]?.deviceId) {
        setSelectedInputDeviceId(inputs[0].deviceId);
      }
      if (!outputDeviceParam && !selectedOutputDeviceId && outputs[0]?.deviceId) {
        setSelectedOutputDeviceId(outputs[0].deviceId);
      }
    } catch {
      // ignore enumeration errors
    }
  }, [inputDeviceParam, outputDeviceParam, selectedInputDeviceId, selectedOutputDeviceId]);

  useEffect(() => {
    let active = true;
    const loadInterviewGuides = async () => {
      try {
        if (moduleCategoryId) {
          const questionRows = await listQuestionsByCategory(moduleCategoryId);
          const topQuestions = (questionRows as any[])
            .slice(0, 8)
            .map(
              (item, index) =>
                `${index + 1}. ${item.questionText || item.question || '-'}${item.idealKeywords ? ` (ideal keywords: ${item.idealKeywords})` : ''}`,
            )
            .join('\n');
          if (active) setQuestionBankGuide(topQuestions);
        }

        const criteriaRows = await listScoringCriteria();
        const activeCriteria = (criteriaRows as any[])
          .filter((item) => item.isActive !== false)
          .map(
            (item) =>
              `${item.criteriaName} (weight: ${item.weightScore || 0}%, keywords: ${item.idealKeywords || '-'}, note: ${item.description || '-'})`,
          )
          .join('\n');
        if (active) setScoringGuide(activeCriteria);
      } catch {
        if (active) {
          setQuestionBankGuide('');
          setScoringGuide('');
        }
      } finally {
        if (active) setGuidesLoaded(true);
      }
    };

    void loadInterviewGuides();
    return () => {
      active = false;
    };
  }, [moduleCategoryId]);

  useEffect(() => {
    void refreshDevices();
  }, [refreshDevices]);

  const stopPreviewStreams = useCallback(() => {
    if (previewMeterCleanupRef.current) {
      previewMeterCleanupRef.current();
      previewMeterCleanupRef.current = null;
    }
    if (previewStreamRef.current) {
      previewStreamRef.current.getTracks().forEach((t) => t.stop());
      previewStreamRef.current = null;
    }
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setPreviewAudioLevel(0);
  }, []);

  const stopActiveCameraStream = useCallback(() => {
    stopDetection();
    if (activeCameraStreamRef.current) {
      activeCameraStreamRef.current.getTracks().forEach((t) => t.stop());
      activeCameraStreamRef.current = null;
    }
    if (cameraVideoRef.current) {
      cameraVideoRef.current.srcObject = null;
    }
  }, [stopDetection]);

  useEffect(() => {
    return () => {
      stopPreviewStreams();
      stopActiveCameraStream();
    };
  }, [stopPreviewStreams, stopActiveCameraStream]);

  // Attach pre-flight camera preview stream when video element renders
  useEffect(() => {
    if (!isConnected && previewVideoRef.current && previewStreamRef.current) {
      const videoTracks = previewStreamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        previewVideoRef.current.srcObject = new MediaStream(videoTracks);
      }
    }
  }, [isConnected, cameraStatus]);

  // Attach active camera stream to connected webcam badge and start face-api once loaded
  useEffect(() => {
    if (!isConnected) return;
    const camStream = activeCameraStreamRef.current;
    if (!camStream) return;

    if (cameraVideoRef.current && cameraVideoRef.current.srcObject !== camStream) {
      cameraVideoRef.current.srcObject = camStream;
    }
    if (isModelLoaded && !isCameraActive) {
      void startDetection(camStream);
    }
  }, [isConnected, isModelLoaded, isCameraActive, startDetection]);

  const startPreviewAudioMeter = useCallback((stream: MediaStream) => {
    if (previewMeterCleanupRef.current) {
      previewMeterCleanupRef.current();
      previewMeterCleanupRef.current = null;
    }
    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) return;

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(new MediaStream(audioTracks));
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      let rafId = 0;

      const tick = () => {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        setPreviewAudioLevel(Math.min(100, rms * 350));
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);

      previewMeterCleanupRef.current = () => {
        cancelAnimationFrame(rafId);
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        if (ctx.state !== 'closed') {
          void ctx.close().catch(() => undefined);
        }
      };
    } catch {
      // meter is purely visual
    }
  }, []);

  const requestMediaPermissions = useCallback(async (overrideInputDeviceId?: string) => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicStatus('denied');
      setCameraStatus('unavailable');
      setPermissionError('Browser Anda tidak mendukung akses mikrofon/kamera.');
      return;
    }

    stopPreviewStreams();
    setPermissionError(null);
    setMicStatus('requesting');
    setCameraStatus('requesting');

    const chosenMicId =
      typeof overrideInputDeviceId === 'string' ? overrideInputDeviceId : inputDeviceId;
    const audioConstraint: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
      ...(chosenMicId ? { deviceId: { ideal: chosenMicId } } : {}),
    };

    try {
      const combinedStream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraint,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      previewStreamRef.current = combinedStream;
      setMicStatus('granted');
      setCameraStatus('granted');
      startPreviewAudioMeter(combinedStream);
      if (previewVideoRef.current) {
        previewVideoRef.current.srcObject = new MediaStream(combinedStream.getVideoTracks());
      }
      await refreshDevices();
      return;
    } catch (bothErr: any) {
      // If camera failed or was denied, try audio-only so interview can still proceed
      try {
        const audioOnlyStream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraint,
        });
        previewStreamRef.current = audioOnlyStream;
        setMicStatus('granted');
        const noDevice = ['NotFoundError', 'OverconstrainedError'].includes(bothErr?.name);
        setCameraStatus(noDevice ? 'unavailable' : 'denied');
        setPermissionError(
          noDevice
            ? 'Kamera tidak terdeteksi. Anda tetap dapat memulai wawancara tanpa analisis ekspresi wajah.'
            : 'Izin kamera belum diberikan. Wawancara tetap bisa dimulai dengan mikrofon, atau aktifkan izin kamera lalu coba lagi.',
        );
        startPreviewAudioMeter(audioOnlyStream);
        await refreshDevices();
        return;
      } catch (audioErr: any) {
        setMicStatus('denied');
        setCameraStatus(
          bothErr?.name === 'NotFoundError' ? 'unavailable' : 'denied',
        );
        setPermissionError(
          `Izin mikrofon ditolak atau tidak tersedia (${audioErr?.name || 'Error'}). Aktifkan akses mikrofon pada pengaturan browser lalu klik "Coba Izin Lagi".`,
        );
      }
    }
  }, [inputDeviceId, refreshDevices, startPreviewAudioMeter, stopPreviewStreams]);

  // Single-shot kickoff greeting when WebSocket connects (never retried on a timer)
  useEffect(() => {
    if (!isConnected) {
      hasStartedGreeting.current = false;
      return;
    }
    if (hasStartedGreeting.current) return;

    hasStartedGreeting.current = true;
    const isIndo = language.toLowerCase() === 'indonesian';
    const scope = focusAreas || role;

    const kickoffPrompt = isIndo
      ? `Mulai sesi wawancara sekarang. Sapa ${name} dengan hangat dalam maksimal 2 kalimat singkat untuk latihan ${moduleCategory} posisi ${role} (${scope}), tanyakan apakah sudah siap memulai, lalu BERHENTI dan tunggu jawaban kandidat.`
      : `Start the interview now. Greet ${name} warmly in at most 2 short sentences for the ${moduleCategory} practice targeting ${role} (${scope}), ask if they are ready to start, then STOP and wait for their reply.`;

    sendText(kickoffPrompt);
  }, [isConnected, role, name, moduleCategory, focusAreas, language, sendText]);

  useEffect(() => {
    const container = transcriptContainerRef.current;
    if (!container || !shouldAutoScrollRef.current) {
      return;
    }

    container.scrollTo({
      top: container.scrollHeight,
      behavior: 'smooth',
    });
  }, [transcript]);

  const handleStartRecording = async () => {
    if (micStatus !== 'granted') {
      await requestMediaPermissions();
      return;
    }

    if (previewMeterCleanupRef.current) {
      previewMeterCleanupRef.current();
      previewMeterCleanupRef.current = null;
    }
    setPreviewAudioLevel(0);

    const previewStream = previewStreamRef.current;
    previewStreamRef.current = null;

    const liveAudioTracks = previewStream
      ?.getAudioTracks()
      .filter((t) => t.readyState === 'live');
    const liveVideoTracks = previewStream
      ?.getVideoTracks()
      .filter((t) => t.readyState === 'live');

    const audioStream =
      liveAudioTracks && liveAudioTracks.length > 0
        ? new MediaStream(liveAudioTracks)
        : undefined;

    if (liveVideoTracks && liveVideoTracks.length > 0) {
      const videoStream = new MediaStream(liveVideoTracks);
      activeCameraStreamRef.current = videoStream;
      if (isModelLoaded) {
        void startDetection(videoStream);
      }
    }

    await connect({ initialAudioStream: audioStream });
  };

  const handleEndInterview = () => {
    setShowEndConfirm(true);
  };

  const confirmEndInterview = async () => {
    if (isSaving) return;
    setIsSaving(true);
    disconnect();
    stopPreviewStreams();
    stopActiveCameraStream();

    const feedbackParams = new URLSearchParams({
      ...(sessionId ? { sessionId } : {}),
      role,
    });
    const feedbackUrl = `/interview/feedback?${feedbackParams.toString()}`;

    if (sessionId && user) {
      try {
        const transcriptData = transcript.map((t) => ({
          role: t.role,
          text: t.text,
          timestamp: Date.now(),
        }));

        try {
          const expressionSummary = getExpressionSummary();
          await updateSession(sessionId, {
            status: 'pending_analysis',
            completedAt: new Date().toISOString(),
            transcript: transcriptData,
            expressionData: expressionSummary,
          });
        } catch (e) {
          console.error('Failed to save session transcript:', e);
        }

        try {
          await saveConversationLogs(sessionId, transcriptData);
        } catch (e) {
          console.error('Failed to save conversation logs:', e);
        }
      } catch (err) {
        console.error('Error saving session:', err);
      }
    }

    setIsSaving(false);
    router.push(feedbackUrl);
  };

  const cancelEndInterview = () => {
    setShowEndConfirm(false);
  };

  const turnStatusLabel = !isConnected
    ? micStatus === 'granted'
      ? 'Perangkat siap • Klik Mulai Wawancara'
      : 'Menunggu izin mikrofon & kamera'
    : turnState === 'ai-speaking'
      ? 'AI sedang berbicara • Mikrofon dijeda otomatis'
      : turnState === 'ai-thinking'
        ? 'AI sedang menyiapkan respons...'
        : isUserMuted
          ? 'Mikrofon dimute manual'
          : 'Giliran Anda berbicara • Mikrofon aktif';

  const micEffectiveMuted = isUserMuted || isAutoMuted;

  return (
    <div
      className={`flex flex-col min-h-[calc(100dvh-64px)] md:h-[calc(100vh-64px)] bg-slate-950 text-slate-50 ${!isConnected ? 'pb-24 md:pb-0' : ''}`}
    >
      {/* Header */}
      <header className="px-6 py-4 border-b border-slate-800 flex justify-between items-center bg-slate-900/50">
        <div>
          <h1 className="text-xl font-display font-bold text-white">{moduleCategory}</h1>
          <p className="text-sm text-slate-400">
            {role} • {language}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAudioSettings((prev) => !prev)}
            className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800 text-sm text-slate-200 hover:bg-slate-700 transition-colors"
          >
            <Settings2 className="w-4 h-4" />
            Audio
          </button>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-800 text-sm font-medium">
            <div
              className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 animate-pulse' : 'bg-slate-500'}`}
            ></div>
            {isConnected ? 'Connected' : 'Ready'}
          </div>
        </div>
      </header>

      {showAudioSettings && (
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-900/80 grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Mikrofon</label>
            <select
              value={inputDeviceId}
              onChange={async (e) => {
                const value = e.target.value;
                setSelectedInputDeviceId(value);
                if (isConnected) {
                  await changeInputDevice(value);
                } else if (micStatus === 'granted') {
                  await requestMediaPermissions(value);
                }
              }}
              className="w-full bg-slate-800 border border-slate-700 text-slate-100 px-3 py-2 rounded-lg text-sm"
            >
              {audioInputs.length === 0 ? (
                <option value="">Default Microphone</option>
              ) : (
                audioInputs.map((device, index) => (
                  <option key={device.deviceId || index} value={device.deviceId}>
                    {device.label || `Microphone ${index + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Speaker</label>
            <select
              value={outputDeviceId}
              onChange={async (e) => {
                const value = e.target.value;
                setSelectedOutputDeviceId(value);
                await changeOutputDevice(value);
              }}
              className="w-full bg-slate-800 border border-slate-700 text-slate-100 px-3 py-2 rounded-lg text-sm"
            >
              {audioOutputs.length === 0 ? (
                <option value="">Default Speaker</option>
              ) : (
                audioOutputs.map((device, index) => (
                  <option key={device.deviceId || index} value={device.deviceId}>
                    {device.label || `Speaker ${index + 1}`}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col md:flex-row md:overflow-hidden">
        {/* Visualizer / Pre-flight Permission Stage */}
        <div className="flex-1 flex flex-col items-center justify-center p-6 md:p-8 relative border-b md:border-b-0 md:border-r border-slate-800 min-h-[340px] md:min-h-0">
          {error && (
            <div className="absolute top-4 left-4 right-4 z-20 bg-red-500/10 border border-red-500/50 text-red-400 px-4 py-3 rounded-xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          {!isConnected ? (
            <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-2xl p-6 shadow-2xl space-y-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-display font-bold text-white">
                    Persiapan Perangkat Wawancara
                  </h2>
                  <p className="text-xs text-slate-400">
                    Berikan izin mikrofon &amp; kamera terlebih dahulu sebelum sesi dimulai.
                  </p>
                </div>
              </div>

              {/* Camera preview card */}
              <div className="relative aspect-video rounded-xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover -scale-x-100 ${cameraStatus === 'granted' ? 'block' : 'hidden'}`}
                />
                {cameraStatus !== 'granted' && (
                  <div className="text-center px-4">
                    <Camera className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                    <p className="text-xs text-slate-400">
                      {cameraStatus === 'requesting'
                        ? 'Meminta izin kamera...'
                        : cameraStatus === 'denied'
                          ? 'Kamera belum diizinkan (opsional)'
                          : cameraStatus === 'unavailable'
                            ? 'Kamera tidak terdeteksi'
                            : 'Preview wajah akan muncul setelah izin diberikan'}
                    </p>
                  </div>
                )}
              </div>

              {/* Status indicators + Mic test meter */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs bg-slate-950/70 px-3.5 py-2.5 rounded-xl border border-slate-800">
                  <span className="flex items-center gap-2 text-slate-300 font-medium">
                    <Mic className="w-4 h-4 text-indigo-400" />
                    Mikrofon (Wajib)
                  </span>
                  <span
                    className={`font-semibold flex items-center gap-1 ${
                      micStatus === 'granted'
                        ? 'text-emerald-400'
                        : micStatus === 'denied'
                          ? 'text-red-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {micStatus === 'granted' && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {micStatus === 'granted'
                      ? 'Aktif'
                      : micStatus === 'requesting'
                        ? 'Meminta...'
                        : micStatus === 'denied'
                          ? 'Ditolak'
                          : 'Belum Diizinkan'}
                  </span>
                </div>

                {micStatus === 'granted' && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>Tes suara mikrofon</span>
                      <span>{previewAudioLevel > 4 ? 'Suara terdeteksi' : 'Coba ucapkan halo'}</span>
                    </div>
                    <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-75 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(4, previewAudioLevel))}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs bg-slate-950/70 px-3.5 py-2.5 rounded-xl border border-slate-800">
                  <span className="flex items-center gap-2 text-slate-300 font-medium">
                    <Camera className="w-4 h-4 text-indigo-400" />
                    Kamera Ekspresi Wajah
                  </span>
                  <span
                    className={`font-semibold ${
                      cameraStatus === 'granted'
                        ? 'text-emerald-400'
                        : cameraStatus === 'denied' || cameraStatus === 'unavailable'
                          ? 'text-amber-400'
                          : 'text-slate-400'
                    }`}
                  >
                    {cameraStatus === 'granted'
                      ? 'Aktif'
                      : cameraStatus === 'requesting'
                        ? 'Meminta...'
                        : cameraStatus === 'denied'
                          ? 'Tidak Diizinkan'
                          : cameraStatus === 'unavailable'
                            ? 'Tidak Tersedia'
                            : 'Belum Diizinkan'}
                  </span>
                </div>
              </div>

              {permissionError && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs leading-relaxed">
                  {permissionError}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void requestMediaPermissions()}
                  disabled={micStatus === 'requesting' || isConnecting}
                  className="flex-1 flex items-center justify-center gap-2 bg-slate-800 hover:bg-slate-700 text-slate-100 py-2.5 px-4 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${micStatus === 'requesting' ? 'animate-spin' : ''}`} />
                  {micStatus === 'idle' ? 'Izinkan Mikrofon & Kamera' : 'Coba Izin Ulang'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="relative w-64 h-64 flex items-center justify-center">
                <div
                  className={`absolute inset-0 rounded-full animate-ping ${
                    turnState === 'ai-speaking' ? 'bg-indigo-500/20' : 'bg-emerald-500/10'
                  }`}
                  style={{ animationDuration: '3s' }}
                ></div>
                <div
                  className={`absolute inset-4 rounded-full animate-pulse ${
                    turnState === 'ai-speaking' ? 'bg-purple-500/25' : 'bg-indigo-500/15'
                  }`}
                  style={{ animationDuration: '2s' }}
                ></div>
                <div
                  className={`relative w-32 h-32 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 shadow-2xl shadow-indigo-500/50 flex items-center justify-center transition-all duration-300 ${
                    turnState === 'ai-speaking' ? 'scale-115 ring-4 ring-indigo-400/50' : 'scale-105'
                  }`}
                >
                  <Activity className="w-12 h-12 text-white opacity-90" />
                </div>
              </div>

              <div className="mt-10 text-center space-y-2">
                <h2 className="text-2xl font-display font-bold text-white">AI Interviewer</h2>
                <span
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border ${
                    turnState === 'ai-speaking'
                      ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-300'
                      : turnState === 'ai-thinking'
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-300'
                        : isUserMuted
                          ? 'bg-red-500/15 border-red-400/40 text-red-300'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  }`}
                >
                  {turnStatusLabel}
                </span>
              </div>

              {/* Audio Visualizer Bars */}
              <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-end gap-1 h-12">
                {[...Array(20)].map((_, i) => (
                  <div
                    key={i}
                    className={`w-1.5 rounded-t-sm transition-all duration-100 ease-out ${
                      micEffectiveMuted ? 'bg-slate-600' : 'bg-emerald-400'
                    }`}
                    style={{
                      height: !micEffectiveMuted
                        ? `${Math.max(10, Math.min(100, audioLevel * 1.4 + (i % 3) * 8))}%`
                        : '10%',
                      opacity: !micEffectiveMuted ? 0.85 : 0.25,
                    }}
                  ></div>
                ))}
              </div>

              {/* Webcam Preview & Expression Indicator */}
              <div className="absolute bottom-4 left-4 bg-slate-900 border border-slate-700 rounded-xl overflow-hidden shadow-xl w-32 md:w-40 flex flex-col">
                <div className="relative aspect-video bg-black">
                  <video
                    ref={cameraVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover -scale-x-100"
                  ></video>
                  {!isCameraActive && (
                    <div className="absolute inset-0 flex items-center justify-center text-xs text-slate-500">
                      {cameraStatus === 'granted' ? 'Loading Model...' : 'No Camera'}
                    </div>
                  )}
                </div>
                <div className="px-3 py-2 bg-slate-800 text-xs flex items-center justify-between border-t border-slate-700">
                  <span className="font-medium text-slate-300">Ekspresi:</span>
                  <span className="capitalize text-indigo-400 font-semibold">
                    {currentExpression?.expression || 'Netral'}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Transcript Area */}
        <div className="w-full md:w-96 lg:w-[420px] bg-slate-900 flex flex-col h-[45dvh] md:h-full min-h-[260px] md:min-h-0">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-slate-400" />
              <h3 className="font-medium text-slate-200">Live Transcript</h3>
            </div>
            {isConnected && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                Realtime
              </span>
            )}
          </div>

          <div
            ref={transcriptContainerRef}
            onScroll={(e) => {
              const target = e.currentTarget;
              const distanceToBottom =
                target.scrollHeight - target.scrollTop - target.clientHeight;
              shouldAutoScrollRef.current = distanceToBottom < 120;
            }}
            className="flex-1 overflow-y-auto p-4 space-y-5"
          >
            {transcript.length === 0 && (
              <div className="text-center text-slate-500 mt-10 text-sm">
                {isConnected
                  ? 'Menunggu AI membuka sesi wawancara...'
                  : 'Transcript realtime akan muncul setelah wawancara dimulai.'}
              </div>
            )}
            {transcript.map((msg, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <span className="text-xs text-slate-500 mb-1 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                  {msg.role === 'ai' ? 'Interviewer' : 'You'}
                  {!msg.isFinal && (
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                  )}
                </span>
                <div
                  className={`px-4 py-3 rounded-2xl max-w-[88%] text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-indigo-600 text-white rounded-tr-sm'
                      : 'bg-slate-800 text-slate-200 rounded-tl-sm prose prose-sm prose-invert max-w-none'
                  }`}
                >
                  {msg.role === 'user' ? (
                    msg.text
                  ) : (
                    <ReactMarkdown>{msg.text}</ReactMarkdown>
                  )}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="bg-slate-900 border-t border-slate-800 px-4 md:px-6 py-4 space-y-3">
        <div className="hidden md:flex h-16 items-center justify-center gap-4">
          {!isConnected ? (
            micStatus !== 'granted' ? (
              <button
                type="button"
                onClick={() => void requestMediaPermissions()}
                disabled={micStatus === 'requesting'}
                className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-8 py-4 rounded-full font-bold transition-all shadow-lg shadow-indigo-500/20 hover:-translate-y-0.5"
              >
                {micStatus === 'requesting' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
                {micStatus === 'requesting' ? 'Meminta Izin...' : 'Izinkan Mikrofon & Kamera'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={isConnecting || !guidesLoaded}
                className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-8 py-4 rounded-full font-bold transition-all shadow-lg shadow-emerald-500/20 hover:-translate-y-0.5"
              >
                {isConnecting || !guidesLoaded ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
                {isConnecting
                  ? 'Connecting...'
                  : !guidesLoaded
                    ? 'Memuat Panduan Soal...'
                    : 'Mulai Wawancara'}
              </button>
            )
          ) : (
            <>
              <button
                type="button"
                onClick={toggleMute}
                disabled={isAutoMuted}
                title={isAutoMuted ? 'Mikrofon dijeda saat AI berbicara' : isUserMuted ? 'Unmute mikrofon' : 'Mute mikrofon'}
                className={`w-14 h-14 rounded-full flex items-center justify-center transition-all disabled:opacity-45 ${
                  micEffectiveMuted
                    ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                    : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                }`}
              >
                {micEffectiveMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
              </button>

              {turnState === 'listening' && !isUserMuted && (
                <button
                  type="button"
                  onClick={finishUserTurn}
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-5 py-3 rounded-full text-sm font-semibold transition-colors shadow-lg shadow-indigo-500/20"
                >
                  <Send className="w-4 h-4" />
                  Selesai Bicara
                </button>
              )}

              <button
                type="button"
                onClick={handleEndInterview}
                className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-all shadow-lg shadow-red-500/20 hover:-translate-y-0.5"
                title="End Interview"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            </>
          )}
        </div>

        {!isConnected && (
          <div className="fixed bottom-4 left-4 right-4 z-40 md:hidden">
            {micStatus !== 'granted' ? (
              <button
                type="button"
                onClick={() => void requestMediaPermissions()}
                disabled={micStatus === 'requesting'}
                className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-8 py-4 rounded-full font-bold transition-all shadow-lg shadow-indigo-500/20"
              >
                {micStatus === 'requesting' ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
                {micStatus === 'requesting' ? 'Meminta Izin...' : 'Izinkan Mikrofon & Kamera'}
              </button>
            ) : (
              <button
                type="button"
                onClick={handleStartRecording}
                disabled={isConnecting || !guidesLoaded}
                className="w-full flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-8 py-4 rounded-full font-bold transition-all shadow-lg shadow-emerald-500/20"
              >
                {isConnecting || !guidesLoaded ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <Mic className="w-5 h-5" />
                )}
                {isConnecting
                  ? 'Connecting...'
                  : !guidesLoaded
                    ? 'Memuat Panduan...'
                    : 'Mulai Wawancara'}
              </button>
            )}
          </div>
        )}

        {isConnected && (
          <div className="h-16 flex items-center justify-center gap-4 md:hidden">
            <button
              type="button"
              onClick={toggleMute}
              disabled={isAutoMuted}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-all disabled:opacity-45 ${
                micEffectiveMuted
                  ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30'
                  : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              {micEffectiveMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>

            {turnState === 'listening' && !isUserMuted && (
              <button
                type="button"
                onClick={finishUserTurn}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-full text-xs font-semibold transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                Selesai
              </button>
            )}

            <button
              type="button"
              onClick={handleEndInterview}
              className="w-14 h-14 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-all shadow-lg shadow-red-500/20"
              title="End Interview"
            >
              <PhoneOff className="w-6 h-6" />
            </button>
          </div>
        )}
      </div>

      {/* End Interview Confirmation Modal */}
      {showEndConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-2xl max-w-sm w-full mx-4"
          >
            <h3 className="text-xl font-bold text-white mb-2">End Interview?</h3>
            <p className="text-slate-400 mb-6">
              Are you sure you want to end this interview session? Your progress will be saved.
            </p>
            <div className="flex justify-end gap-3">
              <button
                onClick={cancelEndInterview}
                disabled={isSaving}
                className="px-4 py-2 rounded-lg text-sm font-medium text-slate-300 hover:bg-slate-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                onClick={confirmEndInterview}
                disabled={isSaving}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-red-500 text-white hover:bg-red-600 transition-colors disabled:opacity-70 disabled:cursor-not-allowed inline-flex items-center gap-2"
              >
                {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {isSaving ? 'Saving...' : 'End Session'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {isSaving && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl px-6 py-5 flex items-center gap-3 text-white shadow-2xl">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <div>
              <p className="text-sm font-semibold">Menyimpan hasil interview...</p>
              <p className="text-xs text-slate-400">Mohon tunggu, jangan tutup halaman.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function InterviewSession() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-screen bg-slate-950 text-white">
          Loading session...
        </div>
      }
    >
      <InterviewSessionContent />
    </Suspense>
  );
}
