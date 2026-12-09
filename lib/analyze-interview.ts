'use client';

import { supabase } from '@/lib/supabase';
import { updateSession, saveAnalysisResult, saveRecommendations } from '@/lib/data-service';

export interface AnalysisResult {
  strengths: string[];
  weaknesses: string[];
  overallFeedback: string;
  scores: {
    communication: number;
    technical: number;
    problemSolving: number;
    cultureFit: number;
    expression?: number;
  };
  expressionAnalysis?: {
    confidenceLevel: string;
    expressionFeedback: string;
    dominantExpression: string;
  };
  starAnalysis?: {
    situation: string;
    task: string;
    action: string;
    result: string;
  };
}

export interface AnalyzeSessionParams {
  sessionId: string;
  transcript: Array<{ role: string; text: string }>;
  role: string;
  language: string;
  difficulty: string;
  interviewType: string;
  moduleCategory: string;
  scoringGuide?: string;
  expressionData?: any;
}

/**
 * Run AI analysis on a saved interview transcript via authenticated server route.
 * Updates the session with analysis results and scores.
 */
export async function analyzeInterview(params: AnalyzeSessionParams): Promise<AnalysisResult | null> {
  const {
    sessionId,
    transcript,
    role,
    language,
    difficulty,
    interviewType,
    moduleCategory,
    scoringGuide,
    expressionData,
  } = params;

  const {
    data: { session: authSession },
  } = await supabase.auth.getSession();

  if (!authSession?.access_token) {
    throw new Error('Sesi login tidak ditemukan. Silakan login kembali.');
  }

  // Mark session as analyzing
  try {
    await updateSession(sessionId, { status: 'analyzing' });
  } catch (e) {
    console.error('Failed to set analyzing status:', e);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 62000);

  try {
    const res = await fetch('/api/gemini/analyze', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authSession.access_token}`,
      },
      body: JSON.stringify({
        sessionId,
        transcript,
        role,
        language,
        difficulty,
        interviewType,
        moduleCategory,
        scoringGuide,
        expressionData,
      }),
      signal: controller.signal,
    });

    const payload = await res.json().catch(() => ({}));
    if (!res.ok || !payload?.analysis) {
      throw new Error(payload?.error || 'AI analysis request failed');
    }

    const analysisResult: AnalysisResult = payload.analysis;
    const overallScore = Math.round(
      (analysisResult.scores.communication +
        analysisResult.scores.technical +
        analysisResult.scores.problemSolving +
        analysisResult.scores.cultureFit +
        (analysisResult.scores.expression || 0)) / 5,
    );

    await updateSession(sessionId, {
      status: 'pending-verification',
      analysis: analysisResult,
      score: overallScore,
      starAnalysis: analysisResult.starAnalysis,
    });

    try {
      await saveAnalysisResult(sessionId, analysisResult);
    } catch (e) {
      console.error('Failed to save analysis_results row:', e);
    }

    const recommendations = (analysisResult.weaknesses || []).map((item, index) => ({
      recommendationText: `Focus on improving: ${item}`,
      recommendationType: 'improvement',
      priority: index + 1,
    }));

    if (recommendations.length > 0) {
      try {
        await saveRecommendations(sessionId, recommendations);
      } catch (e) {
        console.error('Failed to save recommendations:', e);
      }
    }

    return analysisResult;
  } catch (error: any) {
    const message =
      error?.name === 'AbortError'
        ? 'AI analysis timed out after 62 seconds.'
        : error?.message || 'AI analysis failed.';
    console.error('AI analysis failed:', message);

    try {
      await updateSession(sessionId, { status: 'pending_analysis' });
    } catch (e) {
      console.error('Failed to reset status:', e);
    }

    throw new Error(message);
  } finally {
    clearTimeout(timeoutId);
  }
}
