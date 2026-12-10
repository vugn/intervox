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
  Clock,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useLiveAPI } from '@/hooks/use-live-api';
import ReactMarkdown from 'react-markdown';
import {
  listQuestionsByCategory,
  listScoringCriteria,
  saveConversationLogs,
  updateSession,
} from '@/lib/data-service';
import { useAuth } from '@/hooks/use-auth';
import { useFaceExpression } from '@/hooks/use-face-expression';
import { getInterviewPreset, isClosingInterviewMessage } from '@/lib/interview-presets';

type PermissionStatus = 'idle' | 'requesting' | 'granted' | 'denied';
type CameraPermissionStatus = PermissionStatus | 'unavailable';

function formatCountdown(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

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

  const modeParam = searchParams.get('mode');
  const preset = getInterviewPreset(modeParam);
  const parsedDuration = Number(searchParams.get('duration'));
  const durationMinutes =
    Number.isFinite(parsedDuration) && parsedDuration >= 1 && parsedDuration <= 30
      ? Math.round(parsedDuration)
      : preset.durationMinutes;
  const durationSeconds = durationMinutes * 60;
  const parsedQuestions = Number(searchParams.get('targetQuestions'));
  const targetQuestions =
    Number.isFinite(parsedQuestions) && parsedQuestions >= 1 && parsedQuestions <= 15
      ? Math.round(parsedQuestions)
      : preset.targetQuestions;
  const wrapUpThresholdSeconds = Math.min(
    preset.wrapUpWarningSeconds,
    Math.max(20, Math.floor(durationSeconds * 0.25)),
  );

  const [remainingSeconds, setRemainingSeconds] = useState(durationSeconds);
  const [wrapUpNotice, setWrapUpNotice] = useState('');
  const [autoEndCountdown, setAutoEndCountdown] = useState<number | null>(null);
  const [sessionCompletedNotice, setSessionCompletedNotice] = useState(false);

  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const hasSentWrapUpRef = useRef(false);
  const wrapUpPendingRef = useRef(false);
  const hasAutoEndedRef = useRef(false);
  const autoEndCancelledRef = useRef(false);
  const timeoutForceTimerRef = useRef<number | null>(null);
  const lastVoiceActiveAtRef = useRef(0);
  const transcriptRef = useRef<Array<{ role: 'user' | 'ai'; text: string; isFinal?: boolean }>>([]);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewStreamRef = useRef<MediaStream | null>(null);
  const activeCameraStreamRef = useRef<MediaStream | null>(null);
  const previewMeterCleanupRef = useRef<(() => void) | null>(null);

  const {
    isModelLoaded,
    isCameraActive,
    currentExpression,
    startDetection,
    stopDetection,
    getExpressionSummary,
  } = useFaceExpression();

  const systemInstruction = `**Persona:**
You are Intervox, an experienced human interviewer conducting a voice interview for "${role}".
Style: ${personality}. Difficulty: ${difficulty}.
You speak ONLY in ${language} with natural, clear pronunciation regardless of what language the candidate uses.
${jobDescription ? `\nJob context:\n${jobDescription}\n` : ''}
${focusAreas ? `\nKey focus areas: ${focusAreas}.\n` : ''}

**Session Time & Question Budget:**
1. This session has a STRICT total duration limit of ${durationMinutes} minutes and a budget of ${targetQuestions} main questions (after your initial 1-2 sentence welcome).
2. Pace every turn cleanly so all ${targetQuestions} main questions and your closing wrap-up fit comfortably within ${durationMinutes} minutes.
3. Ask ONLY ONE concise question at a time. Never stack multiple questions in one turn.
4. Track how many main questions you have asked. Do NOT introduce a new main question once ${targetQuestions} main questions have been asked or when told the session timer is wrapping up.
5. Closing Protocol: As soon as all ${targetQuestions} main questions have been answered OR when notified that time is wrapping up, thank ${name} briefly in 1-2 sentences, do NOT start small talk or ask any further questions, and explicitly conclude with the exact guidance:
   ${
     language.toLowerCase() === 'indonesian'
       ? '"Sesi wawancara telah selesai. Silakan klik tombol Akhiri Sesi atau tunggu beberapa detik untuk melihat hasil evaluasi Anda."'
       : '"This interview session is now complete. Please click End Session or wait a few seconds to view your evaluation report."'
   }

**Strict Turn-Taking Rules:**
1. Keep every turn concise and spoken naturally: MAXIMUM 2-3 short sentences.
2. After greeting or asking one question, STOP IMMEDIATELY and wait silently for the candidate's response.
3. NEVER repeat your greeting and NEVER answer your own question.
4. Wait until the candidate finishes speaking. Acknowledge their answer briefly (1 short sentence) before asking the next question.
5. Output ONLY words meant to be spoken aloud. No markdown, bullet lists, stage directions, internal thoughts, or robotic phrases ("Initiating", "I was interrupted", "Re-engaging").
${questionBankGuide ? `\n**Primary Question Bank (select up to ${targetQuestions} relevant items, adapting naturally):**\n${questionBankGuide}\n` : ''}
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
    durationMinutes,
    inputDeviceId,
    outputDeviceId,
  });

  useEffect(() => {
    transcriptRef.current = transcript;
  }, [transcript]);

  useEffect(() => {
    if (isConnected && turnState === 'listening' && audioLevel > 8) {
      lastVoiceActiveAtRef.current = Date.now();
    }
  }, [isConnected, turnState, audioLevel]);

  useEffect(() => {
    setRemainingSeconds(durationSeconds);
    hasSentWrapUpRef.current = false;
    wrapUpPendingRef.current = false;
    hasAutoEndedRef.current = false;
    autoEndCancelledRef.current = false;
    if (timeoutForceTimerRef.current !== null) {
      window.clearTimeout(timeoutForceTimerRef.current);
      timeoutForceTimerRef.current = null;
    }
    lastVoiceActiveAtRef.current = 0;
    setWrapUpNotice('');
    setAutoEndCountdown(null);
    setSessionCompletedNotice(false);
  }, [durationSeconds]);

  useEffect(() => {
    return () => {
      if (timeoutForceTimerRef.current !== null) {
        window.clearTimeout(timeoutForceTimerRef.current);
        timeoutForceTimerRef.current = null;
      }
    };
  }, []);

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

  useEffect(() => {
    if (!isConnected && previewVideoRef.current && previewStreamRef.current) {
      const videoTracks = previewStreamRef.current.getVideoTracks();
      if (videoTracks.length > 0) {
        previewVideoRef.current.srcObject = new MediaStream(videoTracks);
      }
    }
  }, [isConnected, cameraStatus]);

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

  const requestMediaPermissions = useCallback(
    async (overrideInputDeviceId?: string) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setMicStatus('denied');
        setCameraStatus('unavailable');
        setPermissionError('Browser Anda tidak mendukung akses mikrofon atau kamera.');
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
          setCameraStatus(bothErr?.name === 'NotFoundError' ? 'unavailable' : 'denied');
          setPermissionError(
            `Izin mikrofon ditolak atau tidak tersedia (${audioErr?.name || 'Error'}). Aktifkan akses mikrofon pada pengaturan browser lalu klik "Coba Izin Lagi".`,
          );
        }
      }
    },
    [inputDeviceId, refreshDevices, startPreviewAudioMeter, stopPreviewStreams],
  );

  const endInterviewAndSave = useCallback(
    async (endedReason: 'manual' | 'timeout' | 'completed' = 'manual') => {
      if (isSaving) return;
      if (timeoutForceTimerRef.current !== null) {
        window.clearTimeout(timeoutForceTimerRef.current);
        timeoutForceTimerRef.current = null;
      }
      setAutoEndCountdown(null);
      setIsSaving(true);
      setShowEndConfirm(false);
      disconnect();
      stopPreviewStreams();
      stopActiveCameraStream();

      const feedbackParams = new URLSearchParams({
        ...(sessionId ? { sessionId } : {}),
        role,
        mode: preset.id,
        autoAnalyze: '1',
        ...(endedReason !== 'manual' ? { ended: endedReason } : {}),
      });
      const feedbackUrl = `/interview/feedback?${feedbackParams.toString()}`;

      if (sessionId && user) {
        try {
          const validTranscript = transcriptRef.current
            .filter((t) => typeof t.text === 'string' && t.text.trim().length > 0)
            .map((t) => ({
              role: t.role,
              text: t.text.trim(),
              timestamp: Date.now(),
            }));

          try {
            const expressionSummary = getExpressionSummary();
            await updateSession(sessionId, {
              status: 'pending_analysis',
              completedAt: new Date().toISOString(),
              transcript: validTranscript,
              expressionData: expressionSummary,
            });
          } catch (e) {
            console.error('Failed to save session transcript:', e);
          }

          if (validTranscript.length > 0) {
            try {
              await saveConversationLogs(sessionId, validTranscript);
            } catch (e) {
              console.error('Failed to save conversation logs:', e);
            }
          }
        } catch (err) {
          console.error('Error saving session:', err);
        }
      }

      setIsSaving(false);
      router.push(feedbackUrl);
    },
    [
      isSaving,
      disconnect,
      stopPreviewStreams,
      stopActiveCameraStream,
      sessionId,
      role,
      preset.id,
      user,
      getExpressionSummary,
      router,
    ],
  );

  // Active session countdown timer
  useEffect(() => {
    if (!isConnected || isSaving) return;

    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isConnected, isSaving]);

  // Proactive wrap-up signal & auto-finish on 00:00
  useEffect(() => {
    if (!isConnected || isSaving) return;

    if (remainingSeconds <= wrapUpThresholdSeconds && !hasSentWrapUpRef.current && remainingSeconds > 0) {
      wrapUpPendingRef.current = true;
      setWrapUpNotice('Waktu tersisa sebentar, AI akan merangkum dan menutup wawancara.');
    }

    const candidatePaused =
      Date.now() - lastVoiceActiveAtRef.current >= 1500 || remainingSeconds <= 15;

    if (
      wrapUpPendingRef.current &&
      !hasSentWrapUpRef.current &&
      turnState === 'listening' &&
      candidatePaused &&
      remainingSeconds > 0
    ) {
      hasSentWrapUpRef.current = true;
      wrapUpPendingRef.current = false;
      const isIndo = language.toLowerCase() === 'indonesian';
      sendText(
        isIndo
          ? `[Instruksi Sistem] Sisa waktu wawancara tinggal sekitar ${remainingSeconds} detik. Jangan ajukan pertanyaan baru lagi. Ucapkan terima kasih singkat lalu sampaikan secara eksplisit: "Sesi wawancara telah selesai. Silakan klik tombol Akhiri Sesi atau tunggu beberapa detik untuk melihat hasil evaluasi Anda."`
          : `[System Note] Only ${remainingSeconds} seconds remain in the interview. Do not ask any new question. Thank the candidate briefly and conclude explicitly with: "This interview session is now complete. Please click End Session or wait a few seconds to view your evaluation report."`,
      );
    }

    if (remainingSeconds <= 0 && !hasAutoEndedRef.current) {
      if (turnState === 'ai-speaking' || turnState === 'ai-thinking') {
        setWrapUpNotice('Waktu habis, menunggu pewawancara menyelesaikan kalimat penutup...');
        if (timeoutForceTimerRef.current === null) {
          timeoutForceTimerRef.current = window.setTimeout(() => {
            timeoutForceTimerRef.current = null;
            if (!hasAutoEndedRef.current) {
              hasAutoEndedRef.current = true;
              void endInterviewAndSave('timeout');
            }
          }, 8000);
        }
      } else {
        hasAutoEndedRef.current = true;
        void endInterviewAndSave('timeout');
      }
    }
  }, [
    isConnected,
    isSaving,
    remainingSeconds,
    wrapUpThresholdSeconds,
    turnState,
    language,
    sendText,
    endInterviewAndSave,
  ]);

  // Detect AI closing phrase once AI finishes its turn & start automatic end countdown
  useEffect(() => {
    if (
      !isConnected ||
      isSaving ||
      turnState !== 'listening' ||
      autoEndCountdown !== null ||
      autoEndCancelledRef.current
    ) {
      return;
    }

    const lastMsg = transcript[transcript.length - 1];
    if (!lastMsg || lastMsg.role !== 'ai' || !lastMsg.isFinal) return;

    const userTurns = transcript.filter(
      (item) => item.role === 'user' && item.text.trim().length > 0,
    ).length;

    if (
      isClosingInterviewMessage(lastMsg.text) &&
      (userTurns >= 1 || hasSentWrapUpRef.current)
    ) {
      setSessionCompletedNotice(true);
      setAutoEndCountdown(4);
    }
  }, [isConnected, isSaving, turnState, transcript, autoEndCountdown]);

  // Countdown tick for automatic redirect to feedback & analysis
  useEffect(() => {
    if (autoEndCountdown === null || !isConnected || isSaving) return;

    if (autoEndCountdown <= 0) {
      if (!hasAutoEndedRef.current) {
        hasAutoEndedRef.current = true;
        void endInterviewAndSave('completed');
      }
      return;
    }

    const tick = window.setTimeout(() => {
      setAutoEndCountdown((prev) => (prev === null ? null : Math.max(0, prev - 1)));
    }, 1000);

    return () => window.clearTimeout(tick);
  }, [autoEndCountdown, isConnected, isSaving, endInterviewAndSave]);

  useEffect(() => {
    if (!showEndConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving) {
        setShowEndConfirm(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showEndConfirm, isSaving]);

  useEffect(() => {
    const container = transcriptContainerRef.current;
    if (!container || !shouldAutoScrollRef.current) return;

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

    const isIndo = language.toLowerCase() === 'indonesian';
    const scope = focusAreas || role;
    const kickoffPrompt = isIndo
      ? `Mulai sesi wawancara berdurasi ${durationMinutes} menit (${targetQuestions} pertanyaan inti) sekarang. Sapa ${name} dengan hangat dalam maksimal 2 kalimat singkat untuk latihan ${moduleCategory} posisi ${role} (${scope}), tanyakan apakah sudah siap memulai, lalu BERHENTI dan tunggu jawaban kandidat.`
      : `Start this ${durationMinutes}-minute interview (${targetQuestions} main questions) now. Greet ${name} warmly in at most 2 short sentences for the ${moduleCategory} practice targeting ${role} (${scope}), ask if they are ready to start, then STOP and wait for their reply.`;

    await connect({
      initialAudioStream: audioStream,
      initialPrompt: kickoffPrompt,
    });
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
  const userAnswersCount = transcript.filter(
    (item) => item.role === 'user' && item.text.trim().length > 0,
  ).length;
  const isCriticalTime = isConnected && remainingSeconds <= 15;
  const isWarningTime = isConnected && remainingSeconds <= wrapUpThresholdSeconds && !isCriticalTime;

  return (
    <div className="flex flex-col min-h-[calc(100dvh-64px)] md:h-[calc(100vh-64px)] bg-[#0B0E14] text-[#F1F3F5]">
      {/* Top Studio Bar */}
      <header className="px-4 sm:px-6 py-3.5 border-b border-[#222938] flex flex-wrap justify-between items-center gap-3 bg-[#131822]">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-base sm:text-lg font-display font-bold text-white truncate">
              {moduleCategory}
            </h1>
            <span className="px-2 py-0.5 rounded-md bg-[#1C2331] border border-[#2C364A] text-[11px] font-semibold text-[#93C5FD]">
              {preset.label}
            </span>
          </div>
          <p className="text-xs text-[#9BA3B4] truncate mt-0.5">
            {role} • {language} • Target {targetQuestions} pertanyaan
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {/* Progress & Countdown */}
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#222938] text-xs font-medium text-[#CBD5E1] tabular-nums">
            <span>Respon: {userAnswersCount} • Target {targetQuestions} tanya</span>
          </div>

          <div
            aria-label="Sisa waktu wawancara"
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-mono text-xs sm:text-sm font-semibold tabular-nums ${
              isCriticalTime
                ? 'bg-red-500/15 border-red-500/40 text-red-300'
                : isWarningTime
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                  : 'bg-[#0B0E14] border-[#222938] text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{formatCountdown(remainingSeconds)}</span>
          </div>

          <button
            type="button"
            onClick={() => setShowAudioSettings((prev) => !prev)}
            className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1C2331] border border-[#2C364A] text-xs sm:text-sm text-[#E2E8F0] hover:bg-[#242D3F] transition-colors"
          >
            <Settings2 className="w-4 h-4" />
            Audio
          </button>

          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0B0E14] border border-[#222938] text-xs font-semibold">
            <span
              className={`w-2 h-2 rounded-full ${
                isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-[#64748B]'
              }`}
            />
            {isConnected ? 'Aktif' : 'Siap'}
          </div>
        </div>
      </header>

      {showAudioSettings && (
        <div className="px-4 sm:px-6 py-4 border-b border-[#222938] bg-[#131822] grid md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#9BA3B4] mb-1.5">Mikrofon</label>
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
              className="w-full min-h-[40px] bg-[#0B0E14] border border-[#222938] text-[#F1F3F5] px-3 rounded-lg text-sm"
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
            <label className="block text-xs text-[#9BA3B4] mb-1.5">Speaker</label>
            <select
              value={outputDeviceId}
              onChange={async (e) => {
                const value = e.target.value;
                setSelectedOutputDeviceId(value);
                await changeOutputDevice(value);
              }}
              className="w-full min-h-[40px] bg-[#0B0E14] border border-[#222938] text-[#F1F3F5] px-3 rounded-lg text-sm"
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
        {/* Acoustic Stage / Pre-flight Gate */}
        <div className="flex-1 flex flex-col items-center justify-center p-5 sm:p-8 relative border-b md:border-b-0 md:border-r border-[#222938] min-h-[340px] md:min-h-0">
          {error && (
            <div className="absolute top-4 left-4 right-4 z-20 bg-red-500/10 border border-red-500/40 text-red-300 px-4 py-3 rounded-xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <p className="text-sm">{error}</p>
            </div>
          )}

          {(sessionCompletedNotice || autoEndCountdown !== null) && isConnected && !error && (
            <div className="absolute top-4 left-4 right-4 z-20 bg-emerald-500/15 border border-emerald-500/45 text-emerald-100 px-4 py-3 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300 mt-0.5 sm:mt-0" />
                <span>
                  {autoEndCountdown !== null
                    ? `Sesi wawancara telah selesai. Mengalihkan otomatis ke halaman evaluasi dalam ${autoEndCountdown} detik...`
                    : 'Sesi wawancara telah selesai. Silakan akhiri sesi untuk memproses laporan hasil evaluasi.'}
                </span>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                {autoEndCountdown !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      autoEndCancelledRef.current = true;
                      setAutoEndCountdown(null);
                    }}
                    className="min-h-[34px] px-3 rounded-lg border border-emerald-400/35 text-xs font-medium text-emerald-100 hover:bg-emerald-500/20 transition-colors"
                  >
                    Tetap di Sini
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void endInterviewAndSave('completed')}
                  disabled={isSaving}
                  className="min-h-[34px] px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-60"
                >
                  Akhiri &amp; Lihat Hasil
                </button>
              </div>
            </div>
          )}

          {wrapUpNotice && isConnected && !error && !sessionCompletedNotice && autoEndCountdown === null && (
            <div className="absolute top-4 left-4 right-4 z-20 bg-amber-500/10 border border-amber-500/40 text-amber-200 px-4 py-2.5 rounded-xl flex items-center gap-2.5 text-xs sm:text-sm">
              <Clock className="w-4 h-4 shrink-0 text-amber-300" />
              <span>{wrapUpNotice}</span>
            </div>
          )}

          {!isConnected ? (
            <div className="w-full max-w-md bg-[#131822] border border-[#222938] rounded-2xl p-6 space-y-5">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#1D4ED8]/20 border border-[#1D4ED8]/40 text-[#93C5FD] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-display font-bold text-white">
                    Persiapan Perangkat Wawancara
                  </h2>
                  <p className="text-xs text-[#9BA3B4] mt-0.5">
                    Berikan izin mikrofon dan kamera sebelum sesi {preset.shortLabel} dimulai.
                  </p>
                </div>
              </div>

              {/* Camera preview */}
              <div className="relative aspect-video rounded-xl overflow-hidden bg-[#0B0E14] border border-[#222938] flex items-center justify-center">
                <video
                  ref={previewVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover -scale-x-100 ${
                    cameraStatus === 'granted' ? 'block' : 'hidden'
                  }`}
                />
                {cameraStatus !== 'granted' && (
                  <div className="text-center px-4">
                    <Camera className="w-8 h-8 text-[#475569] mx-auto mb-2" />
                    <p className="text-xs text-[#9BA3B4]">
                      {cameraStatus === 'requesting'
                        ? 'Meminta izin kamera...'
                        : cameraStatus === 'denied'
                          ? 'Kamera belum diizinkan (opsional)'
                          : cameraStatus === 'unavailable'
                            ? 'Kamera tidak terdeteksi'
                            : 'Preview kamera tampil setelah izin diberikan'}
                    </p>
                  </div>
                )}
              </div>

              {/* Status indicators + mic level */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs bg-[#0B0E14] px-3.5 py-2.5 rounded-xl border border-[#222938]">
                  <span className="flex items-center gap-2 text-[#E2E8F0] font-medium">
                    <Mic className="w-4 h-4 text-[#60A5FA]" />
                    Mikrofon (Wajib)
                  </span>
                  <span
                    className={`font-semibold flex items-center gap-1 ${
                      micStatus === 'granted'
                        ? 'text-emerald-400'
                        : micStatus === 'denied'
                          ? 'text-red-400'
                          : 'text-[#9BA3B4]'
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
                    <div className="flex justify-between text-[11px] text-[#9BA3B4]">
                      <span>Tes level mikrofon</span>
                      <span>{previewAudioLevel > 4 ? 'Suara terdeteksi' : 'Ucapkan satu kata'}</span>
                    </div>
                    <div className="h-2 bg-[#0B0E14] border border-[#222938] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-75 rounded-full"
                        style={{ width: `${Math.min(100, Math.max(4, previewAudioLevel))}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-xs bg-[#0B0E14] px-3.5 py-2.5 rounded-xl border border-[#222938]">
                  <span className="flex items-center gap-2 text-[#E2E8F0] font-medium">
                    <Camera className="w-4 h-4 text-[#60A5FA]" />
                    Kamera Ekspresi Wajah
                  </span>
                  <span
                    className={`font-semibold ${
                      cameraStatus === 'granted'
                        ? 'text-emerald-400'
                        : cameraStatus === 'denied' || cameraStatus === 'unavailable'
                          ? 'text-amber-300'
                          : 'text-[#9BA3B4]'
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
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs leading-relaxed">
                  {permissionError}
                </div>
              )}

              {micStatus !== 'granted' ? (
                <button
                  type="button"
                  onClick={() => void requestMediaPermissions()}
                  disabled={micStatus === 'requesting' || isConnecting}
                  className="w-full min-h-[46px] flex items-center justify-center gap-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-4 rounded-xl text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  {micStatus === 'requesting' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                  {micStatus === 'requesting'
                    ? 'Meminta Izin...'
                    : micStatus === 'idle'
                      ? 'Izinkan Mikrofon & Kamera'
                      : 'Coba Izin Lagi'}
                </button>
              ) : (
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={() => void requestMediaPermissions()}
                    disabled={isConnecting}
                    className="min-h-[46px] px-4 flex items-center justify-center gap-2 bg-[#1C2331] hover:bg-[#242D3F] border border-[#2C364A] text-[#E2E8F0] rounded-xl text-xs font-semibold transition-colors disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Uji Ulang
                  </button>
                  <button
                    type="button"
                    onClick={handleStartRecording}
                    disabled={isConnecting || !guidesLoaded}
                    className="flex-1 min-h-[46px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white px-5 rounded-xl text-sm font-semibold transition-colors"
                  >
                    {isConnecting || !guidesLoaded ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                    {isConnecting
                      ? 'Menghubungkan...'
                      : !guidesLoaded
                        ? 'Memuat Panduan Soal...'
                        : 'Mulai Wawancara'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="relative w-52 h-52 flex items-center justify-center">
                <div
                  className={`absolute inset-0 rounded-full border transition-all duration-300 ${
                    turnState === 'ai-speaking'
                      ? 'border-[#3B82F6]/60 scale-105'
                      : 'border-[#222938]'
                  }`}
                />
                <div
                  className={`absolute inset-5 rounded-full border transition-all duration-300 ${
                    turnState === 'ai-speaking'
                      ? 'border-[#60A5FA]/50 bg-[#1D4ED8]/10'
                      : 'border-[#222938] bg-[#131822]/70'
                  }`}
                />
                <div
                  className={`relative w-28 h-28 rounded-full border flex items-center justify-center transition-all duration-300 ${
                    turnState === 'ai-speaking'
                      ? 'bg-[#1D4ED8] border-[#60A5FA] scale-105'
                      : 'bg-[#131822] border-[#2C364A]'
                  }`}
                >
                  <Activity className="w-10 h-10 text-white" />
                </div>
              </div>

              <div className="mt-8 text-center space-y-2.5">
                <h2 className="text-xl font-display font-bold text-white">Pewawancara Intervox</h2>
                <span
                  className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold border ${
                    turnState === 'ai-speaking'
                      ? 'bg-[#1D4ED8]/20 border-[#3B82F6]/50 text-[#93C5FD]'
                      : turnState === 'ai-thinking'
                        ? 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                        : isUserMuted
                          ? 'bg-red-500/15 border-red-400/40 text-red-300'
                          : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  }`}
                >
                  {turnStatusLabel}
                </span>
              </div>

              {/* Acoustic Waveform Bars */}
              <div className="absolute bottom-8 left-1/2 -translate-x-1/2 flex items-end gap-1 h-10">
                {[...Array(18)].map((_, i) => (
                  <div
                    key={i}
                    className={`w-1.5 rounded-t-sm transition-all duration-100 ease-out ${
                      micEffectiveMuted ? 'bg-[#334155]' : 'bg-emerald-400'
                    }`}
                    style={{
                      height: !micEffectiveMuted
                        ? `${Math.max(12, Math.min(100, audioLevel * 1.4 + (i % 3) * 8))}%`
                        : '12%',
                      opacity: !micEffectiveMuted ? 0.85 : 0.3,
                    }}
                  />
                ))}
              </div>

              {/* Webcam Preview Badge */}
              <div className="hidden sm:flex absolute bottom-4 left-4 bg-[#131822] border border-[#222938] rounded-xl overflow-hidden w-36 flex-col">
                <div className="relative aspect-video bg-[#0B0E14]">
                  <video
                    ref={cameraVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover -scale-x-100"
                  />
                  {!isCameraActive && (
                    <div className="absolute inset-0 flex items-center justify-center text-[11px] text-[#64748B]">
                      {cameraStatus === 'granted' ? 'Memuat model...' : 'Tanpa Kamera'}
                    </div>
                  )}
                </div>
                <div className="px-2.5 py-1.5 bg-[#0B0E14] text-[11px] flex items-center justify-between border-t border-[#222938]">
                  <span className="text-[#9BA3B4]">Ekspresi</span>
                  <span className="capitalize text-[#93C5FD] font-semibold">
                    {currentExpression?.expression || 'Netral'}
                  </span>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Transcript Rail */}
        <div className="w-full md:w-96 lg:w-[420px] bg-[#131822] flex flex-col h-[42dvh] md:h-full min-h-[250px] md:min-h-0">
          <div className="px-4 py-3.5 border-b border-[#222938] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#9BA3B4]" />
              <h3 className="text-sm font-display font-semibold text-white">Live Transcript</h3>
            </div>
            {isConnected && (
              <span className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-medium">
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
            className="flex-1 overflow-y-auto p-4 space-y-4"
          >
            {transcript.length === 0 && (
              <div className="text-center text-[#64748B] mt-10 text-sm">
                {isConnected
                  ? 'Menunggu pewawancara membuka sesi...'
                  : 'Transkrip percakapan real-time akan tampil di sini saat wawancara berlangsung.'}
              </div>
            )}
            {transcript.map((msg, i) => (
              <div
                key={i}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <span className="text-[11px] text-[#9BA3B4] mb-1 uppercase tracking-wider font-semibold flex items-center gap-1.5">
                  {msg.role === 'ai' ? 'Interviewer' : 'Anda'}
                  {!msg.isFinal && (
                    <span className="inline-block w-1.5 h-1.5 rounded-full bg-[#3B82F6] animate-pulse" />
                  )}
                </span>
                <div
                  className={`px-3.5 py-2.5 rounded-xl max-w-[90%] text-sm leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-[#1C2331] border border-[#222938] text-[#E2E8F0] prose prose-sm prose-invert max-w-none'
                  }`}
                >
                  {msg.role === 'user' ? msg.text : <ReactMarkdown>{msg.text}</ReactMarkdown>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Active Session Controls Bar */}
      {isConnected && (
        <div className="bg-[#131822] border-t border-[#222938] px-4 md:px-6 py-3.5">
          <div className="hidden md:flex h-14 items-center justify-center gap-4">
            <button
              type="button"
              onClick={toggleMute}
              disabled={isAutoMuted}
              title={
                isAutoMuted
                  ? 'Mikrofon dijeda saat AI berbicara'
                  : isUserMuted
                    ? 'Aktifkan mikrofon'
                    : 'Mute mikrofon'
              }
              aria-label={micEffectiveMuted ? 'Mikrofon nonaktif' : 'Mikrofon aktif'}
              className={`min-h-[46px] min-w-[46px] px-4 rounded-xl flex items-center justify-center gap-2 text-sm font-medium border transition-colors disabled:opacity-45 ${
                micEffectiveMuted
                  ? 'bg-red-500/15 border-red-500/40 text-red-300 hover:bg-red-500/25'
                  : 'bg-[#1C2331] border-[#2C364A] text-white hover:bg-[#242D3F]'
              }`}
            >
              {micEffectiveMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{micEffectiveMuted ? 'Mute' : 'Mic Aktif'}</span>
            </button>

            {turnState === 'listening' && !isUserMuted && (
              <button
                type="button"
                onClick={finishUserTurn}
                className="min-h-[46px] flex items-center gap-2 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-5 rounded-xl text-sm font-semibold transition-colors"
              >
                <Send className="w-4 h-4" />
                Selesai Bicara
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                sessionCompletedNotice
                  ? void endInterviewAndSave('completed')
                  : setShowEndConfirm(true)
              }
              className={`min-h-[46px] px-5 rounded-xl text-white flex items-center justify-center gap-2 text-sm font-semibold transition-colors ${
                sessionCompletedNotice
                  ? 'bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-400/50'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {sessionCompletedNotice ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <PhoneOff className="w-4 h-4" />
              )}
              {sessionCompletedNotice ? 'Akhiri & Lihat Hasil' : 'Akhiri Sesi'}
            </button>
          </div>

          <div className="flex items-center justify-center gap-2.5 md:hidden">
            <button
              type="button"
              onClick={toggleMute}
              disabled={isAutoMuted}
              aria-label={micEffectiveMuted ? 'Mikrofon nonaktif' : 'Mikrofon aktif'}
              className={`min-h-[44px] min-w-[44px] px-3 rounded-xl border flex items-center justify-center transition-colors disabled:opacity-45 ${
                micEffectiveMuted
                  ? 'bg-red-500/15 border-red-500/40 text-red-300'
                  : 'bg-[#1C2331] border-[#2C364A] text-white'
              }`}
            >
              {micEffectiveMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {turnState === 'listening' && !isUserMuted && (
              <button
                type="button"
                onClick={finishUserTurn}
                className="min-h-[44px] flex-1 flex items-center justify-center gap-1.5 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white px-4 rounded-xl text-xs font-semibold transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                Selesai Bicara
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                sessionCompletedNotice
                  ? void endInterviewAndSave('completed')
                  : setShowEndConfirm(true)
              }
              className={`min-h-[44px] px-4 rounded-xl text-white flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors ${
                sessionCompletedNotice
                  ? 'bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-400/50'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {sessionCompletedNotice ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <PhoneOff className="w-4 h-4" />
              )}
              {sessionCompletedNotice ? 'Lihat Hasil' : 'Akhiri'}
            </button>
          </div>
        </div>
      )}

      {/* End Interview Confirmation Modal */}
      {showEndConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
          onClick={() => {
            if (!isSaving) setShowEndConfirm(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="end-interview-title"
            onClick={(e) => e.stopPropagation()}
            className="bg-[#131822] border border-[#222938] p-6 rounded-2xl max-w-sm w-full"
          >
            <h3 id="end-interview-title" className="text-lg font-display font-bold text-white mb-2">
              Akhiri Wawancara?
            </h3>
            <p className="text-sm text-[#9BA3B4] mb-6 leading-relaxed">
              Transkrip dan data ekspresi kamera yang tercatat akan disimpan lalu diproses menjadi laporan evaluasi.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowEndConfirm(false)}
                disabled={isSaving}
                className="min-h-[42px] px-4 rounded-xl text-sm font-medium text-[#CBD5E1] border border-[#2C364A] hover:bg-[#1C2331] transition-colors disabled:opacity-40"
              >
                Lanjutkan
              </button>
              <button
                type="button"
                onClick={() => void endInterviewAndSave('manual')}
                disabled={isSaving}
                className="min-h-[42px] px-4 rounded-xl text-sm font-semibold bg-red-600 text-white hover:bg-red-700 transition-colors disabled:opacity-70 inline-flex items-center gap-2"
              >
                {isSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                {isSaving ? 'Menyimpan...' : 'Ya, Akhiri Sesi'}
              </button>
            </div>
          </div>
        </div>
      )}

      {isSaving && (
        <div className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#131822] border border-[#222938] rounded-2xl px-6 py-5 flex items-center gap-3 text-white">
            <Loader2 className="w-5 h-5 animate-spin text-[#60A5FA]" />
            <div>
              <p className="text-sm font-semibold">Menyimpan hasil wawancara...</p>
              <p className="text-xs text-[#9BA3B4]">
                Mohon tunggu, sistem sedang menyiapkan halaman evaluasi.
              </p>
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
        <div className="flex items-center justify-center h-screen bg-[#0B0E14] text-white text-sm">
          Memuat ruang wawancara...
        </div>
      }
    >
      <InterviewSessionContent />
    </Suspense>
  );
}
