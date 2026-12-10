'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import { getSessionById, updateSession } from '@/lib/data-service';
import { SCORE_DIMENSIONS } from '@/lib/report-templates';
import { supabase } from '@/lib/supabase';
import { notifyReportValidated } from '@/app/actions/email';
import Link from 'next/link';
import { ArrowLeft, Download, FileText, CheckCircle, AlertTriangle, RefreshCw, Loader2, BarChart2, Activity, ShieldCheck } from 'lucide-react';
import * as motion from 'motion/react-client';

export default function ReportPage() {
  const { id } = useParams();
  const router = useRouter();
  const { user, userData, loading: authLoading } = useAuth();
  const [session, setSession] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  
  // Verification State
  const [expertFeedback, setExpertFeedback] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [expertScores, setExpertScores] = useState<Record<string, string>>({});
  const autoTriggeredRef = useRef(false);

  const runAnalysisForSession = useCallback(async (targetSession: any) => {
    const hasTranscript =
      Array.isArray(targetSession?.transcript) &&
      targetSession.transcript.some((t: any) => typeof t?.text === 'string' && t.text.trim().length > 0);
    const hasExpression = Boolean(
      targetSession?.expressionData && targetSession.expressionData.totalFramesAnalyzed > 0,
    );

    if (!hasTranscript && !hasExpression) {
      setAnalysisError('Sesi belum memiliki dialog atau data ekspresi kamera untuk dianalisis.');
      return;
    }

    setIsAnalyzing(true);
    setAnalysisError('');

    try {
      const { analyzeInterview } = await import('@/lib/analyze-interview');
      const result = await analyzeInterview({
        sessionId: targetSession.id,
        transcript: Array.isArray(targetSession.transcript) ? targetSession.transcript : [],
        role: targetSession.jobRole || targetSession.roleTarget || 'General',
        language: targetSession.language || 'English',
        difficulty: targetSession.difficulty || 'medium',
        interviewType: targetSession.moduleType || 'Professional',
        moduleCategory: targetSession.categoryId || 'General',
        expressionData: targetSession.expressionData,
      });

      if (result) {
        const updatedSession = await getSessionById(targetSession.id);
        if (updatedSession) {
          setSession({ ...updatedSession, id: targetSession.id });
        }
      } else {
        setAnalysisError('Analisis AI gagal dijalankan. Silakan coba lagi.');
      }
    } catch (error: any) {
      console.error('Analysis error:', error);
      setAnalysisError(error?.message || 'Terjadi kesalahan saat menganalisis sesi.');
    } finally {
      setIsAnalyzing(false);
    }
  }, []);

  useEffect(() => {
    if (authLoading || loading || !session || isAnalyzing || autoTriggeredRef.current) return;
    const needsAnalysis =
      !session.analysis ||
      !session.analysis.scores ||
      session.status === 'pending_analysis' ||
      session.status === 'analyzing';
    if (!needsAnalysis) return;

    const shouldAutoAnalyze =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autoAnalyze') === '1';

    if (shouldAutoAnalyze) {
      const hasTranscript =
        Array.isArray(session.transcript) &&
        session.transcript.some((t: any) => typeof t?.text === 'string' && t.text.trim().length > 0);
      const hasExpression = Boolean(
        session.expressionData && session.expressionData.totalFramesAnalyzed > 0,
      );
      if (hasTranscript || hasExpression) {
        autoTriggeredRef.current = true;
        void runAnalysisForSession(session);
      }
    }
  }, [authLoading, loading, session, isAnalyzing, runAnalysisForSession]);

  useEffect(() => {
    const fetchSession = async () => {
      if (authLoading) return;
      if (!user || !id) {
        setLoading(false);
        return;
      }
      try {
        const sessionData = await getSessionById(id as string);

        if (sessionData) {
          setSession({ ...sessionData, id: (sessionData as any).id || id });
          setExpertFeedback((sessionData as any).expertFeedback || '');
          const saved = (sessionData as any).expertScores || {};
          setExpertScores(Object.fromEntries(Object.entries(saved).map(([k, v]) => [k, String(v)])));
        } else {
          console.error("Session not found");
          router.push('/dashboard');
        }
      } catch (error) {
        console.error("Error fetching session:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchSession();
  }, [user, id, router, authLoading]);

  const handleVerify = async () => {
    const reviewerId = userData?.id || userData?.uid || user?.id;
    if (!session || !reviewerId) return;
    // Nilai dosen wajib lengkap (0–100) agar bisa dibandingkan dengan skor sistem.
    const parsed: Record<string, number> = {};
    for (const { key, label } of SCORE_DIMENSIONS) {
      const n = Number(expertScores[key]);
      if (expertScores[key] === undefined || expertScores[key] === '' || !Number.isFinite(n) || n < 0 || n > 100) {
        alert(`Nilai dosen untuk ${label} wajib diisi dengan angka 0–100.`);
        return;
      }
      parsed[key] = n;
    }
    setVerifying(true);
    try {
      await updateSession(session.id, {
        status: 'completed',
        isVerifiedByExpert: true,
        expertFeedback: expertFeedback,
        expertScores: parsed,
        expertId: reviewerId
      });
      setSession({ ...session, status: 'completed', isVerifiedByExpert: true, expertFeedback, expertScores: parsed });

      try {
        const { data: { session: authSession } } = await supabase.auth.getSession();
        if (authSession?.access_token) {
          await notifyReportValidated(authSession.access_token, session.id);
        }
      } catch (emailErr) {
        console.error('Failed to send validated report email:', emailErr);
      }

      alert("Laporan berhasil divalidasi dan disetujui!");
    } catch (e) {
      console.error(e);
      alert('Gagal memverifikasi laporan');
    } finally {
      setVerifying(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-10 h-10 border-2 border-[#E6E4DF] border-t-[#1D4ED8] rounded-full animate-spin"></div>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xs border border-[#E6E4DF] text-center max-w-md w-full">
          <h2 className="text-xl font-display font-bold text-[#111318] mb-2">Laporan Tidak Ditemukan</h2>
          <p className="text-[#5B616E] text-sm mb-6">Sesi wawancara yang Anda cari tidak ada atau Anda tidak memiliki akses ke laporan ini.</p>
          <Link href="/dashboard" className="bg-[#1D4ED8] text-white px-6 py-3 rounded-xl font-semibold hover:bg-[#1E40AF] transition-colors inline-block text-sm">
            Kembali ke Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const analysis = session.analysis;
  const canViewPendingVerification = ['lecturer', 'administrator', 'dean'].includes(userData?.role);
  const canVerifyExpert = ['lecturer', 'administrator'].includes(userData?.role);

  const handleRunAnalysis = async () => {
    if (!session) return;
    await runAnalysisForSession(session);
  };

  // Block student if pending verification
  if (session.status === 'pending-verification' && !canViewPendingVerification) {
    return (
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors mb-4">
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back to Dashboard
        </Link>
        <div className="bg-white p-8 rounded-2xl shadow-sm border border-slate-200 text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-amber-50 flex items-center justify-center">
             <AlertTriangle className="w-8 h-8 text-amber-500" />
          </div>
          <h2 className="text-xl font-bold text-slate-900 mb-2">Menunggu Validasi Pakar</h2>
          <p className="text-slate-600 mb-6">Laporan evaluasi AI sudah selesai, namun sedang <strong>menunggu proses validasi manual</strong> dari Dosen Pembimbing atau HRD sebelum dapat Anda lihat.</p>
          <p className="text-sm text-slate-400">Silakan cek kembali secara berkala.</p>
        </div>
      </div>
    );
  }

  // Session needs analysis
  if (!analysis || !analysis.scores || session.status === 'pending_analysis' || session.status === 'analyzing') {
    return (
      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <Link href="/dashboard" className="inline-flex items-center text-sm font-medium text-[#5B616E] hover:text-[#111318] transition-colors mb-4">
          <ArrowLeft className="w-4 h-4 mr-1" />
          Kembali ke Dashboard
        </Link>
        <div className="bg-white p-8 rounded-2xl shadow-xs border border-[#E6E4DF] text-center">
          {isAnalyzing ? (
            <>
              <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-[#EFF4FF] border border-[#DBEAFE] flex items-center justify-center">
                <Loader2 className="w-7 h-7 text-[#1D4ED8] animate-spin" />
              </div>
              <h2 className="text-xl font-display font-bold text-[#111318] mb-2">Menganalisis Wawancara...</h2>
              <p className="text-[#5B616E] text-sm mb-2">AI sedang mengevaluasi transkrip dan data ekspresi wajah untuk menyusun skor STAR.</p>
              <p className="text-xs text-[#848B98]">Proses ini umumnya selesai dalam beberapa detik.</p>
            </>
          ) : (
            <>
              <div className="w-14 h-14 mx-auto mb-4 rounded-xl bg-[#EFF4FF] border border-[#DBEAFE] flex items-center justify-center">
                <BarChart2 className="w-7 h-7 text-[#1D4ED8]" />
              </div>
              <h2 className="text-xl font-display font-bold text-[#111318] mb-2">Analisis Siap Dijalankan</h2>
              <p className="text-[#5B616E] text-sm mb-6">
                Transkrip sesi wawancara Anda telah tersimpan. Klik tombol di bawah ini untuk menghasilkan skor dan laporan evaluasi.
              </p>
              {analysisError && (
                <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                  {analysisError}
                </div>
              )}
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={handleRunAnalysis}
                  className="bg-[#1D4ED8] text-white px-6 py-3 rounded-xl font-semibold text-sm hover:bg-[#1E40AF] transition-colors inline-flex items-center gap-2"
                >
                  <BarChart2 className="w-4 h-4" />
                  Jalankan Analisis AI
                </button>
                <Link href="/dashboard" className="border border-[#E6E4DF] text-[#111318] px-6 py-3 rounded-xl font-medium text-sm hover:bg-[#F3F2EE] transition-colors">
                  Nanti Saja
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  const scoreVals = SCORE_DIMENSIONS
    .map(({ key }) => analysis.scores?.[key])
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const overallScore = session.score || (scoreVals.length ? Math.round(scoreVals.reduce((a, b) => a + b, 0) / scoreVals.length) : 0);

  return (
    <div className="container mx-auto px-4 py-8 max-w-5xl">
      <div className="mb-8">
        <Link href="/dashboard" className="inline-flex items-center text-sm font-medium text-slate-500 hover:text-slate-900 transition-colors mb-4 print:hidden">
          <ArrowLeft className="w-4 h-4 mr-1" />
          Back to Dashboard
        </Link>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-3xl font-display font-bold text-slate-900">Interview Report</h1>
              {session.isVerifiedByExpert ? (
                <span className="bg-emerald-100 text-emerald-800 text-xs font-bold px-3 py-1 rounded-full flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Validasi Pakar
                </span>
              ) : (
                <span className="bg-amber-100 text-amber-800 text-xs font-bold px-3 py-1 rounded-full">Belum Divalidasi</span>
              )}
            </div>
            <p className="text-slate-500 mt-1">
              {session.candidateName || session.jobRole} • {new Date(session.createdAt).toLocaleDateString()}
            </p>
          </div>
          <div className="flex gap-2 print:hidden">
            <button
              onClick={() => {
                const csvContent = "data:text/csv;charset=utf-8,"
                  + "Role,Date,Language,Overall Score,Communication,Technical,Problem Solving,Culture Fit,Expression\n"
                  + `"${session.jobRole}","${new Date(session.createdAt).toLocaleDateString()}","${session.language}",${overallScore},${analysis.scores.communication},${analysis.scores.technical},${analysis.scores.problemSolving},${analysis.scores.cultureFit},${analysis.scores.expression ?? ''}`;
                const encodedUri = encodeURI(csvContent);
                const link = document.createElement("a");
                link.setAttribute("href", encodedUri);
                link.setAttribute("download", `interview_report_${session.id}.csv`);
                document.body.appendChild(link);
                link.click();
                document.body.removeChild(link);
              }}
              className="bg-white border border-slate-200 text-slate-700 px-4 py-2 rounded-lg font-medium hover:bg-slate-50 transition-colors shadow-sm flex items-center gap-2"
            >
              <Download className="w-4 h-4" />
              CSV
            </button>
            {(canVerifyExpert || !session.isVerifiedByExpert) && (
              <button
                onClick={handleRunAnalysis}
                disabled={isAnalyzing}
                className="bg-white border border-slate-200 text-slate-700 px-4 py-2 rounded-lg font-medium hover:bg-slate-50 transition-colors shadow-sm flex items-center gap-2 disabled:opacity-50"
              >
                {isAnalyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                {isAnalyzing ? 'Analyzing...' : 'Re-analyze'}
              </button>
            )}
            <button
              onClick={() => window.print()}
              className="bg-indigo-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-indigo-700 transition-colors shadow-sm flex items-center gap-2"
            >
              <FileText className="w-4 h-4" />
              PDF
            </button>
          </div>
        </div>
      </div>
      
      {/* LECTURER VERIFICATION PANEL */}
      {canVerifyExpert && !session.isVerifiedByExpert && (
         <div className="bg-amber-50 border border-amber-200 rounded-2xl p-6 mb-8 shadow-sm">
           <h3 className="text-amber-900 font-bold flex items-center gap-2 mb-3">
             <ShieldCheck className="w-5 h-5" />
             Form Validasi Pakar (Menunggu Persetujuan Anda)
           </h3>
           <p className="text-sm text-amber-800 mb-4">
             AI telah melakukan evaluasi pada sesi ini. Silakan review hasil evaluasi Metode STAR dan Skor di bawah ini. Anda dapat memberikan catatan tambahan sebelum menerbitkan laporan ini ke mahasiswa.
           </p>
           <div className="space-y-4">
             <div>
               <p className="block text-sm font-semibold text-amber-900 mb-2">Nilai Dosen per Dimensi (0–100)</p>
               <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                 {SCORE_DIMENSIONS.map(({ key, label }) => (
                   <label key={key} className="text-xs font-medium text-amber-900">
                     {label}
                     <input
                       type="number"
                       min={0}
                       max={100}
                       required
                       value={expertScores[key] ?? ''}
                       onChange={e => setExpertScores({ ...expertScores, [key]: e.target.value })}
                       className="mt-1 w-full bg-white border border-amber-300 rounded-lg p-2 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                     />
                   </label>
                 ))}
               </div>
             </div>
             <div>
               <label className="block text-sm font-semibold text-amber-900 mb-1">Catatan Tambahan Pakar / Dosen (Opsional)</label>
               <textarea 
                 value={expertFeedback}
                 onChange={e => setExpertFeedback(e.target.value)}
                 className="w-full bg-white border border-amber-300 rounded-xl p-3 text-sm min-h-[100px] focus:outline-none focus:ring-2 focus:ring-amber-500"
                 placeholder="Tuliskan masukan spesifik Anda untuk mahasiswa..."
               ></textarea>
             </div>
             <button 
               onClick={handleVerify}
               disabled={verifying}
               className="bg-amber-600 hover:bg-amber-700 text-white px-6 py-2.5 rounded-xl font-semibold flex items-center gap-2 transition-colors"
             >
               {verifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
               Setujui & Terbitkan Laporan
             </button>
           </div>
         </div>
      )}

      {session.isVerifiedByExpert && session.expertFeedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-6 mb-8 shadow-sm print:break-inside-avoid">
           <h3 className="text-emerald-900 font-bold flex items-center gap-2 mb-2">
             <ShieldCheck className="w-5 h-5" />
             Catatan Validasi Dosen/Pakar
           </h3>
           <p className="text-emerald-800 text-sm whitespace-pre-wrap">{session.expertFeedback}</p>
        </div>
      )}

      {session.expertScores && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 mb-8 shadow-sm print:break-inside-avoid">
          <h3 className="text-slate-900 font-bold mb-3">Perbandingan Skor Sistem dan Dosen</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-500 border-b border-slate-200">
                <th className="py-2">Dimensi</th><th>Sistem</th><th>Dosen</th><th>Selisih</th>
              </tr>
            </thead>
            <tbody>
              {SCORE_DIMENSIONS.map(({ key, label }) => {
                const sys = Number(analysis.scores?.[key] ?? 0);
                const dos = Number(session.expertScores[key] ?? 0);
                return (
                  <tr key={key} className="border-b border-slate-100">
                    <td className="py-2 text-slate-700">{label}</td>
                    <td>{sys}</td><td>{dos}</td><td>{Math.abs(sys - dos)}</td>
                  </tr>
                );
              })}
              {(() => {
                const sysAvg = SCORE_DIMENSIONS.reduce((s, { key }) => s + Number(analysis.scores?.[key] ?? 0), 0) / SCORE_DIMENSIONS.length;
                const dosAvg = SCORE_DIMENSIONS.reduce((s, { key }) => s + Number(session.expertScores?.[key] ?? 0), 0) / SCORE_DIMENSIONS.length;
                const mae = SCORE_DIMENSIONS.reduce((s, { key }) => s + Math.abs(Number(analysis.scores?.[key] ?? 0) - Number(session.expertScores?.[key] ?? 0)), 0) / SCORE_DIMENSIONS.length;
                const category = mae <= 10 ? 'Sangat Sesuai' : mae <= 20 ? 'Sesuai' : 'Kurang Sesuai';
                return (
                  <tr className="font-semibold text-slate-900 bg-slate-50">
                    <td className="py-2">Skor Akhir ({category})</td>
                    <td>{sysAvg.toFixed(2)}</td>
                    <td>{dosAvg.toFixed(2)}</td>
                    <td>{mae.toFixed(2)}</td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Overview & Scores */}
        <div className="lg:col-span-1 space-y-6">
          {/* Overall Score Card */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm text-center">
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4">Overall Score</h3>
            <div className="relative inline-flex items-center justify-center mb-2">
              <svg className="w-32 h-32 transform -rotate-90">
                <circle cx="64" cy="64" r="56" stroke="currentColor" strokeWidth="12" fill="transparent" className="text-slate-100" />
                <circle
                  cx="64" cy="64" r="56"
                  stroke="currentColor"
                  strokeWidth="12"
                  fill="transparent"
                  strokeDasharray={2 * Math.PI * 56}
                  strokeDashoffset={2 * Math.PI * 56 * (1 - overallScore / 100)}
                  className={`transition-all duration-1000 ease-out ${overallScore >= 80 ? 'text-emerald-500' :
                      overallScore >= 60 ? 'text-amber-500' : 'text-red-500'
                    }`}
                />
              </svg>
              <span className="absolute text-4xl font-black text-slate-900">{overallScore}</span>
            </div>
            <p className="text-slate-600 font-medium mt-2">
              {overallScore >= 80 ? 'Excellent Performance' :
                overallScore >= 60 ? 'Good, needs improvement' : 'Needs significant practice'}
            </p>
          </div>

          {/* Detailed Scores */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4 flex items-center gap-2">
              <BarChart2 className="w-4 h-4" />
              Score Breakdown
            </h3>
            <div className="space-y-4">
              {Object.entries(analysis.scores).map(([key, value]: [string, any]) => (
                <div key={key}>
                  <div className="flex justify-between text-sm font-medium mb-1">
                    <span className="text-slate-700 capitalize">{key.replace(/([A-Z])/g, ' $1').trim()}</span>
                    <span className="text-slate-900">{value}/100</span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2">
                    <div
                      className={`h-2 rounded-full ${value >= 80 ? 'bg-emerald-500' :
                          value >= 60 ? 'bg-amber-500' : 'bg-red-500'
                        }`}
                      style={{ width: `${value}%` }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Session Details */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wider mb-4">Session Details</h3>
            <ul className="space-y-3 text-sm">
              <li className="flex justify-between">
                <span className="text-slate-500">Language</span>
                <span className="font-medium text-slate-900">{session.language}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-slate-500">Difficulty</span>
                <span className="font-medium text-slate-900 capitalize">{session.difficulty}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-slate-500">Interviewer Style</span>
                <span className="font-medium text-slate-900 capitalize">{session.personality}</span>
              </li>
              <li className="flex justify-between">
                <span className="text-slate-500">Duration</span>
                <span className="font-medium text-slate-900">
                  {session.endTime ? Math.round((new Date(session.endTime).getTime() - new Date(session.createdAt).getTime()) / 60000) : '?'} mins
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Right Column: Feedback & Transcript */}
        <div className="lg:col-span-2 space-y-6">
          {/* Overall Feedback */}
          <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <h3 className="text-lg font-bold text-slate-900 mb-3 flex items-center gap-2">
              <FileText className="w-5 h-5 text-indigo-600" />
              Executive Summary
            </h3>
            <p className="text-slate-700 leading-relaxed">
              {analysis.overallFeedback}
            </p>
          </div>

          {/* STAR Analysis */}
          {session.starAnalysis && (
            <div className="bg-indigo-50 p-6 rounded-2xl border border-indigo-100 shadow-sm">
              <h3 className="text-indigo-900 font-bold mb-4 flex items-center gap-2">
                <Activity className="w-5 h-5" />
                Evaluasi Metode STAR (Situation, Task, Action, Result)
              </h3>
              <div className="space-y-4">
                <div className="bg-white/80 p-4 rounded-xl">
                  <p className="text-xs text-indigo-600 font-bold uppercase tracking-wider mb-1">Situation (Situasi)</p>
                  <p className="text-sm font-medium text-slate-800">{session.starAnalysis.situation}</p>
                </div>
                <div className="bg-white/80 p-4 rounded-xl">
                  <p className="text-xs text-indigo-600 font-bold uppercase tracking-wider mb-1">Task (Tugas/Tantangan)</p>
                  <p className="text-sm font-medium text-slate-800">{session.starAnalysis.task}</p>
                </div>
                <div className="bg-white/80 p-4 rounded-xl">
                  <p className="text-xs text-indigo-600 font-bold uppercase tracking-wider mb-1">Action (Tindakan)</p>
                  <p className="text-sm font-medium text-slate-800">{session.starAnalysis.action}</p>
                </div>
                <div className="bg-white/80 p-4 rounded-xl">
                  <p className="text-xs text-indigo-600 font-bold uppercase tracking-wider mb-1">Result (Hasil Akhir)</p>
                  <p className="text-sm font-medium text-slate-800">{session.starAnalysis.result}</p>
                </div>
              </div>
            </div>
          )}

          {/* Strengths & Weaknesses */}
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-emerald-50 p-6 rounded-2xl border border-emerald-100">
              <h3 className="text-emerald-800 font-bold mb-4 flex items-center gap-2">
                <CheckCircle className="w-5 h-5" />
                Key Strengths
              </h3>
              <ul className="space-y-2">
                {analysis.strengths.map((strength: string, i: number) => (
                  <li key={i} className="flex items-start gap-2 text-emerald-700 text-sm">
                    <span className="mt-1 block w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                    {strength}
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-amber-50 p-6 rounded-2xl border border-amber-100">
              <h3 className="text-amber-800 font-bold mb-4 flex items-center gap-2">
                <AlertTriangle className="w-5 h-5" />
                Areas for Improvement
              </h3>
              <ul className="space-y-2">
                {analysis.weaknesses.map((weakness: string, i: number) => (
                  <li key={i} className="flex items-start gap-2 text-amber-700 text-sm">
                    <span className="mt-1 block w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0"></span>
                    {weakness}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Facial Expression Analysis */}
          {analysis.expressionAnalysis && (
            <div className="bg-blue-50 p-6 rounded-2xl border border-blue-100 shadow-sm">
              <h3 className="text-blue-900 font-bold mb-4 flex items-center gap-2">
                <Activity className="w-5 h-5" />
                Facial Expression & Body Language
              </h3>
              <div className="grid md:grid-cols-2 gap-4 mb-4">
                <div className="bg-white/60 p-4 rounded-xl">
                  <p className="text-xs text-blue-600 font-bold uppercase tracking-wider mb-1">Confidence Level</p>
                  <p className="text-lg font-semibold text-slate-900 capitalize">{analysis.expressionAnalysis.confidenceLevel}</p>
                </div>
                <div className="bg-white/60 p-4 rounded-xl">
                  <p className="text-xs text-blue-600 font-bold uppercase tracking-wider mb-1">Dominant Expression</p>
                  <p className="text-lg font-semibold text-slate-900 capitalize">{analysis.expressionAnalysis.dominantExpression}</p>
                </div>
              </div>
              <div className="bg-white/80 p-4 rounded-xl text-sm text-slate-700 leading-relaxed">
                <strong className="text-blue-900 block mb-1">AI Feedback:</strong>
                {analysis.expressionAnalysis.expressionFeedback}
              </div>
            </div>
          )}

          {/* Transcript */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-6 border-b border-slate-200 bg-slate-50">
              <h3 className="text-lg font-bold text-slate-900">Interview Transcript</h3>
              <p className="text-sm text-slate-500">Full record of your conversation</p>
            </div>
            <div className="p-6 space-y-6 max-h-[600px] overflow-y-auto">
              {session.transcript && session.transcript.length > 0 ? (
                session.transcript.map((turn: any, i: number) => (
                  <div key={i} className={`flex ${turn.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`max-w-[80%] rounded-2xl p-4 ${turn.role === 'user'
                        ? 'bg-indigo-600 text-white rounded-tr-sm'
                        : 'bg-slate-100 text-slate-800 rounded-tl-sm'
                      }`}>
                      <p className="text-xs font-medium opacity-70 mb-1">
                        {turn.role === 'user' ? 'You' : 'Interviewer'}
                      </p>
                      <p className="whitespace-pre-wrap">{turn.text}</p>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-center text-slate-500 italic py-8">No transcript available for this session.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
