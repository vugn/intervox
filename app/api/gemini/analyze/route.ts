import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type } from '@google/genai';
import { checkRateLimit, verifyBearerUser } from '@/lib/server-auth';
import {
  getAppBaseUrl,
  getInterviewAnalysisReadyEmailTemplate,
  sendEmail,
} from '@/lib/email-service';

export const runtime = 'nodejs';
export const maxDuration = 60;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function clampText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

function clampScore(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export async function POST(request: NextRequest) {
  const auth = await verifyBearerUser(request.headers.get('authorization'));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  if (!auth.profile || auth.profile.account_status !== 'approved') {
    return NextResponse.json(
      { error: 'Akun Anda belum disetujui untuk menjalankan analisis AI.' },
      { status: 403 },
    );
  }

  const limit = checkRateLimit(`analyze:${auth.authUser.id}`, 12, 10 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Terlalu banyak permintaan analisis. Silakan coba lagi nanti.' },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } },
    );
  }

  let body: any;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const sessionId = typeof body?.sessionId === 'string' ? body.sessionId.trim() : '';
  if (!UUID_PATTERN.test(sessionId)) {
    return NextResponse.json({ error: 'Invalid sessionId' }, { status: 400 });
  }

  const { data: sessionRow, error: sessionErr } = await auth.supabase
    .from('interview_sessions')
    .select('id, user_id, candidate_name, candidate_email, role_target')
    .eq('id', sessionId)
    .maybeSingle();

  if (sessionErr) {
    console.error('Analyze session lookup error:', sessionErr.message);
    return NextResponse.json({ error: 'Failed to verify session ownership' }, { status: 500 });
  }

  const isStaff = ['administrator', 'lecturer'].includes(auth.profile?.role || '');
  if (!sessionRow || (sessionRow.user_id !== auth.profile.id && !isStaff)) {
    return NextResponse.json(
      { error: 'Forbidden: session does not exist or access denied' },
      { status: 403 },
    );
  }

  const rawExpr = body?.expressionData;
  const hasExpr =
    rawExpr &&
    typeof rawExpr === 'object' &&
    typeof rawExpr.totalFramesAnalyzed === 'number' &&
    rawExpr.totalFramesAnalyzed > 0;

  const rawTranscript = body?.transcript;
  if (!Array.isArray(rawTranscript) || rawTranscript.length > 300) {
    return NextResponse.json(
      { error: 'Transcript must be an array with at most 300 turns.' },
      { status: 400 },
    );
  }

  const transcriptLines: string[] = [];
  let userTurnCount = 0;
  let totalTranscriptChars = 0;
  for (const item of rawTranscript) {
    if (!item || typeof item !== 'object' || typeof item.text !== 'string') continue;
    const text = item.text.trim().slice(0, 4000);
    if (!text) continue;
    if (item.role === 'user') userTurnCount += 1;
    const speaker = item.role === 'user' ? 'Candidate' : 'Interviewer';
    const line = `${speaker}: ${text}`;
    totalTranscriptChars += line.length + 1;
    if (totalTranscriptChars > 60000) {
      return NextResponse.json(
        { error: 'Transcript exceeds maximum allowed length (60000 characters).' },
        { status: 400 },
      );
    }
    transcriptLines.push(line);
  }

  if (transcriptLines.length < 1 && !hasExpr) {
    return NextResponse.json(
      { error: 'Transkrip atau data ekspresi minimal memiliki 1 dialog untuk dianalisis.' },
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

  const role = clampText(body?.role, 'General', 200);
  const language = clampText(body?.language, 'English', 60);
  const difficulty = clampText(body?.difficulty, 'medium', 40);
  const interviewType = clampText(body?.interviewType, 'Professional', 100);
  const moduleCategory = clampText(body?.moduleCategory, 'General', 160);
  const scoringGuide = clampText(
    body?.scoringGuide,
    'Use balanced criteria for communication, technical depth, problem solving, and culture fit.',
    4000,
  );
  const transcriptText =
    transcriptLines.length > 0
      ? transcriptLines.join('\n')
      : '(Sesi berakhir sangat singkat sebelum jawaban lisan tercatat. Evaluasi difokuskan pada kesiapan sesi dan data ekspresi webcam yang tersedia.)';

  const shortSessionNote =
    userTurnCount <= 1
      ? '\nNote: This is a brief/demo session with limited spoken turns. Still produce a complete, fair, objective evaluation based on all observed dialogue and facial expression telemetry. Explicitly note in weaknesses and STAR fields where additional elaboration would strengthen the answer.'
      : '';

  const outputLanguageInstruction = /indo|id/i.test(language)
    ? 'Write all descriptive strings (strengths, weaknesses, overallFeedback, expressionFeedback, starAnalysis values) in clear, natural Bahasa Indonesia.'
    : `Write all descriptive strings in ${language}.`;

  const expressionSection = hasExpr
    ? `
Facial Expression Data from Webcam (analyzed every 500ms):
- Dominant Expression: ${clampText(rawExpr.dominantExpression, 'neutral', 50)}
- Confidence Score: ${clampScore(rawExpr.confidenceScore)}/100
- Nervousness Indicator: ${clampScore(rawExpr.nervousnessIndicator)}/100
- Expression Distribution: ${JSON.stringify(rawExpr.expressionDistribution || {}).slice(0, 1000)}

Please incorporate the facial expression data to provide feedback on the candidate's body language and non-verbal communication.
`
    : 'Note: No facial expression data was provided for this session.';

  const analysisPrompt = `Analyze the following interview transcript for a ${role} position.
Language: ${language}
Difficulty: ${difficulty}
Interview type: ${interviewType}
Category: ${moduleCategory}

Scoring criteria reference:
${scoringGuide}

Transcript:
${transcriptText}
${shortSessionNote}

${expressionSection}

${outputLanguageInstruction}

Provide a detailed analysis including:
1. Key Strengths (list of 3-5 points)
2. Areas for Improvement (list of 2-4 points)
3. Overall Feedback (a short paragraph)
4. Scores (0-100) for: Communication, Technical Skills, Problem Solving, Culture Fit, and Expression.
5. STAR Method Breakdown: Extract the candidate's core behavioral answer and map it into Situation, Task, Action, and Result. If they didn't follow it well, explain what was missing in the respective fields.

Return ONLY a valid JSON object matching this schema:
{
  "strengths": ["...", "..."],
  "weaknesses": ["...", "..."],
  "overallFeedback": "...",
  "scores": {
    "communication": 85,
    "technical": 70,
    "problemSolving": 80,
    "cultureFit": 90,
    "expression": 75
  },
  "expressionAnalysis": {
    "confidenceLevel": "tinggi/sedang/rendah",
    "expressionFeedback": "...",
    "dominantExpression": "neutral"
  },
  "starAnalysis": {
    "situation": "...",
    "task": "...",
    "action": "...",
    "result": "..."
  }
}`;

  const analysisModel = process.env.GEMINI_TEXT_MODEL?.trim() || 'gemini-2.5-flash';
  const ai = new GoogleGenAI({ apiKey });

  const aiPromise = ai.models.generateContent({
    model: analysisModel,
    contents: analysisPrompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
          weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
          overallFeedback: { type: Type.STRING },
          scores: {
            type: Type.OBJECT,
            properties: {
              communication: { type: Type.NUMBER },
              technical: { type: Type.NUMBER },
              problemSolving: { type: Type.NUMBER },
              cultureFit: { type: Type.NUMBER },
              expression: { type: Type.NUMBER },
            },
            required: ['communication', 'technical', 'problemSolving', 'cultureFit', 'expression'],
          },
          expressionAnalysis: {
            type: Type.OBJECT,
            properties: {
              confidenceLevel: { type: Type.STRING },
              expressionFeedback: { type: Type.STRING },
              dominantExpression: { type: Type.STRING },
            },
            required: ['confidenceLevel', 'expressionFeedback', 'dominantExpression'],
          },
          starAnalysis: {
            type: Type.OBJECT,
            properties: {
              situation: { type: Type.STRING },
              task: { type: Type.STRING },
              action: { type: Type.STRING },
              result: { type: Type.STRING },
            },
            required: ['situation', 'task', 'action', 'result'],
          },
        },
        required: [
          'strengths',
          'weaknesses',
          'overallFeedback',
          'scores',
          'expressionAnalysis',
          'starAnalysis',
        ],
      },
    },
  });

  let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timeoutHandle = setTimeout(() => reject(new Error('AI_TIMEOUT')), 55000);
  });

  try {
    const response = await Promise.race([aiPromise, timeoutPromise]);
    if (timeoutHandle) clearTimeout(timeoutHandle);

    const parsed = JSON.parse(response.text || '{}');
    if (!parsed || typeof parsed !== 'object' || !parsed.scores) {
      return NextResponse.json({ error: 'Invalid AI response format' }, { status: 502 });
    }

    const normalized = {
      strengths: Array.isArray(parsed.strengths) ? parsed.strengths.map(String) : [],
      weaknesses: Array.isArray(parsed.weaknesses) ? parsed.weaknesses.map(String) : [],
      overallFeedback: typeof parsed.overallFeedback === 'string' ? parsed.overallFeedback : '',
      scores: {
        communication: clampScore(parsed.scores.communication),
        technical: clampScore(parsed.scores.technical),
        problemSolving: clampScore(parsed.scores.problemSolving),
        cultureFit: clampScore(parsed.scores.cultureFit),
        expression: clampScore(parsed.scores.expression),
      },
      expressionAnalysis: {
        confidenceLevel: String(parsed.expressionAnalysis?.confidenceLevel || ''),
        expressionFeedback: String(parsed.expressionAnalysis?.expressionFeedback || ''),
        dominantExpression: String(parsed.expressionAnalysis?.dominantExpression || 'neutral'),
      },
      starAnalysis: {
        situation: String(parsed.starAnalysis?.situation || ''),
        task: String(parsed.starAnalysis?.task || ''),
        action: String(parsed.starAnalysis?.action || ''),
        result: String(parsed.starAnalysis?.result || ''),
      },
    };

    let emailNotified = false;
    try {
      const emailRate = checkRateLimit(`email:analysis:${sessionId}`, 2, 10 * 60 * 1000);
      if (emailRate.allowed) {
        let recipientEmail = sessionRow.candidate_email?.trim() || '';
        let candidateName = sessionRow.candidate_name?.trim() || '';

        if ((!recipientEmail || !candidateName) && sessionRow.user_id) {
          const { data: ownerRow } = await auth.supabase
            .from('users')
            .select('email, full_name')
            .eq('id', sessionRow.user_id)
            .maybeSingle();
          if (!recipientEmail && ownerRow?.email) recipientEmail = ownerRow.email.trim();
          if (!candidateName && ownerRow?.full_name) candidateName = ownerRow.full_name.trim();
        }

        if (!recipientEmail && auth.authUser.email) {
          recipientEmail = auth.authUser.email.trim();
        }

        if (recipientEmail) {
          const overallScore = Math.round(
            (normalized.scores.communication +
              normalized.scores.technical +
              normalized.scores.problemSolving +
              normalized.scores.cultureFit +
              normalized.scores.expression) /
              5,
          );
          const safeName = candidateName || recipientEmail.split('@')[0];
          const targetRole = sessionRow.role_target || role;
          const reportUrl = `${getAppBaseUrl()}/dashboard/report/${sessionId}`;

          const emailRes = await sendEmail({
            to: recipientEmail,
            subject: `Hasil Analisis Wawancara ${targetRole} Sudah Keluar (${overallScore}/100)`,
            html: getInterviewAnalysisReadyEmailTemplate({
              candidateName: safeName,
              roleTarget: targetRole,
              overallScore,
              scores: normalized.scores,
              overallFeedback: normalized.overallFeedback,
              reportUrl,
            }),
          });
          emailNotified = Boolean(emailRes?.success);
        }
      }
    } catch (emailErr) {
      console.error('Failed to send analysis notification email:', emailErr);
    }

    return NextResponse.json(
      { analysis: normalized, emailNotified },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error: any) {
    if (timeoutHandle) clearTimeout(timeoutHandle);
    if (error?.message === 'AI_TIMEOUT') {
      return NextResponse.json(
        { error: 'AI analysis timed out after 55 seconds.' },
        { status: 504 },
      );
    }
    console.error('Gemini analyze error:', error?.message || 'Unknown error');
    return NextResponse.json(
      { error: 'Failed to analyze interview with AI.' },
      { status: 502 },
    );
  }
}
