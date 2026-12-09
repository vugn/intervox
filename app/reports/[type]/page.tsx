'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { REPORT_ITEMS, SCORE_DIMENSIONS } from '@/lib/report-templates';
import { ArrowLeft, Download, FileSpreadsheet } from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { useWireframe } from '@/app/client-layout';
import { getAnalysisBySession, getConversationBySession, getRecommendationsBySession, getSessionById, listAllSessions, listQuestionsByCategory, listSessionsByUser, getSystemSettings } from '@/lib/data-service';
import { jsPDF } from 'jspdf';
import ReportTemplate from '@/components/report-template';

// ── Demo fallback rows for wireframe mode ─────────────────────────────────────
const DEMO_ROWS: Record<string, Array<Record<string, string | number>>> = {

  // ── Student Reports ─────────────────────────────────────────────────────────
  'strength-weakness': [
    { Tipe: 'Kekuatan', Detail: 'Komunikasi yang jelas dan terstruktur saat menjelaskan pengalaman kerja' },
    { Tipe: 'Kekuatan', Detail: 'Kemampuan problem-solving yang baik dengan pendekatan STAR method' },
    { Tipe: 'Kekuatan', Detail: 'Antusias dan motivasi tinggi dalam menjawab pertanyaan behavioral' },
    { Tipe: 'Area Perbaikan', Detail: 'Perlu memperdalam pengetahuan teknis terkait arsitektur sistem terdistribusi' },
    { Tipe: 'Area Perbaikan', Detail: 'Jawaban terkadang terlalu panjang, perlu lebih ringkas dan fokus pada inti' },
    { Tipe: 'Area Perbaikan', Detail: 'Kurang memberikan data kuantitatif dalam contoh pencapaian kerja' },
  ],

  'transcript': [
    { No: 1, Pembicara: 'Interviewer', Ucapan: 'Selamat datang! Ceritakan tentang diri Anda dan pengalaman Anda di bidang ini.', Waktu: '07/08/2026, 10.00.00' },
    { No: 2, Pembicara: 'Kandidat', Ucapan: 'Terima kasih. Saya adalah mahasiswa semester akhir Teknik Informatika dengan pengalaman magang 6 bulan di startup teknologi sebagai software developer.', Waktu: '07/08/2026, 10.00.45' },
    { No: 3, Pembicara: 'Interviewer', Ucapan: 'Ceritakan tantangan terbesar yang pernah Anda hadapi dalam sebuah proyek dan bagaimana Anda mengatasinya.', Waktu: '07/08/2026, 10.01.10' },
    { No: 4, Pembicara: 'Kandidat', Ucapan: 'Di magang, saya menghadapi deadline ketat untuk fitur pembayaran. Saya berkoordinasi dengan tim, membagi tugas, dan menyelesaikannya dengan sprint tambahan.', Waktu: '07/08/2026, 10.02.00' },
    { No: 5, Pembicara: 'Interviewer', Ucapan: 'Teknologi apa yang paling Anda kuasai dan mengapa Anda memilihnya?', Waktu: '07/08/2026, 10.02.30' },
    { No: 6, Pembicara: 'Kandidat', Ucapan: 'Saya menguasai JavaScript dan React untuk frontend, serta Node.js untuk backend karena produktivitas tinggi dan komunitas yang besar.', Waktu: '07/08/2026, 10.03.15' },
    { No: 7, Pembicara: 'Interviewer', Ucapan: 'Bagaimana cara Anda bekerja dalam tim yang anggotanya memiliki pendapat berbeda?', Waktu: '07/08/2026, 10.04.00' },
    { No: 8, Pembicara: 'Kandidat', Ucapan: 'Saya selalu mendengarkan perspektif semua anggota lalu mencari titik temu. Saya percaya diskusi terbuka menghasilkan solusi yang lebih baik.', Waktu: '07/08/2026, 10.04.45' },
  ],

  'answer-comparison': [
    { No: 1, Pertanyaan: 'Ceritakan tentang diri Anda dan pengalaman Anda.', 'Jawaban Kandidat': 'Saya mahasiswa TI semester akhir, pernah magang 6 bulan di startup teknologi sebagai developer.', 'Patokan Jawaban Ideal': 'Jawaban spesifik, terstruktur (STAR), relevan posisi, dan menyertakan pencapaian kuantitatif yang nyata.' },
    { No: 2, Pertanyaan: 'Apa kelebihan utama Anda?', 'Jawaban Kandidat': 'Saya cepat belajar dan suka bekerja tim. Pernah menyelesaikan proyek dalam waktu singkat bersama rekan.', 'Patokan Jawaban Ideal': 'Sebutkan 2-3 kelebihan spesifik yang relevan dengan posisi, dukung dengan bukti nyata dan dampaknya.' },
    { No: 3, Pertanyaan: 'Di mana Anda melihat diri Anda dalam 5 tahun ke depan?', 'Jawaban Kandidat': 'Saya ingin menjadi senior developer dan berkontribusi pada proyek berskala besar.', 'Patokan Jawaban Ideal': 'Tunjukkan ambisi realistis yang selaras dengan pertumbuhan perusahaan dan jalur karier yang jelas.' },
    { No: 4, Pertanyaan: 'Bagaimana Anda menangani tekanan dan deadline ketat?', 'Jawaban Kandidat': 'Saya membuat prioritas tugas dan berkomunikasi dengan tim jika ada hambatan.', 'Patokan Jawaban Ideal': 'Berikan contoh konkret situasi tekanan tinggi, tindakan yang diambil, dan hasil yang dicapai secara spesifik.' },
  ],

  'development-recommendation': [
    { Prioritas: 1, Tipe: 'Teknik Komunikasi', Rekomendasi: 'Latih metode STAR (Situation, Task, Action, Result) untuk menjawab pertanyaan behavioral secara terstruktur.' },
    { Prioritas: 2, Tipe: 'Pendalaman Teknis', Rekomendasi: 'Pelajari konsep sistem terdistribusi dan arsitektur microservices untuk memperkuat kompetensi teknis.' },
    { Prioritas: 3, Tipe: 'Kuantifikasi Pencapaian', Rekomendasi: 'Siapkan minimal 5 contoh pencapaian dengan data numerik (persentase, jumlah, waktu) untuk memperkuat kredibilitas.' },
    { Prioritas: 4, Tipe: 'Manajemen Waktu Jawab', Rekomendasi: 'Batasi jawaban maksimal 2-3 menit. Gunakan teknik PREP (Point, Reason, Example, Point) agar lebih ringkas.' },
    { Prioritas: 5, Tipe: 'Pengetahuan Industri', Rekomendasi: 'Ikuti perkembangan tren teknologi terkini (AI, cloud, DevOps) yang relevan dengan bidang karier yang dituju.' },
  ],

  'certificate': [
    { 'Nomor Sertifikat': 'INTVX-A1B2C3D4', 'Nama Kandidat': 'Gus Tiran', Posisi: 'Software Engineer', Perusahaan: 'PT. Teknologi Maju Indonesia', 'Nilai Akhir': 87, Predikat: 'Sangat Baik', 'Tanggal Terbit': '7/8/2026, 10.30.00' },
  ],

  'progress-chart': [
    { Sesi: 1, Tanggal: '1/7/2026, 09.00.00', Posisi: 'Software Engineer', Skor: 58 },
    { Sesi: 2, Tanggal: '8/7/2026, 14.00.00', Posisi: 'Software Engineer', Skor: 65 },
    { Sesi: 3, Tanggal: '15/7/2026, 10.30.00', Posisi: 'Backend Developer', Skor: 72 },
    { Sesi: 4, Tanggal: '22/7/2026, 09.15.00', Posisi: 'Backend Developer', Skor: 75 },
    { Sesi: 5, Tanggal: '29/7/2026, 11.00.00', Posisi: 'Software Engineer', Skor: 81 },
    { Sesi: 6, Tanggal: '5/8/2026, 09.30.00', Posisi: 'Software Engineer', Skor: 87 },
  ],

  'score-evaluation': [
    { Sesi: 'SES-001', Kandidat: 'Gus Tiran', Posisi: 'Software Engineer', Modul: 'Technical Interview', Status: 'completed', Skor: 87, 'Skor Ekspresi': 82, Tanggal: '5/8/2026, 09.30.00' },
    { Sesi: 'SES-002', Kandidat: 'Gus Tiran', Posisi: 'Backend Developer', Modul: 'Behavioral Interview', Status: 'completed', Skor: 75, 'Skor Ekspresi': 70, Tanggal: '29/7/2026, 11.00.00' },
    { Sesi: 'SES-003', Kandidat: 'Rina Septiani', Posisi: 'Software Engineer', Modul: 'Technical Interview', Status: 'completed', Skor: 65, 'Skor Ekspresi': 60, Tanggal: '22/7/2026, 09.15.00' },
    { Sesi: 'SES-004', Kandidat: 'Dimas Pratama', Posisi: 'Data Analyst', Modul: 'Case Study Interview', Status: 'completed', Skor: 79, 'Skor Ekspresi': 74, Tanggal: '20/7/2026, 14.00.00' },
  ],

  // ── Lecturer Reports ────────────────────────────────────────────────────────
  'question-bank-usage': [
    { 'Kategori / Bidang': 'Software Engineer', 'Total Penggunaan': 24, 'Rata-rata Skor': 78, 'Status Pemakaian': 'Tinggi' },
    { 'Kategori / Bidang': 'Backend Developer', 'Total Penggunaan': 18, 'Rata-rata Skor': 72, 'Status Pemakaian': 'Tinggi' },
    { 'Kategori / Bidang': 'Data Analyst', 'Total Penggunaan': 11, 'Rata-rata Skor': 70, 'Status Pemakaian': 'Sedang' },
    { 'Kategori / Bidang': 'UI/UX Designer', 'Total Penggunaan': 7, 'Rata-rata Skor': 68, 'Status Pemakaian': 'Sedang' },
    { 'Kategori / Bidang': 'Product Manager', 'Total Penggunaan': 4, 'Rata-rata Skor': 65, 'Status Pemakaian': 'Normal' },
  ],

  'student-competency-summary': [
    { 'Nama Mahasiswa': 'Gus Tiran', 'Total Sesi Latihan': 6, 'Rata-rata Nilai Akhir': 79, 'Capaian Kompetensi': 'Baik' },
    { 'Nama Mahasiswa': 'Rina Septiani', 'Total Sesi Latihan': 4, 'Rata-rata Nilai Akhir': 72, 'Capaian Kompetensi': 'Perlu Peningkatan' },
    { 'Nama Mahasiswa': 'Dimas Pratama', 'Total Sesi Latihan': 5, 'Rata-rata Nilai Akhir': 85, 'Capaian Kompetensi': 'Sangat Baik' },
    { 'Nama Mahasiswa': 'Sari Wulandari', 'Total Sesi Latihan': 3, 'Rata-rata Nilai Akhir': 68, 'Capaian Kompetensi': 'Perlu Peningkatan' },
    { 'Nama Mahasiswa': 'Andika Putra', 'Total Sesi Latihan': 7, 'Rata-rata Nilai Akhir': 88, 'Capaian Kompetensi': 'Sangat Baik' },
  ],

  'class-error-analysis': [
    { 'Indikator / Area Kelemahan': 'Jawaban tidak disertai data kuantitatif', 'Jumlah Sesi Terdeteksi': 14, 'Persentase Kelemahan (%)': 61, 'Rekomendasi AI': 'Latih penyertaan angka/persentase dalam setiap pencapaian yang disampaikan.' },
    { 'Indikator / Area Kelemahan': 'Jawaban terlalu panjang dan tidak fokus', 'Jumlah Sesi Terdeteksi': 11, 'Persentase Kelemahan (%)': 47, 'Rekomendasi AI': 'Gunakan teknik PREP untuk mempersingkat dan mempertajam inti jawaban.' },
    { 'Indikator / Area Kelemahan': 'Kurang referensi pengalaman nyata', 'Jumlah Sesi Terdeteksi': 9, 'Persentase Kelemahan (%)': 39, 'Rekomendasi AI': 'Siapkan bank cerita pengalaman berdasarkan kompetensi yang sering ditanyakan.' },
    { 'Indikator / Area Kelemahan': 'Pengetahuan teknis arsitektur sistem kurang', 'Jumlah Sesi Terdeteksi': 7, 'Persentase Kelemahan (%)': 30, 'Rekomendasi AI': 'Pelajari konsep microservices, REST API, dan database indexing secara mendalam.' },
  ],

  'question-difficulty-evaluation': [
    { 'Tingkat Kesulitan': 'Mudah (Easy)', 'Total Sesi Dijawab': 8, 'Rata-rata Skor Mahasiswa': 85, 'Status Evaluasi': 'Soal Efektif' },
    { 'Tingkat Kesulitan': 'Sedang (Medium)', 'Total Sesi Dijawab': 12, 'Rata-rata Skor Mahasiswa': 74, 'Status Evaluasi': 'Soal Efektif' },
    { 'Tingkat Kesulitan': 'Sulit (Hard)', 'Total Sesi Dijawab': 5, 'Rata-rata Skor Mahasiswa': 61, 'Status Evaluasi': 'Perlu Pembahasan Kelas' },
  ],

  'student-practice-attendance': [
    { 'Mahasiswa': 'Gus Tiran', 'Total Sesi Selesai': 6, 'Sesi Terakhir': '5/8/2026, 09.30.00', 'Status Keaktifan': 'Aktif Berlatih' },
    { 'Mahasiswa': 'Dimas Pratama', 'Total Sesi Selesai': 7, 'Sesi Terakhir': '6/8/2026, 13.00.00', 'Status Keaktifan': 'Aktif Berlatih' },
    { 'Mahasiswa': 'Andika Putra', 'Total Sesi Selesai': 5, 'Sesi Terakhir': '4/8/2026, 10.15.00', 'Status Keaktifan': 'Aktif Berlatih' },
    { 'Mahasiswa': 'Rina Septiani', 'Total Sesi Selesai': 2, 'Sesi Terakhir': '28/7/2026, 14.00.00', 'Status Keaktifan': 'Perlu Dorongan Latihan' },
    { 'Mahasiswa': 'Sari Wulandari', 'Total Sesi Selesai': 1, 'Sesi Terakhir': '20/7/2026, 09.00.00', 'Status Keaktifan': 'Perlu Dorongan Latihan' },
  ],

  'lecturer-mentoring-summary': [
    { 'Nama Mahasiswa': 'Gus Tiran', 'Program Studi': 'Teknik Informatika', 'Jumlah Sesi Bimbingan AI': 6, 'Nilai Evaluasi Akhir': 79, 'Status Rekomendasi': 'Siap Kerja / Kompeten' },
    { 'Nama Mahasiswa': 'Dimas Pratama', 'Program Studi': 'Teknik Informatika', 'Jumlah Sesi Bimbingan AI': 7, 'Nilai Evaluasi Akhir': 88, 'Status Rekomendasi': 'Siap Kerja / Kompeten' },
    { 'Nama Mahasiswa': 'Andika Putra', 'Program Studi': 'Sistem Informasi', 'Jumlah Sesi Bimbingan AI': 5, 'Nilai Evaluasi Akhir': 85, 'Status Rekomendasi': 'Siap Kerja / Kompeten' },
    { 'Nama Mahasiswa': 'Rina Septiani', 'Program Studi': 'Teknik Informatika', 'Jumlah Sesi Bimbingan AI': 2, 'Nilai Evaluasi Akhir': 65, 'Status Rekomendasi': 'Perlu Bimbingan Tambahan' },
    { 'Nama Mahasiswa': 'Sari Wulandari', 'Program Studi': 'Sistem Informasi', 'Jumlah Sesi Bimbingan AI': 1, 'Nilai Evaluasi Akhir': 58, 'Status Rekomendasi': 'Perlu Bimbingan Tambahan' },
  ],

  // ── Admin / Dean Reports ─────────────────────────────────────────────────────
  'active-participants': [
    { UserId: 'user-001 (Gus Tiran)', TotalSesi: 6, Status: 'Aktif' },
    { UserId: 'user-002 (Dimas Pratama)', TotalSesi: 7, Status: 'Aktif' },
    { UserId: 'user-003 (Andika Putra)', TotalSesi: 5, Status: 'Aktif' },
    { UserId: 'user-004 (Rina Septiani)', TotalSesi: 2, Status: 'Kurang Aktif' },
    { UserId: 'user-005 (Sari Wulandari)', TotalSesi: 1, Status: 'Kurang Aktif' },
    { UserId: 'user-006 (Budi Santoso)', TotalSesi: 4, Status: 'Aktif' },
  ],

  'module-statistics': [
    { Modul: 'Technical Interview', Penggunaan: 24 },
    { Modul: 'Behavioral Interview', Penggunaan: 18 },
    { Modul: 'Case Study Interview', Penggunaan: 11 },
    { Modul: 'HR Interview', Penggunaan: 8 },
    { Modul: 'Leadership Interview', Penggunaan: 5 },
  ],

  'difficulty-analysis': [
    { Level: 'easy', TotalSesi: 8, 'Sesi Skor < 70': 1, 'Persentase Kesulitan (%)': 13 },
    { Level: 'medium', TotalSesi: 14, 'Sesi Skor < 70': 4, 'Persentase Kesulitan (%)': 29 },
    { Level: 'hard', TotalSesi: 5, 'Sesi Skor < 70': 3, 'Persentase Kesulitan (%)': 60 },
  ],

  'system-vs-lecturer': [
    { Dimensi: 'Komunikasi', 'Jumlah Sesi': 5, 'Rata-rata Sistem': '81.40', 'Rata-rata Dosen': '80.60', 'Rata-rata Selisih (MAE)': '3.60', Kategori: 'Sangat Sesuai' },
    { Dimensi: 'Kemampuan Teknis', 'Jumlah Sesi': 5, 'Rata-rata Sistem': '78.80', 'Rata-rata Dosen': '79.40', 'Rata-rata Selisih (MAE)': '2.60', Kategori: 'Sangat Sesuai' },
    { Dimensi: 'Pemecahan Masalah', 'Jumlah Sesi': 5, 'Rata-rata Sistem': '79.20', 'Rata-rata Dosen': '79.00', 'Rata-rata Selisih (MAE)': '4.20', Kategori: 'Sangat Sesuai' },
    { Dimensi: 'Culture Fit', 'Jumlah Sesi': 5, 'Rata-rata Sistem': '78.80', 'Rata-rata Dosen': '77.40', 'Rata-rata Selisih (MAE)': '5.00', Kategori: 'Sangat Sesuai' },
    { Dimensi: 'Ekspresi', 'Jumlah Sesi': 5, 'Rata-rata Sistem': '73.60', 'Rata-rata Dosen': '76.00', 'Rata-rata Selisih (MAE)': '10.40', Kategori: 'Sesuai' },
    { Dimensi: 'Skor Akhir', 'Jumlah Sesi': 5, 'Rata-rata Sistem': '78.36', 'Rata-rata Dosen': '78.48', 'Rata-rata Selisih (MAE)': '3.88', Kategori: 'Sangat Sesuai' },
  ],
};

const formatDate = (value: unknown) => {
    if (!value) return '-';
    const date = new Date(String(value));
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString('id-ID');
};

const getSessionScore = (session: any) => {
    const directScore = Number(session?.score ?? session?.totalScore ?? 0);
    if (directScore > 0) return directScore;

    const scores = session?.analysis?.scores;
    if (!scores) return 0;

    const values = [
        Number(scores.communication ?? 0),
        Number(scores.technical ?? 0),
        Number(scores.problemSolving ?? 0),
        Number(scores.cultureFit ?? 0),
        Number(scores.expression ?? 0),
    ].filter((value) => value > 0);

    if (!values.length) return 0;
    return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length);
};

export default function ReportDetailPage() {
    const params = useParams();
    const type = params.type as string;
    const { user, userData } = useAuth();
    const isWireframe = useWireframe();
    const [rows, setRows] = useState<Array<Record<string, string | number>>>([]);
    const [sessionOptions, setSessionOptions] = useState<any[]>([]);
    const [selectedSessionId, setSelectedSessionId] = useState('');
    const [fromDate, setFromDate] = useState('');
    const [toDate, setToDate] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [headOfProgram, setHeadOfProgram] = useState(null);

    const report = REPORT_ITEMS.find((item) => item.type === type);
    const isAdmin = userData?.role === 'lecturer' || userData?.role === 'administrator' || userData?.role === 'dean';

    const isSessionBasedReport = ['transcript', 'strength-weakness', 'answer-comparison', 'development-recommendation', 'certificate'].includes(type);

    useEffect(() => {
        const loadRows = async () => {
            setLoading(true);
            setError('');
            try {
                const isAggregatedReport = [
                    'active-participants', 'module-statistics', 'difficulty-analysis', 'system-stats', 'user-feedback',
                    'question-bank-usage', 'student-competency-summary', 'class-error-analysis',
                    'question-difficulty-evaluation', 'student-practice-attendance', 'lecturer-mentoring-summary',
                    'score-evaluation', 'system-vs-lecturer'
                ].includes(type);
                const sessionsRaw: any[] = (isAggregatedReport || isAdmin)
                    ? await listAllSessions()
                    : (user ? await listSessionsByUser(user.id) : []);

                setSessionOptions(sessionsRaw);

                const inDateRange = sessionsRaw.filter((session: any) => {
                    const sessionDate = new Date(String(session.createdAt || session.completedAt || session.startedAt || 0));
                    if (Number.isNaN(sessionDate.getTime())) return true;
                    const start = fromDate ? new Date(`${fromDate}T00:00:00`) : null;
                    const end = toDate ? new Date(`${toDate}T23:59:59`) : null;
                    if (start && sessionDate < start) return false;
                    if (end && sessionDate > end) return false;
                    return true;
                });

                const sessions = inDateRange;

                if (!selectedSessionId && sessionsRaw.length > 0 && isSessionBasedReport) {
                    setSelectedSessionId(String(sessionsRaw[0].id));
                }

                const latestSessionId = sessions[0]?.id as string | undefined;
                const activeSessionId = selectedSessionId || latestSessionId;

                let dynamicRows: Array<Record<string, string | number>> = [];

                switch (type) {
                    case 'transcript': {
                        if (activeSessionId) {
                            const session = await getSessionById(activeSessionId);
                            const transcript = Array.isArray((session as any)?.transcript) ? (session as any).transcript : [];

                            if (transcript.length > 0) {
                                dynamicRows = transcript.map((entry: any, index: number) => ({
                                    No: index + 1,
                                    Pembicara: entry.role === 'ai' ? 'Interviewer' : 'Kandidat',
                                    Ucapan: String(entry.text || '-'),
                                    Waktu: formatDate(entry.timestamp),
                                }));
                            } else {
                                const logs = await getConversationBySession(activeSessionId);
                                dynamicRows = logs.flatMap((log: any, index: number) => {
                                    const rows: Array<Record<string, string | number>> = [];
                                    if (log.questionText) {
                                        rows.push({
                                            No: rows.length + index + 1,
                                            Pembicara: 'Interviewer',
                                            Ucapan: String(log.questionText),
                                            Waktu: formatDate(log.timestamp),
                                        });
                                    }
                                    if (log.userAnswer) {
                                        rows.push({
                                            No: rows.length + index + 1,
                                            Pembicara: 'Kandidat',
                                            Ucapan: String(log.userAnswer),
                                            Waktu: formatDate(log.timestamp),
                                        });
                                    }
                                    return rows;
                                });
                            }
                        }
                        break;
                    }
                    case 'score-evaluation': {
                        dynamicRows = sessions.map((session: any) => ({
                            Sesi: String(session.id),
                            Kandidat: String(session.candidateName || userData?.displayName || user?.user_metadata?.full_name || '-'),
                            Posisi: String(session.jobRole || '-'),
                            Modul: String(session.moduleType || '-'),
                            Status: String(session.status || '-'),
                            Skor: getSessionScore(session),
                            'Skor Ekspresi': session.analysis?.scores?.expression || '-',
                            Tanggal: formatDate(session.createdAt),
                        }));
                        break;
                    }
                    case 'system-vs-lecturer': {
                        const rated = sessions.filter((s: any) => s.expertScores && s.analysis?.scores);
                        const category = (mae: number) => mae <= 10 ? 'Sangat Sesuai' : mae <= 20 ? 'Sesuai' : 'Kurang Sesuai';
                        const avg = (xs: number[]) => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
                        const row = (label: string, sys: number[], dos: number[]) => {
                            const mae = avg(sys.map((v, i) => Math.abs(v - dos[i])));
                            return {
                                Dimensi: label,
                                'Jumlah Sesi': sys.length,
                                'Rata-rata Sistem': avg(sys).toFixed(2),
                                'Rata-rata Dosen': avg(dos).toFixed(2),
                                'Rata-rata Selisih (MAE)': mae.toFixed(2),
                                Kategori: category(mae),
                            };
                        };
                        if (rated.length) {
                            dynamicRows = SCORE_DIMENSIONS.map(({ key, label }) => row(
                                label,
                                rated.map((s: any) => Number(s.analysis.scores[key] ?? 0)),
                                rated.map((s: any) => Number(s.expertScores[key] ?? 0)),
                            ));
                            dynamicRows.push(row(
                                'Skor Akhir',
                                rated.map((s: any) => avg(SCORE_DIMENSIONS.map(({ key }) => Number(s.analysis.scores[key] ?? 0)))),
                                rated.map((s: any) => avg(SCORE_DIMENSIONS.map(({ key }) => Number(s.expertScores[key] ?? 0)))),
                            ));
                        }
                        break;
                    }
                    case 'strength-weakness': {
                        if (activeSessionId) {
                            const analysis = await getAnalysisBySession(activeSessionId);
                            if (analysis[0]) {
                                const strengths = Array.isArray((analysis[0] as any).strengths) ? (analysis[0] as any).strengths : [];
                                const weaknesses = Array.isArray((analysis[0] as any).weaknesses) ? (analysis[0] as any).weaknesses : [];
                                dynamicRows = [
                                    ...strengths.map((item: string) => ({ Tipe: 'Kekuatan', Detail: item })),
                                    ...weaknesses.map((item: string) => ({ Tipe: 'Area Perbaikan', Detail: item })),
                                ];
                            }
                        }
                        break;
                    }
                    case 'answer-comparison': {
                        if (activeSessionId) {
                            const session = await getSessionById(activeSessionId);
                            const transcript = Array.isArray((session as any)?.transcript) ? (session as any).transcript : [];
                            const categoryId = String((session as any)?.categoryId || '');
                            const questionBank = categoryId ? await listQuestionsByCategory(categoryId) : [];

                            const pairs: Array<{ question: string; answer: string }> = [];
                            let currentQuestion = '';

                            transcript.forEach((entry: any) => {
                                if (entry.role === 'ai' && entry.text) {
                                    currentQuestion = String(entry.text);
                                }
                                if (entry.role === 'user' && entry.text) {
                                    pairs.push({
                                        question: currentQuestion || '-',
                                        answer: String(entry.text),
                                    });
                                }
                            });

                            if (pairs.length > 0) {
                                dynamicRows = pairs.map((item, index) => ({
                                    No: index + 1,
                                    Pertanyaan: item.question,
                                    'Jawaban Kandidat': item.answer,
                                    'Patokan Jawaban Ideal': (questionBank as any[])[index]?.idealKeywords
                                        ? `Kata kunci ideal: ${(questionBank as any[])[index].idealKeywords}`
                                        : 'Jawaban spesifik, terstruktur (STAR), relevan posisi, dan menyertakan contoh nyata.',
                                }));
                            } else {
                                const logs = await getConversationBySession(activeSessionId);
                                dynamicRows = logs.map((log: any, index: number) => ({
                                    No: index + 1,
                                    Pertanyaan: String(log.questionText || '-'),
                                    'Jawaban Kandidat': String(log.userAnswer || '-'),
                                    'Patokan Jawaban Ideal': (questionBank as any[])[index]?.idealKeywords
                                        ? `Kata kunci ideal: ${(questionBank as any[])[index].idealKeywords}`
                                        : 'Jawaban spesifik, terstruktur (STAR), relevan posisi, dan menyertakan contoh nyata.',
                                }));
                            }
                        }
                        break;
                    }
                    case 'progress-chart': {
                        const validSessions = sessions
                            .map((session: any) => ({
                                ...session,
                                computedScore: getSessionScore(session),
                            }))
                            .filter((session: any) => session.computedScore > 0)
                            .sort((a: any, b: any) => new Date(String(a.createdAt)).getTime() - new Date(String(b.createdAt)).getTime())
                            .slice(-12);

                        dynamicRows = validSessions.map((session: any, index: number) => ({
                            Sesi: index + 1,
                            Tanggal: formatDate(session.createdAt),
                            Posisi: String(session.jobRole || '-'),
                            Skor: Number(session.computedScore),
                        }));
                        break;
                    }
                    case 'development-recommendation': {
                        if (activeSessionId) {
                            const recs = await getRecommendationsBySession(activeSessionId);
                            dynamicRows = recs.map((rec: any) => ({
                                Prioritas: Number(rec.priority || 0),
                                Tipe: String(rec.recommendationType || '-'),
                                Rekomendasi: String(rec.recommendationText || '-'),
                            }));

                            if (!dynamicRows.length) {
                                const analysis = await getAnalysisBySession(activeSessionId);
                                const weaknesses = Array.isArray((analysis[0] as any)?.weaknesses) ? (analysis[0] as any).weaknesses : [];
                                dynamicRows = weaknesses.map((item: string, index: number) => ({
                                    Prioritas: index + 1,
                                    Tipe: 'Perbaikan Jawaban',
                                    Rekomendasi: `Fokus latihan pada: ${item}`,
                                }));
                            }
                        }
                        break;
                    }
                    case 'active-participants': {
                        const map = new Map<string, number>();
                        sessions.forEach((session: any) => {
                            const key = String(session.userId || '-');
                            map.set(key, (map.get(key) || 0) + 1);
                        });
                        dynamicRows = Array.from(map.entries()).map(([userId, total]) => ({
                            UserId: userId,
                            TotalSesi: total,
                            Status: total >= 3 ? 'Aktif' : 'Kurang Aktif',
                        }));
                        break;
                    }
                    case 'module-statistics': {
                        const map = new Map<string, number>();
                        sessions.forEach((session: any) => {
                            const key = String(session.moduleType || 'Unspecified');
                            map.set(key, (map.get(key) || 0) + 1);
                        });
                        dynamicRows = Array.from(map.entries()).map(([moduleType, penggunaan]) => ({
                            Modul: moduleType,
                            Penggunaan: penggunaan,
                        }));
                        break;
                    }
                    case 'difficulty-analysis': {
                        const map = new Map<string, { total: number; lowScore: number }>();
                        sessions.forEach((session: any) => {
                            const key = String(session.difficulty || 'unknown');
                            const current = map.get(key) || { total: 0, lowScore: 0 };
                            current.total += 1;
                            if (Number(session.score || 0) < 70) current.lowScore += 1;
                            map.set(key, current);
                        });
                        dynamicRows = Array.from(map.entries()).map(([difficulty, value]) => ({
                            Level: difficulty,
                            TotalSesi: value.total,
                            'Sesi Skor < 70': value.lowScore,
                            'Persentase Kesulitan (%)': value.total ? Math.round((value.lowScore / value.total) * 100) : 0,
                        }));
                        break;
                    }
                    case 'certificate': {
                        const sorted = [...sessions]
                            .map((session: any) => ({ ...session, computedScore: getSessionScore(session) }))
                            .filter((session: any) => session.computedScore > 0)
                            .sort((a: any, b: any) => b.computedScore - a.computedScore || new Date(String(b.createdAt)).getTime() - new Date(String(a.createdAt)).getTime());

                        const top = sorted[0];
                        const finalScore = Number(top?.computedScore || 0);
                        const predicate = finalScore >= 85 ? 'Sangat Baik' : finalScore >= 75 ? 'Baik' : 'Perlu Peningkatan';

                        dynamicRows = top ? [{
                            'Nomor Sertifikat': `INTVX-${String(top.id).slice(0, 8).toUpperCase()}`,
                            'Nama Kandidat': String(top.candidateName || userData?.displayName || user?.user_metadata?.full_name || '-'),
                            Posisi: String(top.jobRole || '-'),
                            Perusahaan: String(top.company || '-'),
                            'Nilai Akhir': finalScore,
                            Predikat: predicate,
                            'Tanggal Terbit': formatDate(top.completedAt || top.createdAt),
                        }] : [];
                        break;
                    }
                    case 'question-bank-usage': {
                        const map = new Map<string, { count: number; totalScore: number; scored: number }>();
                        sessions.forEach((session: any) => {
                            const key = String(session.jobRole || session.moduleType || 'Umum');
                            const current = map.get(key) || { count: 0, totalScore: 0, scored: 0 };
                            current.count += 1;
                            const score = getSessionScore(session);
                            if (score > 0) {
                                current.totalScore += score;
                                current.scored += 1;
                            }
                            map.set(key, current);
                        });
                        dynamicRows = Array.from(map.entries()).map(([kategori, val]) => {
                            const avg = val.scored ? Math.round(val.totalScore / val.scored) : 0;
                            return {
                                'Kategori / Bidang': kategori,
                                'Total Penggunaan': val.count,
                                'Rata-rata Skor': avg,
                                'Status Pemakaian': val.count >= 10 ? 'Tinggi' : val.count >= 5 ? 'Sedang' : 'Normal',
                            };
                        });
                        break;
                    }
                    case 'student-competency-summary': {
                        const map = new Map<string, { count: number; totalScore: number; scored: number }>();
                        sessions.forEach((session: any) => {
                            const name = String(session.candidateName || 'Mahasiswa');
                            const current = map.get(name) || { count: 0, totalScore: 0, scored: 0 };
                            current.count += 1;
                            const score = getSessionScore(session);
                            if (score > 0) {
                                current.totalScore += score;
                                current.scored += 1;
                            }
                            map.set(name, current);
                        });
                        dynamicRows = Array.from(map.entries()).map(([nama, val]) => {
                            const avg = val.scored ? Math.round(val.totalScore / val.scored) : 0;
                            const pred = avg >= 85 ? 'Sangat Baik' : avg >= 75 ? 'Baik' : 'Perlu Peningkatan';
                            return {
                                'Nama Mahasiswa': nama,
                                'Total Sesi Latihan': val.count,
                                'Rata-rata Nilai Akhir': avg,
                                'Capaian Kompetensi': pred,
                            };
                        });
                        break;
                    }
                    case 'class-error-analysis': {
                        const weaknessMap = new Map<string, { count: number; recs: Set<string> }>();
                        sessions.forEach((session: any) => {
                            const weaknesses = Array.isArray(session.analysis?.weaknesses) ? session.analysis.weaknesses : [];
                            const role = String(session.jobRole || session.moduleType || 'Umum');

                            weaknesses.forEach((w: string) => {
                                const cleanW = w.trim();
                                if (!cleanW) return;
                                const current = weaknessMap.get(cleanW) || { count: 0, recs: new Set<string>() };
                                current.count += 1;
                                if (session.analysis?.overallFeedback) {
                                    current.recs.add(String(session.analysis.overallFeedback));
                                } else {
                                    current.recs.add(`Evaluasi ${role}: fokus perbaikan pada aspek ${cleanW}`);
                                }
                                weaknessMap.set(cleanW, current);
                            });
                        });
                        dynamicRows = Array.from(weaknessMap.entries()).map(([weaknessText, val]) => {
                            const recArray = Array.from(val.recs);
                            return {
                                'Indikator / Area Kelemahan': weaknessText,
                                'Jumlah Sesi Terdeteksi': val.count,
                                'Persentase Kelemahan (%)': sessions.length ? Math.round((val.count / sessions.length) * 100) : 0,
                                'Rekomendasi AI': recArray[0] || '-'
                            };
                        });
                        break;
                    }
                    case 'question-difficulty-evaluation': {
                        const map = new Map<string, { total: number; totalScore: number; scored: number }>();
                        sessions.forEach((session: any) => {
                            const diff = String(session.difficulty || 'Medium');
                            const label = diff.toLowerCase() === 'easy' ? 'Mudah (Easy)' : diff.toLowerCase() === 'hard' ? 'Sulit (Hard)' : 'Sedang (Medium)';
                            const current = map.get(label) || { total: 0, totalScore: 0, scored: 0 };
                            current.total += 1;
                            const score = getSessionScore(session);
                            if (score > 0) {
                                current.totalScore += score;
                                current.scored += 1;
                            }
                            map.set(label, current);
                        });
                        dynamicRows = Array.from(map.entries()).map(([level, val]) => {
                            const avg = val.scored ? Math.round(val.totalScore / val.scored) : 0;
                            return {
                                'Tingkat Kesulitan': level,
                                'Total Sesi Dijawab': val.total,
                                'Rata-rata Skor Mahasiswa': avg,
                                'Status Evaluasi': avg >= 70 ? 'Soal Efektif' : 'Perlu Pembahasan Kelas',
                            };
                        });
                        break;
                    }
                    case 'student-practice-attendance': {
                        const map = new Map<string, { total: number; lastDate: Date }>();
                        sessions.forEach((session: any) => {
                            const name = String(session.candidateName || 'Mahasiswa');
                            const current = map.get(name) || { total: 0, lastDate: new Date(0) };
                            current.total += 1;
                            const d = new Date(String(session.completedAt || session.createdAt || 0));
                            if (!Number.isNaN(d.getTime()) && d > current.lastDate) {
                                current.lastDate = d;
                            }
                            map.set(name, current);
                        });
                        dynamicRows = Array.from(map.entries()).map(([nama, val]) => ({
                            'Mahasiswa': nama,
                            'Total Sesi Selesai': val.total,
                            'Sesi Terakhir': val.lastDate.getTime() > 0 ? formatDate(val.lastDate.toISOString()) : '-',
                            'Status Keaktifan': val.total >= 3 ? 'Aktif Berlatih' : 'Perlu Dorongan Latihan',
                        }));
                        break;
                    }
                    case 'lecturer-mentoring-summary': {
                        const map = new Map<string, { count: number; totalScore: number; scored: number; job: string }>();
                        sessions.forEach((session: any) => {
                            const name = String(session.candidateName || 'Mahasiswa');
                            const current = map.get(name) || { count: 0, totalScore: 0, scored: 0, job: String(session.jobRole || 'Teknik Informatika') };
                            current.count += 1;
                            const score = getSessionScore(session);
                            if (score > 0) {
                                current.totalScore += score;
                                current.scored += 1;
                            }
                            map.set(name, current);
                        });
                        dynamicRows = Array.from(map.entries()).map(([nama, val]) => {
                            const avg = val.scored ? Math.round(val.totalScore / val.scored) : 0;
                            return {
                                'Nama Mahasiswa': nama,
                                'Program Studi': val.job,
                                'Jumlah Sesi Bimbingan AI': val.count,
                                'Nilai Evaluasi Akhir': avg,
                                'Status Rekomendasi': avg >= 75 ? 'Siap Kerja / Kompeten' : 'Perlu Bimbingan Tambahan',
                            };
                        });
                        break;
                    }
                    default:
                        dynamicRows = [];
                }

                // In wireframe mode, fall back to demo data if real data is empty
                if (isWireframe && dynamicRows.length === 0 && DEMO_ROWS[type]) {
                    dynamicRows = DEMO_ROWS[type];
                }

                // Limit rows to 5 items in wireframe mode to keep screenshots compact
                if (isWireframe && type !== 'system-vs-lecturer') {
                    dynamicRows = dynamicRows.slice(0, 5);
                }

                setRows(dynamicRows);

                if (report?.requireSignature) {
                    const settings = await getSystemSettings('head_of_program_signature');
                    setHeadOfProgram(settings);
                }

            } catch (err: any) {
                setError(err?.message || 'Gagal memuat data laporan dari backend.');
                setRows([]);
            } finally {
                setLoading(false);
            }
        };

        loadRows();
    }, [type, user, userData, selectedSessionId, fromDate, toDate, isSessionBasedReport]);

    const headers = rows.length > 0 ? Object.keys(rows[0]) : [];
    const certificateRow = type === 'certificate' && rows.length > 0 ? rows[0] : null;

    const downloadCsv = () => {
        if (!rows.length) return;
        const csvRows = [headers.join(',')];
        for (const row of rows) {
            csvRows.push(headers.map((h) => `"${String(row[h] ?? '').replaceAll('"', '""')}"`).join(','));
        }
        const csvContent = `data:text/csv;charset=utf-8,${csvRows.join('\n')}`;
        const encodedUri = encodeURI(csvContent);
        const link = document.createElement('a');
        link.setAttribute('href', encodedUri);
        link.setAttribute('download', `${type}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    };

    const downloadCertificate = () => {
        if (!certificateRow) return;

        const certificateNumber = String(certificateRow['Nomor Sertifikat'] ?? '-');
        const candidateName = String(certificateRow['Nama Kandidat'] ?? '-');
        const jobRole = String(certificateRow['Posisi'] ?? '-');
        const company = String(certificateRow['Perusahaan'] ?? '-');
        const finalScore = String(certificateRow['Nilai Akhir'] ?? '-');
        const predicate = String(certificateRow['Predikat'] ?? '-');
        const issuedAt = String(certificateRow['Tanggal Terbit'] ?? '-');

        const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();

        pdf.setFillColor(247, 250, 252);
        pdf.rect(0, 0, pageWidth, pageHeight, 'F');

        pdf.setFillColor(226, 232, 240);
        pdf.circle(-8, -8, 38, 'F');
        pdf.circle(pageWidth + 8, -8, 38, 'F');
        pdf.circle(-8, pageHeight + 8, 38, 'F');
        pdf.circle(pageWidth + 8, pageHeight + 8, 38, 'F');

        const margin = 12;
        pdf.setFillColor(226, 232, 240);
        pdf.roundedRect(margin, margin, pageWidth - (margin * 2), pageHeight - (margin * 2), 6, 6, 'F');

        const innerMargin = 15;
        pdf.setFillColor(255, 255, 255);
        pdf.roundedRect(innerMargin, innerMargin, pageWidth - (innerMargin * 2), pageHeight - (innerMargin * 2), 5, 5, 'F');

        pdf.setDrawColor(51, 65, 85);
        pdf.setLineWidth(0.8);
        pdf.roundedRect(innerMargin, innerMargin, pageWidth - (innerMargin * 2), pageHeight - (innerMargin * 2), 5, 5, 'S');

        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.4);
        pdf.roundedRect(innerMargin + 3, innerMargin + 3, pageWidth - ((innerMargin + 3) * 2), pageHeight - ((innerMargin + 3) * 2), 4, 4, 'S');

        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(203, 213, 225);
        pdf.roundedRect((pageWidth / 2) - 35, 25, 70, 10, 3, 3, 'FD');
        pdf.setTextColor(51, 65, 85);
        pdf.setFontSize(10);
        pdf.text('INTERVOX • CERTIFIED', pageWidth / 2, 31.5, { align: 'center' });

        pdf.setTextColor(15, 23, 42);
        pdf.setFont('times', 'bold');
        pdf.setFontSize(30);
        pdf.text('SERTIFIKAT LATIHAN INTERVIEW', pageWidth / 2, 48, { align: 'center' });

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(12);
        pdf.setTextColor(71, 85, 105);
        pdf.text('Dokumen resmi penyelesaian simulasi interview', pageWidth / 2, 56, { align: 'center' });
        pdf.text('Diberikan kepada', pageWidth / 2, 69, { align: 'center' });

        pdf.setTextColor(30, 64, 175);
        pdf.setFont('times', 'bolditalic');
        pdf.setFontSize(34);
        pdf.text(candidateName, pageWidth / 2, 85, { align: 'center' });

        pdf.setDrawColor(250, 204, 21);
        pdf.setLineWidth(1.2);
        pdf.line((pageWidth / 2) - 56, 89, (pageWidth / 2) + 56, 89);

        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(12);
        pdf.setTextColor(51, 65, 85);
        const description = `atas penyelesaian sesi latihan interview untuk posisi ${jobRole} di ${company}.`;
        const descLines = pdf.splitTextToSize(description, 210);
        pdf.text(descLines, pageWidth / 2, 100, { align: 'center' });

        const metadataTop = 116;
        pdf.setFillColor(248, 250, 252);
        pdf.setDrawColor(203, 213, 225);
        pdf.roundedRect(34, metadataTop, pageWidth - 68, 36, 3, 3, 'FD');

        pdf.setTextColor(15, 23, 42);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(11);
        pdf.text('Nomor Sertifikat', 40, metadataTop + 10);
        pdf.text('Tanggal Terbit', 148, metadataTop + 10);
        pdf.text('Nilai Akhir', 40, metadataTop + 24);
        pdf.text('Predikat', 148, metadataTop + 24);

        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(51, 65, 85);
        pdf.text(`: ${certificateNumber}`, 74, metadataTop + 10);
        pdf.text(`: ${issuedAt}`, 175, metadataTop + 10);
        pdf.text(`: ${finalScore}`, 74, metadataTop + 24);
        pdf.text(`: ${predicate}`, 175, metadataTop + 24);

        const filenameSafe = candidateName
            .trim()
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/(^-|-$)/g, '') || 'kandidat';

        pdf.save(`sertifikat-latihan-${filenameSafe}.pdf`);
    };

    if (!report) {
        return (
            <div className="container mx-auto px-4 py-12 max-w-3xl">
                <h1 className="text-2xl font-bold text-slate-900 mb-2">Laporan tidak ditemukan</h1>
                <Link href="/reports" className="text-indigo-600 hover:underline">Kembali ke daftar laporan</Link>
            </div>
        );
    }

    if ((report.adminOnly || report.lecturerOnly) && !isAdmin && !isWireframe) {
        return (
            <div className="container mx-auto px-4 py-12 max-w-3xl">
                <h1 className="text-2xl font-bold text-slate-900 mb-2">Akses ditolak</h1>
                <p className="text-slate-600 mb-4">Laporan ini hanya tersedia untuk dosen, administrator, atau dekan.</p>
                <Link href="/reports" className="text-indigo-600 hover:underline">Kembali ke daftar laporan</Link>
            </div>
        );
    }

    return (
        <ReportTemplate
            title={report.title}
            subtitle={report.description}
            dateRange={fromDate || toDate ? { start: fromDate || '-', end: toDate || '-' } : undefined}
            headOfProgram={headOfProgram}
            requireSignature={report.requireSignature}
            hideHeader={type === 'certificate'}
        >
            <div className="mb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 print:hidden [.wf-mode_&]:hidden">
                <div>
                    <Link href="/reports" className="inline-flex items-center text-sm text-slate-500 hover:text-slate-900 mb-2"><ArrowLeft className="w-4 h-4 mr-1" />Kembali</Link>
                    <h1 className="text-2xl md:text-3xl font-display font-bold text-slate-900">{report.title}</h1>
                    <p className="text-slate-500 mt-1">{report.description}</p>
                </div>
                <div className="flex gap-2 print:hidden">
                    <button onClick={() => window.print()} className="bg-indigo-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-indigo-700 transition-colors flex items-center gap-2"><Download className="w-4 h-4" />Export PDF</button>
                    {type === 'certificate' && (
                        <button onClick={downloadCertificate} className="bg-white border border-slate-300 text-slate-700 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center gap-2" disabled={loading || !certificateRow}><Download className="w-4 h-4" />Download Sertifikat PDF</button>
                    )}
                    {report.exportTypes.includes('Excel') && (
                        <button onClick={downloadCsv} className="bg-white border border-slate-300 text-slate-700 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors flex items-center gap-2"><FileSpreadsheet className="w-4 h-4" />Export Excel</button>
                    )}
                </div>
            </div>

            <div className="mb-4 grid md:grid-cols-3 gap-3 print:hidden [.wf-mode_&]:hidden">
                <div className="space-y-1">
                    <label className="text-xs text-slate-500">Dari Tanggal</label>
                    <input
                        type="date"
                        value={fromDate}
                        onChange={(e) => setFromDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                </div>
                <div className="space-y-1">
                    <label className="text-xs text-slate-500">Sampai Tanggal</label>
                    <input
                        type="date"
                        value={toDate}
                        onChange={(e) => setToDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                </div>
                {isSessionBasedReport && (
                    <div className="space-y-1">
                        <label className="text-xs text-slate-500">Pilih Session Interview</label>
                        <select
                            value={selectedSessionId}
                            onChange={(e) => setSelectedSessionId(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                        >
                            <option value="">Session terbaru</option>
                            {sessionOptions.map((session: any) => (
                                <option key={session.id} value={session.id}>
                                    {`${formatDate(session.createdAt)} • ${session.jobRole || '-'} • ${session.candidateName || 'Kandidat'} • ${getSessionScore(session)}`}
                                </option>
                            ))}
                        </select>
                    </div>
                )}
            </div>

            <div className="bg-white border border-slate-200 [.wf-mode_&]:border-none rounded-2xl [.wf-mode_&]:rounded-none overflow-hidden print:overflow-visible">
                {error && <p className="px-4 py-3 text-sm text-red-600 border-b border-slate-100">{error}</p>}

                {type === 'certificate' ? (
                    <div className="p-6 md:p-10">
                        {loading ? (
                            <p className="text-slate-500">Memuat data laporan...</p>
                        ) : !certificateRow ? (
                            <p className="text-slate-500">Belum ada data sertifikat untuk ditampilkan.</p>
                        ) : (
                            <div className="p-[6px] rounded-3xl bg-gradient-to-br from-slate-300 via-indigo-200 to-amber-200">
                                <div className="relative overflow-hidden border-2 border-slate-700 rounded-[20px] px-6 py-8 md:px-12 md:py-12 text-center bg-gradient-to-b from-white to-slate-50">
                                    <div className="absolute -top-20 -left-20 h-44 w-44 rounded-full border-2 border-slate-300/70" />
                                    <div className="absolute -top-20 -right-20 h-44 w-44 rounded-full border-2 border-slate-300/70" />
                                    <div className="absolute -bottom-20 -left-20 h-44 w-44 rounded-full border-2 border-slate-300/70" />
                                    <div className="absolute -bottom-20 -right-20 h-44 w-44 rounded-full border-2 border-slate-300/70" />
                                    <p className="inline-flex items-center justify-center px-4 py-1 rounded-full border border-slate-300 bg-slate-50 text-[11px] tracking-[0.16em] font-bold text-slate-600">INTERVOX • CERTIFIED</p>
                                    <h2 className="text-2xl md:text-4xl font-bold text-slate-900 mt-4">Sertifikat Latihan Interview</h2>
                                    <p className="text-slate-600 mt-2">Dokumen resmi penyelesaian simulasi interview</p>
                                    <p className="text-slate-600 mt-8">Diberikan kepada</p>
                                    <p className="text-3xl md:text-5xl font-extrabold text-indigo-800 mt-2 underline decoration-amber-300 decoration-4 underline-offset-8">{String(certificateRow['Nama Kandidat'] ?? '-')}</p>
                                    <p className="text-slate-600 mt-8 max-w-3xl mx-auto">atas penyelesaian sesi latihan interview untuk posisi <span className="font-semibold text-slate-900">{String(certificateRow['Posisi'] ?? '-')}</span> di <span className="font-semibold text-slate-900">{String(certificateRow['Perusahaan'] ?? '-')}</span>.</p>

                                    <div className="mt-8 grid md:grid-cols-2 gap-3 text-left bg-slate-50/95 border border-slate-200 rounded-xl p-4">
                                        <p className="text-slate-700"><span className="font-semibold text-slate-900">Nomor Sertifikat:</span> {String(certificateRow['Nomor Sertifikat'] ?? '-')}</p>
                                        <p className="text-slate-700"><span className="font-semibold text-slate-900">Tanggal Terbit:</span> {String(certificateRow['Tanggal Terbit'] ?? '-')}</p>
                                        <p className="text-slate-700"><span className="font-semibold text-slate-900">Nilai Akhir:</span> {String(certificateRow['Nilai Akhir'] ?? '-')}</p>
                                        <p className="text-slate-700"><span className="font-semibold text-slate-900">Predikat:</span> {String(certificateRow['Predikat'] ?? '-')}</p>
                                    </div>

                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto print:overflow-visible">
                        <table className="w-full text-sm print:text-xs print:border-collapse border border-slate-200 print:border-slate-400 [.wf-mode_&]:border-t [.wf-mode_&]:border-b [.wf-mode_&]:border-x-0">
                            <thead className="bg-slate-50 print:bg-slate-100 text-slate-700 print:text-slate-900 font-semibold border-b-2 border-slate-300 print:border-slate-400">
                                <tr>
                                    {headers.map((header) => (
                                        <th key={header} className="px-4 py-3 print:px-3 print:py-2.5 text-left font-semibold whitespace-nowrap print:whitespace-normal border-r last:border-r-0 border-slate-200 print:border-slate-400">{header}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {loading ? (
                                    <tr><td className="px-4 py-4 text-slate-500" colSpan={Math.max(headers.length, 1)}>Memuat data laporan...</td></tr>
                                ) : rows.length === 0 ? (
                                    <tr><td className="px-4 py-4 text-slate-500" colSpan={Math.max(headers.length, 1)}>Belum ada data laporan untuk ditampilkan.</td></tr>
                                ) : rows.map((row, index) => (
                                    <tr key={index} className="border-t border-slate-200 print:border-slate-400 hover:bg-slate-50/50">
                                        {headers.map((header) => (
                                            <td key={header} className="px-4 py-3 print:px-3 print:py-2.5 text-slate-700 print:text-slate-900 whitespace-nowrap print:whitespace-normal break-words border-r last:border-r-0 border-slate-200 print:border-slate-400">{String(row[header] ?? '-')}</td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </ReportTemplate>
    );
}
