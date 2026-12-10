import { useState, useEffect, useRef, useCallback } from "react";
import {
  ActivityHandling,
  EndSensitivity,
  GoogleGenAI,
  LiveServerMessage,
  Modality,
  StartSensitivity,
  ThinkingLevel,
} from "@google/genai";
import { supabase } from "@/lib/supabase";
import {
  AudioQueue,
  PCM_CAPTURE_WORKLET_CODE,
  arrayBufferToBase64,
  base64ToFloat32Array,
  downsampleFloat32ToInt16,
} from "@/lib/audio-utils";

export type LiveTurnState =
  | "idle"
  | "connecting"
  | "ai-thinking"
  | "ai-speaking"
  | "listening";

export type TranscriptEntry = {
  role: "ai" | "user";
  text: string;
  isFinal?: boolean;
};

const LANGUAGE_MAP: Record<string, string> = {
  Indonesian: "id-ID",
  English: "en-US",
  Spanish: "es-ES",
  Japanese: "ja-JP",
};

function cleanTranscriptChunk(raw: string): string {
  return raw.replace(/<[^>]+>/g, "");
}

function appendTranscriptChunk(prev: string, rawChunk: string): string {
  let chunk = cleanTranscriptChunk(rawChunk);
  if (!chunk) return prev;
  if (!prev) return chunk.trimStart();
  if (prev.endsWith(" ") && chunk.startsWith(" ")) {
    chunk = chunk.slice(1);
  }
  return prev + chunk;
}

export function useLiveAPI({
  systemInstruction,
  voiceName = "Zephyr",
  language = "English",
  durationMinutes = 15,
  inputDeviceId,
  outputDeviceId,
}: {
  systemInstruction: string;
  voiceName?: string;
  language?: string;
  durationMinutes?: number;
  inputDeviceId?: string;
  outputDeviceId?: string;
}) {
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [turnState, setTurnState] = useState<LiveTurnState>("idle");
  const [isAutoMuted, setIsAutoMuted] = useState(false);
  const [isUserMuted, setIsUserMuted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [audioLevel, setAudioLevel] = useState(0);

  const sessionRef = useRef<any>(null);
  const activeModelRef = useRef<string>("gemini-3.1-flash-live-preview");
  const audioQueueRef = useRef<AudioQueue | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const workletNodeRef = useRef<AudioWorkletNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const inputDeviceIdRef = useRef<string | undefined>(inputDeviceId);
  const outputDeviceIdRef = useRef<string | undefined>(outputDeviceId);

  const userMutedRef = useRef(false);
  const autoMutedRef = useRef(false);
  const serverTurnActiveRef = useRef(false);
  const audioPlayingRef = useRef(false);
  const postAiGuardUntilRef = useRef<number>(0);
  const unmuteTimerRef = useRef<number | null>(null);
  const setupFallbackTimerRef = useRef<number | null>(null);
  const kickoffWatchdogRef = useRef<number | null>(null);
  const isSessionActiveRef = useRef(false);
  const setupCompleteRef = useRef(false);
  const receivedFirstAiTurnRef = useRef(false);
  const pendingKickoffRef = useRef<string | null>(null);
  const initialAudioStreamRef = useRef<MediaStream | undefined>(undefined);
  const kickoffRetryUsedRef = useRef(false);
  const currentSessionIdRef = useRef(0);
  const isConnectingRef = useRef(false);

  const getMicTrack = useCallback(() => {
    return mediaStreamRef.current?.getAudioTracks()?.[0] || null;
  }, []);

  const applyMicGate = useCallback(() => {
    const track = getMicTrack();
    const shouldEnable =
      isSessionActiveRef.current &&
      !(userMutedRef.current || autoMutedRef.current);
    if (track) {
      track.enabled = shouldEnable;
    }
    setIsRecording(shouldEnable);
    if (!shouldEnable) {
      setAudioLevel(0);
    }
  }, [getMicTrack]);

  const clearUnmuteTimer = useCallback(() => {
    if (unmuteTimerRef.current !== null) {
      window.clearTimeout(unmuteTimerRef.current);
      unmuteTimerRef.current = null;
    }
  }, []);

  const clearLifecycleTimers = useCallback(() => {
    if (setupFallbackTimerRef.current !== null) {
      window.clearTimeout(setupFallbackTimerRef.current);
      setupFallbackTimerRef.current = null;
    }
    if (kickoffWatchdogRef.current !== null) {
      window.clearTimeout(kickoffWatchdogRef.current);
      kickoffWatchdogRef.current = null;
    }
  }, []);

  const dispatchTextOnSession = useCallback((session: any, text: string) => {
    if (/gemini-(3|4)/i.test(activeModelRef.current)) {
      session.sendRealtimeInput({ text });
    } else {
      session.sendClientContent({
        turns: [{ role: "user", parts: [{ text }] }],
        turnComplete: true,
      });
    }
  }, []);

  const lockMicForAi = useCallback(
    (nextState: "ai-thinking" | "ai-speaking") => {
      clearUnmuteTimer();
      autoMutedRef.current = true;
      setIsAutoMuted(true);
      setTurnState(nextState);
      applyMicGate();
    },
    [clearUnmuteTimer, applyMicGate],
  );

  const maybeScheduleMicUnlock = useCallback(() => {
    if (
      !isSessionActiveRef.current ||
      serverTurnActiveRef.current ||
      audioPlayingRef.current
    ) {
      return;
    }

    clearUnmuteTimer();
    const tailGuardMs = 550;
    postAiGuardUntilRef.current = Date.now() + tailGuardMs;
    unmuteTimerRef.current = window.setTimeout(() => {
      unmuteTimerRef.current = null;
      if (
        !isSessionActiveRef.current ||
        serverTurnActiveRef.current ||
        audioPlayingRef.current
      ) {
        return;
      }
      autoMutedRef.current = false;
      setIsAutoMuted(false);
      setTurnState("listening");
      applyMicGate();
    }, tailGuardMs);
  }, [clearUnmuteTimer, applyMicGate]);

  const stopInputCapture = useCallback(() => {
    clearUnmuteTimer();
    if (workletNodeRef.current) {
      workletNodeRef.current.port.onmessage = null;
      try {
        workletNodeRef.current.disconnect();
      } catch {
        // ignore
      }
      workletNodeRef.current = null;
    }
    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      try {
        processorRef.current.disconnect();
      } catch {
        // ignore
      }
      processorRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // ignore
      }
      sourceRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      if (audioContextRef.current.state !== "closed") {
        void audioContextRef.current.close().catch(() => undefined);
      }
      audioContextRef.current = null;
    }
    setIsRecording(false);
    setAudioLevel(0);
  }, [clearUnmuteTimer]);

  const cleanupAudio = useCallback(() => {
    clearLifecycleTimers();
    stopInputCapture();
    if (audioQueueRef.current) {
      audioQueueRef.current.close();
      audioQueueRef.current = null;
    }
    audioPlayingRef.current = false;
  }, [clearLifecycleTimers, stopInputCapture]);

  const startInputCapture = useCallback(
    async (
      sessionPromise: Promise<any>,
      sessionId: number,
      initialAudioStream?: MediaStream,
    ) => {
      stopInputCapture();

      const baseConstraints: MediaTrackConstraints = {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      };

      let stream: MediaStream;
      const reusableTracks = initialAudioStream
        ?.getAudioTracks()
        .filter((t) => t.readyState === "live");

      if (reusableTracks && reusableTracks.length > 0) {
        stream = new MediaStream(reusableTracks);
      } else {
        try {
          const preferredConstraints: MediaTrackConstraints = {
            ...baseConstraints,
            ...(inputDeviceIdRef.current
              ? { deviceId: { exact: inputDeviceIdRef.current } }
              : {}),
          };
          stream = await navigator.mediaDevices.getUserMedia({
            audio: preferredConstraints,
          });
        } catch (err: any) {
          const shouldRetryWithDefault =
            Boolean(inputDeviceIdRef.current) &&
            [
              "NotFoundError",
              "OverconstrainedError",
              "NotReadableError",
            ].includes(err?.name);

          if (!shouldRetryWithDefault) {
            throw err;
          }

          stream = await navigator.mediaDevices.getUserMedia({
            audio: baseConstraints,
          });
        }
      }

      if (currentSessionIdRef.current !== sessionId) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      mediaStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx({ sampleRate: 16000 });
      audioContextRef.current = audioCtx;
      if (audioCtx.state === "suspended") {
        await audioCtx.resume();
      }

      const source = audioCtx.createMediaStreamSource(stream);
      sourceRef.current = source;

      const sendPcmChunk = (pcmBuffer: ArrayBuffer, level: number) => {
        if (
          !isSessionActiveRef.current ||
          currentSessionIdRef.current !== sessionId
        ) {
          return;
        }

        // Strict half-duplex echo barrier: drop all mic frames while AI speaks or during tail guard
        if (
          userMutedRef.current ||
          autoMutedRef.current ||
          serverTurnActiveRef.current ||
          audioPlayingRef.current ||
          Date.now() < postAiGuardUntilRef.current
        ) {
          setAudioLevel(0);
          return;
        }

        setAudioLevel(level);
        const base64Data = arrayBufferToBase64(pcmBuffer);

        void sessionPromise.then((session) => {
          if (
            !isSessionActiveRef.current ||
            currentSessionIdRef.current !== sessionId
          ) {
            return;
          }

          const wsReadyState =
            (session as any)?._ws?.readyState ??
            (session as any)?.ws?.readyState ??
            (session as any)?.socket?.readyState;
          if (
            typeof wsReadyState === "number" &&
            wsReadyState !== WebSocket.OPEN
          ) {
            return;
          }

          try {
            session.sendRealtimeInput({
              audio: {
                data: base64Data,
                mimeType: "audio/pcm;rate=16000",
              },
            });
          } catch {
            // Ignored softly if socket closed mid-turn
          }
        });
      };

      let workletAttached = false;
      if (typeof AudioWorkletNode !== "undefined" && audioCtx.audioWorklet) {
        let blobUrl: string | null = null;
        try {
          blobUrl = URL.createObjectURL(
            new Blob([PCM_CAPTURE_WORKLET_CODE], {
              type: "application/javascript",
            }),
          );
          await audioCtx.audioWorklet.addModule(blobUrl);
          if (currentSessionIdRef.current !== sessionId) return;

          const workletNode = new AudioWorkletNode(
            audioCtx,
            "pcm-capture-processor",
          );
          workletNode.port.onmessage = (event) => {
            const payload = event.data as { pcm?: ArrayBuffer; level?: number };
            if (payload?.pcm) {
              sendPcmChunk(payload.pcm, payload.level ?? 0);
            }
          };
          source.connect(workletNode);
          // Connect to a muted zero-gain sink only if needed to keep Safari clock pulling
          const silentGain = audioCtx.createGain();
          silentGain.gain.value = 0;
          workletNode.connect(silentGain);
          silentGain.connect(audioCtx.destination);
          workletNodeRef.current = workletNode;
          workletAttached = true;
        } catch (err) {
          console.warn(
            "AudioWorklet setup failed, falling back to ScriptProcessor:",
            err,
          );
        } finally {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
        }
      }

      if (!workletAttached) {
        const processor = audioCtx.createScriptProcessor(2048, 1, 1);
        processorRef.current = processor;
        processor.onaudioprocess = (e) => {
          const inputData = e.inputBuffer.getChannelData(0);
          let sumSq = 0;
          for (let i = 0; i < inputData.length; i++) {
            sumSq += inputData[i] * inputData[i];
          }
          const rms = Math.sqrt(sumSq / Math.max(1, inputData.length));
          const pcm16 = downsampleFloat32ToInt16(
            inputData,
            audioCtx.sampleRate,
            16000,
          );
          sendPcmChunk(pcm16.buffer as ArrayBuffer, Math.min(100, rms * 350));
        };
        const silentGain = audioCtx.createGain();
        silentGain.gain.value = 0;
        source.connect(processor);
        processor.connect(silentGain);
        silentGain.connect(audioCtx.destination);
      }

      applyMicGate();
    },
    [stopInputCapture, applyMicGate],
  );

  const disconnect = useCallback(() => {
    currentSessionIdRef.current += 1;
    clearLifecycleTimers();
    isSessionActiveRef.current = false;
    isConnectingRef.current = false;
    setupCompleteRef.current = false;
    receivedFirstAiTurnRef.current = false;
    pendingKickoffRef.current = null;
    initialAudioStreamRef.current = undefined;
    kickoffRetryUsedRef.current = false;
    serverTurnActiveRef.current = false;
    autoMutedRef.current = false;
    userMutedRef.current = false;
    postAiGuardUntilRef.current = 0;
    setIsConnecting(false);
    setIsAutoMuted(false);
    setIsUserMuted(false);
    setTurnState("idle");

    if (sessionRef.current) {
      sessionRef.current
        .then((session: any) => {
          if (session && typeof session.close === "function") {
            try {
              session.close();
            } catch {
              // Ignore if closed
            }
          }
        })
        .catch(() => undefined);
      sessionRef.current = null;
    }

    cleanupAudio();
    setIsConnected(false);
    setIsRecording(false);
  }, [clearLifecycleTimers, cleanupAudio]);

  const connect = useCallback(
    async (options?: {
      initialAudioStream?: MediaStream;
      initialPrompt?: string;
    }) => {
      if (isSessionActiveRef.current || isConnectingRef.current) {
        return;
      }

      const sessionId = currentSessionIdRef.current + 1;
      currentSessionIdRef.current = sessionId;

      try {
        clearLifecycleTimers();
        if (audioQueueRef.current) {
          audioQueueRef.current.close();
          audioQueueRef.current = null;
        }

        // Create and unlock output AudioContext synchronously inside user gesture before any await
        audioQueueRef.current = new AudioQueue(
          24000,
          outputDeviceIdRef.current,
          (playing) => {
            if (currentSessionIdRef.current !== sessionId) return;
            audioPlayingRef.current = playing;
            if (playing) {
              lockMicForAi("ai-speaking");
            } else {
              maybeScheduleMicUnlock();
            }
          },
        );
        void audioQueueRef.current.unlock();

        const trimmedInitialPrompt = options?.initialPrompt?.trim() || null;
        setupCompleteRef.current = false;
        receivedFirstAiTurnRef.current = false;
        kickoffRetryUsedRef.current = false;
        pendingKickoffRef.current = trimmedInitialPrompt;
        initialAudioStreamRef.current = options?.initialAudioStream;

        isConnectingRef.current = true;
        isSessionActiveRef.current = false;
        audioPlayingRef.current = false;
        setIsConnecting(true);
        setError(null);
        setTranscript([]);

        if (trimmedInitialPrompt) {
          serverTurnActiveRef.current = true;
          lockMicForAi("ai-thinking");
        } else {
          serverTurnActiveRef.current = false;
          autoMutedRef.current = false;
          setIsAutoMuted(false);
          setTurnState("connecting");
        }

        const {
          data: { session: authSession },
        } = await supabase.auth.getSession();
        if (!authSession?.access_token) {
          throw new Error("Sesi login tidak ditemukan. Silakan login kembali.");
        }

        const tokenRes = await fetch("/api/gemini/live-token", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authSession.access_token}`,
          },
          body: JSON.stringify({
            voiceName,
            language,
            durationMinutes,
            systemInstruction,
          }),
        });

        const tokenPayload = await tokenRes.json().catch(() => ({}));
        if (!tokenRes.ok || !tokenPayload?.token || !tokenPayload?.model) {
          throw new Error(
            tokenPayload?.error || "Gagal membuat token sesi AI Live.",
          );
        }

        if (currentSessionIdRef.current !== sessionId) {
          isConnectingRef.current = false;
          setIsConnecting(false);
          setTurnState("idle");
          return;
        }

        activeModelRef.current = tokenPayload.model;
        const langCode =
          tokenPayload.languageCode || LANGUAGE_MAP[language] || "en-US";
        const isGemini3Or4 = /gemini-(3|4)/i.test(tokenPayload.model);

        const ai = new GoogleGenAI({
          apiKey: tokenPayload.token,
          httpOptions: { apiVersion: "v1alpha" },
        });

        let sessionPromiseRef: Promise<any> | null = null;

        const handleSetupReady = (targetSessionId: number) => {
          if (
            setupCompleteRef.current ||
            currentSessionIdRef.current !== targetSessionId
          ) {
            return;
          }
          setupCompleteRef.current = true;
          if (setupFallbackTimerRef.current !== null) {
            window.clearTimeout(setupFallbackTimerRef.current);
            setupFallbackTimerRef.current = null;
          }

          isSessionActiveRef.current = true;
          isConnectingRef.current = false;
          setIsConnecting(false);
          setIsConnected(true);

          const activePromise = sessionPromiseRef || sessionRef.current;
          const initialStream = initialAudioStreamRef.current;
          initialAudioStreamRef.current = undefined;

          if (activePromise) {
            void startInputCapture(
              activePromise,
              targetSessionId,
              initialStream,
            ).catch((err: any) => {
              if (currentSessionIdRef.current !== targetSessionId) return;
              const micErrorMessage =
                err?.message || err?.name || "Unknown microphone error";
              setError("Microphone access denied or failed: " + micErrorMessage);
              disconnect();
            });
          } else if (initialStream) {
            initialStream.getTracks().forEach((t) => t.stop());
          }

          const kickoffText = pendingKickoffRef.current;
          pendingKickoffRef.current = null;

          if (kickoffText && activePromise) {
            serverTurnActiveRef.current = true;
            lockMicForAi("ai-thinking");

            const sendKickoff = (attemptText: string) => {
              void activePromise.then((session: any) => {
                if (
                  !isSessionActiveRef.current ||
                  currentSessionIdRef.current !== targetSessionId
                ) {
                  return;
                }
                try {
                  dispatchTextOnSession(session, attemptText);
                } catch (err) {
                  console.error("Failed to send kickoff turn:", err);
                  serverTurnActiveRef.current = false;
                  maybeScheduleMicUnlock();
                }
              });
            };

            sendKickoff(kickoffText);

            kickoffWatchdogRef.current = window.setTimeout(() => {
              kickoffWatchdogRef.current = null;
              if (
                !isSessionActiveRef.current ||
                currentSessionIdRef.current !== targetSessionId ||
                receivedFirstAiTurnRef.current
              ) {
                return;
              }
              if (!kickoffRetryUsedRef.current) {
                kickoffRetryUsedRef.current = true;
                sendKickoff(kickoffText);
                kickoffWatchdogRef.current = window.setTimeout(() => {
                  kickoffWatchdogRef.current = null;
                  if (
                    !isSessionActiveRef.current ||
                    currentSessionIdRef.current !== targetSessionId ||
                    receivedFirstAiTurnRef.current
                  ) {
                    return;
                  }
                  serverTurnActiveRef.current = false;
                  maybeScheduleMicUnlock();
                }, 7000);
              }
            }, 7000);
          } else {
            serverTurnActiveRef.current = false;
            autoMutedRef.current = false;
            setIsAutoMuted(false);
            setTurnState("listening");
            applyMicGate();
          }
        };

        const sessionPromise = ai.live.connect({
          model: tokenPayload.model,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName } },
              languageCode: langCode,
            },
            thinkingConfig: isGemini3Or4
              ? { thinkingLevel: ThinkingLevel.MINIMAL }
              : { thinkingBudget: 0 },
            systemInstruction,
            outputAudioTranscription: {},
            inputAudioTranscription: {},
            realtimeInputConfig: {
              activityHandling: ActivityHandling.NO_INTERRUPTION,
              automaticActivityDetection: {
                disabled: false,
                startOfSpeechSensitivity:
                  StartSensitivity.START_SENSITIVITY_HIGH,
                endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
                prefixPaddingMs: 200,
                silenceDurationMs: 1200,
              },
            },
          },
          callbacks: {
            onopen: () => {
              if (currentSessionIdRef.current !== sessionId) return;
              isSessionActiveRef.current = true;
              setupFallbackTimerRef.current = window.setTimeout(() => {
                setupFallbackTimerRef.current = null;
                handleSetupReady(sessionId);
              }, 3500);
            },
            onmessage: (message: LiveServerMessage) => {
              if (currentSessionIdRef.current !== sessionId) {
                return;
              }

              if ((message as any)?.setupComplete) {
                handleSetupReady(sessionId);
              }

              if (!isSessionActiveRef.current) {
                return;
              }

              const serverContent = message.serverContent as any;
              if (!serverContent) return;

              // Audio parts (loop through all parts, never assume index 0)
              const parts = serverContent.modelTurn?.parts;
              if (Array.isArray(parts) && audioQueueRef.current) {
                for (const part of parts) {
                  const base64Audio = part?.inlineData?.data;
                  if (base64Audio) {
                    if (!receivedFirstAiTurnRef.current) {
                      receivedFirstAiTurnRef.current = true;
                      if (kickoffWatchdogRef.current !== null) {
                        window.clearTimeout(kickoffWatchdogRef.current);
                        kickoffWatchdogRef.current = null;
                      }
                    }
                    serverTurnActiveRef.current = true;
                    lockMicForAi("ai-speaking");
                    const float32Array = base64ToFloat32Array(base64Audio);
                    audioQueueRef.current.playChunk(float32Array);
                  }
                }
              }

              // Interruption event
              if (serverContent.interrupted) {
                serverTurnActiveRef.current = false;
                audioQueueRef.current?.stopAll();
                setTranscript((prev) => {
                  const last = prev[prev.length - 1];
                  if (last && last.role === "ai" && !last.isFinal) {
                    const updated = [...prev];
                    updated[updated.length - 1] = { ...last, isFinal: true };
                    return updated;
                  }
                  return prev;
                });
                maybeScheduleMicUnlock();
              }

              // AI Output Transcription (realtime streaming text)
              if (serverContent.outputTranscription) {
                const rawText = serverContent.outputTranscription.text || "";
                const finished = Boolean(
                  serverContent.outputTranscription.finished,
                );
                if (rawText || finished) {
                  if (!receivedFirstAiTurnRef.current) {
                    receivedFirstAiTurnRef.current = true;
                    if (kickoffWatchdogRef.current !== null) {
                      window.clearTimeout(kickoffWatchdogRef.current);
                      kickoffWatchdogRef.current = null;
                    }
                  }
                  serverTurnActiveRef.current = true;
                  if (!audioPlayingRef.current) {
                    lockMicForAi("ai-speaking");
                  }
                  setTranscript((prev) => {
                    const next = [...prev];
                    const last = next[next.length - 1];
                    if (last && last.role === "user" && !last.isFinal) {
                      next[next.length - 1] = { ...last, isFinal: true };
                    }
                    const currentLast = next[next.length - 1];
                    if (
                      currentLast &&
                      currentLast.role === "ai" &&
                      !currentLast.isFinal
                    ) {
                      const mergedText = rawText
                        ? appendTranscriptChunk(currentLast.text, rawText)
                        : currentLast.text;
                      next[next.length - 1] = {
                        ...currentLast,
                        text: mergedText,
                        isFinal: finished,
                      };
                      return next;
                    }
                    const cleaned = cleanTranscriptChunk(rawText).trimStart();
                    if (cleaned) {
                      next.push({
                        role: "ai",
                        text: cleaned,
                        isFinal: finished,
                      });
                    }
                    return next;
                  });
                }
              }

              // User Input Transcription (only accept when AI is not actively speaking)
              if (serverContent.inputTranscription) {
                const rawText = serverContent.inputTranscription.text || "";
                const finished = Boolean(
                  serverContent.inputTranscription.finished,
                );
                const ignoreEcho =
                  autoMutedRef.current ||
                  serverTurnActiveRef.current ||
                  audioPlayingRef.current;

                if (!ignoreEcho && (rawText || finished)) {
                  setTranscript((prev) => {
                    const next = [...prev];
                    const last = next[next.length - 1];
                    if (last && last.role === "ai" && !last.isFinal) {
                      next[next.length - 1] = { ...last, isFinal: true };
                    }
                    const currentLast = next[next.length - 1];
                    if (
                      currentLast &&
                      currentLast.role === "user" &&
                      !currentLast.isFinal
                    ) {
                      const mergedText = rawText
                        ? appendTranscriptChunk(currentLast.text, rawText)
                        : currentLast.text;
                      next[next.length - 1] = {
                        ...currentLast,
                        text: mergedText,
                        isFinal: finished,
                      };
                      return next;
                    }
                    const cleaned = cleanTranscriptChunk(rawText).trimStart();
                    if (cleaned) {
                      next.push({
                        role: "user",
                        text: cleaned,
                        isFinal: finished,
                      });
                    }
                    return next;
                  });
                }
              }

              // Turn complete -> mark AI transcript final and unmute once audio queue finishes draining
              if (serverContent.turnComplete) {
                serverTurnActiveRef.current = false;
                setTranscript((prev) => {
                  const last = prev[prev.length - 1];
                  if (last && !last.isFinal) {
                    const updated = [...prev];
                    updated[updated.length - 1] = { ...last, isFinal: true };
                    return updated;
                  }
                  return prev;
                });
                maybeScheduleMicUnlock();
              }
            },
            onerror: (err) => {
              if (currentSessionIdRef.current !== sessionId) return;
              console.error("Live API Error:", err);
              clearLifecycleTimers();
              isSessionActiveRef.current = false;
              isConnectingRef.current = false;
              serverTurnActiveRef.current = false;
              setIsConnecting(false);
              setTurnState("idle");

              const errMessage =
                (err as any)?.message ||
                (err as any)?.error?.message ||
                (err as any)?.statusText ||
                "Unknown connection error";
              setError("Connection error occurred: " + errMessage);
            },
            onclose: (event?: any) => {
              if (currentSessionIdRef.current !== sessionId) return;
              clearLifecycleTimers();
              isSessionActiveRef.current = false;
              isConnectingRef.current = false;
              serverTurnActiveRef.current = false;
              setIsConnecting(false);
              setIsConnected(false);
              setIsRecording(false);
              setTurnState("idle");
              cleanupAudio();

              const closeCode = event?.code;
              const closeReason = event?.reason;
              if (typeof closeCode === "number" && closeCode !== 1000) {
                const reasonText = closeReason ? ` (${closeReason})` : "";
                const modelHint =
                  closeCode === 1008
                    ? " Check GEMINI_LIVE_MODEL and ensure the model supports realtime bidiGenerateContent."
                    : "";
                setError(
                  `Live connection closed [${closeCode}]${reasonText}${modelHint}`,
                );
              }
            },
          },
        });

        sessionPromiseRef = sessionPromise;
        sessionRef.current = sessionPromise;
      } catch (err: any) {
        clearLifecycleTimers();
        cleanupAudio();
        pendingKickoffRef.current = null;
        initialAudioStreamRef.current = undefined;
        isConnectingRef.current = false;
        serverTurnActiveRef.current = false;
        autoMutedRef.current = false;
        setIsAutoMuted(false);
        setIsConnecting(false);
        setTurnState("idle");
        setError("Failed to connect: " + (err?.message || "Unknown error"));
      }
    },
    [
      systemInstruction,
      voiceName,
      language,
      durationMinutes,
      disconnect,
      cleanupAudio,
      clearLifecycleTimers,
      startInputCapture,
      lockMicForAi,
      maybeScheduleMicUnlock,
      applyMicGate,
      dispatchTextOnSession,
    ],
  );

  useEffect(() => {
    inputDeviceIdRef.current = inputDeviceId;
  }, [inputDeviceId]);

  useEffect(() => {
    outputDeviceIdRef.current = outputDeviceId;
    if (audioQueueRef.current && outputDeviceId) {
      void audioQueueRef.current.setOutputDevice(outputDeviceId);
    }
  }, [outputDeviceId]);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  const toggleMute = useCallback(() => {
    const nextMuted = !userMutedRef.current;
    userMutedRef.current = nextMuted;
    setIsUserMuted(nextMuted);
    applyMicGate();

    if (
      nextMuted &&
      sessionRef.current &&
      isSessionActiveRef.current &&
      !autoMutedRef.current
    ) {
      void sessionRef.current.then((session: any) => {
        if (!isSessionActiveRef.current) return;
        try {
          session.sendRealtimeInput({ audioStreamEnd: true });
        } catch {
          // ignore
        }
      });
    }
  }, [applyMicGate]);

  const sendText = useCallback(
    (text: string) => {
      if (!sessionRef.current || !isSessionActiveRef.current) return;

      serverTurnActiveRef.current = true;
      lockMicForAi("ai-thinking");

      void sessionRef.current.then((session: any) => {
        if (!isSessionActiveRef.current) return;
        try {
          dispatchTextOnSession(session, text);
        } catch (err) {
          console.error("Failed to send text turn:", err);
          serverTurnActiveRef.current = false;
          maybeScheduleMicUnlock();
        }
      });
    },
    [dispatchTextOnSession, lockMicForAi, maybeScheduleMicUnlock],
  );

  const finishUserTurn = useCallback(() => {
    if (
      !sessionRef.current ||
      !isSessionActiveRef.current ||
      autoMutedRef.current
    ) {
      return;
    }

    serverTurnActiveRef.current = true;
    lockMicForAi("ai-thinking");

    void sessionRef.current.then((session: any) => {
      if (!isSessionActiveRef.current) return;
      try {
        session.sendRealtimeInput({ audioStreamEnd: true });
      } catch (err) {
        console.error("Failed to flush audioStreamEnd:", err);
      }
    });
  }, [lockMicForAi]);

  const changeInputDevice = useCallback(
    async (deviceId: string) => {
      inputDeviceIdRef.current = deviceId;
      if (isConnected && sessionRef.current) {
        try {
          await startInputCapture(
            sessionRef.current,
            currentSessionIdRef.current,
          );
        } catch (err: any) {
          setError("Failed to switch microphone: " + err.message);
        }
      }
    },
    [isConnected, startInputCapture],
  );

  const changeOutputDevice = useCallback(async (deviceId: string) => {
    outputDeviceIdRef.current = deviceId;
    if (audioQueueRef.current) {
      await audioQueueRef.current.setOutputDevice(deviceId);
    }
  }, []);

  return {
    isConnected,
    isConnecting,
    isRecording,
    turnState,
    isAiSpeaking: turnState === "ai-speaking" || turnState === "ai-thinking",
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
  };
}
