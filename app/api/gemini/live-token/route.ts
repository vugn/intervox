import { NextRequest, NextResponse } from 'next/server';
import {
  ActivityHandling,
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  ThinkingLevel,
  type LiveConnectConfig,
} from '@google/genai';
import { checkRateLimit, verifyBearerUser } from '@/lib/server-auth';

export const runtime = 'nodejs';
export const maxDuration = 30;

const ALLOWED_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);
const LANGUAGE_CODES: Record<string, string> = {
  Indonesian: 'id-ID',
  English: 'en-US',
  Spanish: 'es-ES',
  Japanese: 'ja-JP',
};

export async function POST(request: NextRequest) {
  const auth = await verifyBearerUser(request.headers.get('authorization'));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!auth.profile || auth.profile.account_status !== 'approved') {
    return NextResponse.json(
      { error: 'Akun Anda belum diverifikasi oleh administrator.' },
      { status: 403 },
    );
  }

  const limit = checkRateLimit(`live:${auth.authUser.id}`, 8, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan sesi live. Coba lagi nanti.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const rawVoice = typeof body?.voiceName === 'string' ? body.voiceName.trim() : '';
  const safeVoice = ALLOWED_VOICES.has(rawVoice) ? rawVoice : 'Zephyr';

  const rawLanguage = typeof body?.language === 'string' ? body.language.trim() : '';
  const langCode = LANGUAGE_CODES[rawLanguage] || LANGUAGE_CODES.English;

  const rawDuration = Number(body?.durationMinutes);
  const safeDurationMinutes = Number.isFinite(rawDuration)
    ? Math.max(2, Math.min(25, Math.round(rawDuration)))
    : 15;

  const trimmedInstruction =
    typeof body?.systemInstruction === 'string' ? body.systemInstruction.trim() : '';
  if (!trimmedInstruction || trimmedInstruction.length > 12000) {
    return NextResponse.json(
      { error: 'systemInstruction must be a non-empty string up to 12000 characters.' },
      { status: 400 },
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      { error: 'Server Gemini API key is not configured.' },
      { status: 500 },
    );
  }

  const liveModel =
    process.env.GEMINI_LIVE_MODEL?.trim() || 'gemini-3.1-flash-live-preview';

  const liveConfig: LiveConnectConfig = {
    responseModalities: [Modality.AUDIO],
    speechConfig: {
      voiceConfig: { prebuiltVoiceConfig: { voiceName: safeVoice } },
      languageCode: langCode,
    },
    thinkingConfig: /gemini-(3|4)/i.test(liveModel)
      ? { thinkingLevel: ThinkingLevel.MINIMAL }
      : { thinkingBudget: 0 },
    systemInstruction: trimmedInstruction,
    outputAudioTranscription: {},
    inputAudioTranscription: {},
    realtimeInputConfig: {
      activityHandling: ActivityHandling.NO_INTERRUPTION,
      automaticActivityDetection: {
        disabled: false,
        startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
        endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
        prefixPaddingMs: 200,
        silenceDurationMs: 1200,
      },
    },
  };

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: 'v1alpha' },
    });

    const tokenLifetimeMinutes = Math.min(30, safeDurationMinutes + 5);
    const expireTime = new Date(Date.now() + tokenLifetimeMinutes * 60 * 1000).toISOString();
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString();

    const authToken = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
        liveConnectConstraints: {
          model: liveModel,
          config: liveConfig,
        },
      },
    });

    if (!authToken?.name) {
      return NextResponse.json(
        { error: 'Failed to create Gemini ephemeral token.' },
        { status: 502 },
      );
    }

    return NextResponse.json(
      {
        token: authToken.name,
        model: liveModel,
        languageCode: langCode,
        expireTime,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    console.error('Gemini live token error:', error?.message || 'Unknown error');
    return NextResponse.json(
      { error: 'Failed to initialize live interview session token.' },
      { status: 502 },
    );
  }
}
