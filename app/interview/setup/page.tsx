'use client';

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  UploadCloud,
  User,
  Briefcase,
  Settings,
  Play,
  X,
  FileText,
  Loader2,
  Clock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/lib/supabase';
import { createSession, listCategories } from '@/lib/data-service';
import {
  INTERVIEW_DURATION_PRESETS,
  InterviewModeId,
  getInterviewPreset,
} from '@/lib/interview-presets';

const INPUT_CLS =
  'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#E6E4DF] bg-white text-sm text-[#111318] placeholder:text-[#848B98] focus:outline-none focus:border-[#1D4ED8] transition-colors';

export default function InterviewSetup() {
  const router = useRouter();
  const { user, userData } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [cvFile, setCvFile] = useState<File | null>(null);
  const [existingCvUrl, setExistingCvUrl] = useState('');
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [categories, setCategories] = useState<
    Array<{ id: string; categoryName: string; moduleType?: string; difficultyLevel?: string }>
  >([]);
  const [cvUploadError, setCvUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    interviewType: 'Kerja',
    moduleCategory: '',
    role: '',
    company: '',
    yearsExperience: '',
    education: '',
    jobDescription: '',
    focusAreas: '',
    personality: 'technical',
    difficulty: 'medium',
    language: 'Indonesian',
    voice: 'Zephyr',
    mode: 'standard' as InterviewModeId,
    inputDeviceId: '',
    outputDeviceId: '',
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const requestedMode = new URLSearchParams(window.location.search).get('mode');
    if (requestedMode && ['demo', 'short', 'standard', 'full'].includes(requestedMode)) {
      setFormData((prev) => ({ ...prev, mode: requestedMode as InterviewModeId }));
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    setFormData((prev) => ({
      ...prev,
      name: userData?.displayName || user.user_metadata?.full_name || prev.name,
      email: userData?.email || user.email || prev.email,
      education: userData?.education || prev.education,
      yearsExperience: userData?.yearsExperience || prev.yearsExperience,
    }));
    setExistingCvUrl(userData?.cvPath || userData?.cvUrl || '');
  }, [user, userData]);

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const rows = await listCategories();
        const activeRows = rows.filter((row) => row.isActive !== false);
        setCategories(
          activeRows as Array<{
            id: string;
            categoryName: string;
            moduleType?: string;
            difficultyLevel?: string;
          }>,
        );

        if (activeRows.length > 0) {
          setFormData((prev) => {
            if (prev.moduleCategory) return prev;
            return {
              ...prev,
              moduleCategory: activeRows[0].id,
              interviewType: activeRows[0].moduleType || prev.interviewType,
              difficulty: activeRows[0].difficultyLevel || prev.difficulty,
            };
          });
        }
      } catch {
        setCategories([]);
      }
    };

    void loadCategories();
  }, []);

  useEffect(() => {
    const loadDevices = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter((d) => d.kind === 'audioinput');
        const outputs = devices.filter((d) => d.kind === 'audiooutput');
        setAudioInputs(inputs);
        setAudioOutputs(outputs);
        setFormData((prev) => ({
          ...prev,
          inputDeviceId: prev.inputDeviceId || inputs[0]?.deviceId || '',
          outputDeviceId: prev.outputDeviceId || outputs[0]?.deviceId || '',
        }));
      } catch {
        // ignore
      }
    };

    void loadDevices();
  }, []);

  const validateCvFile = (file: File | undefined) => {
    if (!file) return;
    const allowedTypes = [
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    if (!allowedTypes.includes(file.type)) {
      setCvUploadError('Hanya file PDF atau DOCX yang diperbolehkan.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setCvUploadError('Ukuran file maksimal 10MB.');
      return;
    }
    setCvUploadError('');
    setCvFile(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    validateCvFile(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    validateCvFile(e.dataTransfer.files?.[0]);
  };

  const selectedPreset = getInterviewPreset(formData.mode);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    setIsSubmitting(true);

    let sessionId = '';
    let cvUrl = existingCvUrl || '';

    try {
      if (cvFile && user) {
        const safeFileName = cvFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        const filePath = `${user.id}/${Date.now()}_${safeFileName}`;
        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('cv')
          .upload(filePath, cvFile);
        if (uploadError) throw uploadError;
        const {
          data: { publicUrl },
        } = supabase.storage.from('cv').getPublicUrl(uploadData.path);
        cvUrl = publicUrl;
      }

      if (user) {
        sessionId = await createSession({
          userId: user.id,
          candidateName: formData.name,
          candidateEmail: formData.email,
          moduleType: formData.interviewType,
          categoryId: formData.moduleCategory,
          jobRole: formData.role,
          company: formData.company,
          yearsExperience: formData.yearsExperience,
          education: formData.education,
          jobDescription: formData.jobDescription,
          focusAreas: formData.focusAreas,
          language: formData.language,
          personality: formData.personality,
          difficulty: formData.difficulty,
          cvUrl: cvUrl || null,
          status: 'in-progress',
          startedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        });
      }

      if (!sessionId) {
        throw new Error('Gagal membuat sesi interview. Pastikan akun Anda sudah terverifikasi.');
      }
    } catch (error: any) {
      console.error('Error creating session:', error);
      setSubmitError(error?.message || 'Gagal membuat sesi interview. Silakan coba lagi.');
      setIsSubmitting(false);
      return;
    }

    const params = new URLSearchParams({
      role: formData.role,
      jobDescription: formData.jobDescription,
      focusAreas: formData.focusAreas,
      language: formData.language,
      voice: formData.voice,
      personality: formData.personality,
      difficulty: formData.difficulty,
      interviewType: formData.interviewType,
      moduleCategory:
        categories.find((item) => item.id === formData.moduleCategory)?.categoryName ||
        formData.moduleCategory,
      moduleCategoryId: formData.moduleCategory,
      mode: selectedPreset.id,
      duration: String(selectedPreset.durationMinutes),
      targetQuestions: String(selectedPreset.targetQuestions),
      inputDeviceId: formData.inputDeviceId,
      outputDeviceId: formData.outputDeviceId,
      name: formData.name,
      ...(sessionId ? { sessionId } : {}),
    });

    router.push(`/interview/session?${params.toString()}`);
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 w-full">
      <div className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#1D4ED8] mb-1">
          Persiapan Sesi
        </p>
        <h1 className="text-2xl sm:text-3xl font-display font-bold text-[#111318] tracking-tight">
          Konfigurasi Wawancara
        </h1>
        <p className="text-sm sm:text-base text-[#5B616E] mt-1.5">
          Pilih batas durasi, target posisi, dan perangkat audio sebelum memasuki ruang studio AI.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-[#E6E4DF] overflow-hidden">
        <form onSubmit={handleSubmit} className="p-5 sm:p-8 space-y-8">
          {/* Duration & Question Mode Selector */}
          <section>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
              <h2 className="text-base sm:text-lg font-display font-bold text-[#111318] flex items-center gap-2">
                <Clock className="w-5 h-5 text-[#1D4ED8]" />
                Mode &amp; Batas Durasi Wawancara
              </h2>
              <span className="text-xs text-[#5B616E] tabular-nums">
                Terpilih: {selectedPreset.shortLabel} ({selectedPreset.targetQuestions} pertanyaan)
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3.5" role="radiogroup" aria-label="Mode durasi wawancara">
              {INTERVIEW_DURATION_PRESETS.map((preset) => {
                const selected = formData.mode === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setFormData({ ...formData, mode: preset.id })}
                    className={`text-left p-4 rounded-xl border transition-colors flex flex-col justify-between gap-2 ${
                      selected
                        ? 'bg-[#EFF4FF] border-[#1D4ED8]'
                        : 'bg-[#FAF9F7] border-[#E6E4DF] hover:border-[#D0CEC7]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-sm font-display font-bold text-[#111318] block">
                          {preset.label}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[#1D4ED8] tabular-nums">
                          {preset.shortLabel} • {preset.targetQuestions} Pertanyaan
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border ${
                            preset.id === 'demo'
                              ? 'bg-white text-[#1D4ED8] border-[#DBEAFE]'
                              : 'bg-white text-[#5B616E] border-[#E6E4DF]'
                          }`}
                        >
                          {preset.badge}
                        </span>
                        {selected && <CheckCircle2 className="w-4 h-4 text-[#1D4ED8]" />}
                      </div>
                    </div>
                    <p className="text-xs text-[#5B616E] leading-relaxed">{preset.description}</p>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-[#E6E4DF]" />

          {/* Candidate Details */}
          <section>
            <h2 className="text-base sm:text-lg font-display font-bold text-[#111318] flex items-center gap-2 mb-4">
              <User className="w-5 h-5 text-[#1D4ED8]" />
              Data Kandidat
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="name" className="block text-sm font-medium text-[#111318]">
                  Nama Lengkap <span className="text-red-600">*</span>
                </label>
                <input
                  type="text"
                  id="name"
                  required
                  className={INPUT_CLS}
                  placeholder="Budi Santoso"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="email" className="block text-sm font-medium text-[#111318]">
                  Email <span className="text-red-600">*</span>
                </label>
                <input
                  type="email"
                  id="email"
                  required
                  className={INPUT_CLS}
                  placeholder="budi@email.com"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="education" className="block text-sm font-medium text-[#111318]">
                  Pendidikan Terakhir
                </label>
                <select
                  id="education"
                  className={INPUT_CLS}
                  value={formData.education}
                  onChange={(e) => setFormData({ ...formData, education: e.target.value })}
                >
                  <option value="">Pilih pendidikan</option>
                  <option value="SMA/SMK">SMA / SMK</option>
                  <option value="D3">D3</option>
                  <option value="S1">S1</option>
                  <option value="S2">S2</option>
                  <option value="S3">S3</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="yearsExperience" className="block text-sm font-medium text-[#111318]">
                  Tahun Pengalaman Kerja
                </label>
                <select
                  id="yearsExperience"
                  className={INPUT_CLS}
                  value={formData.yearsExperience}
                  onChange={(e) => setFormData({ ...formData, yearsExperience: e.target.value })}
                >
                  <option value="">Pilih pengalaman</option>
                  <option value="Fresh Graduate">Fresh Graduate</option>
                  <option value="1-2 tahun">1-2 tahun</option>
                  <option value="3-5 tahun">3-5 tahun</option>
                  <option value="5-10 tahun">5-10 tahun</option>
                  <option value="10+ tahun">10+ tahun</option>
                </select>
              </div>
            </div>

            <div className="mt-4 space-y-1.5">
              <label className="block text-sm font-medium text-[#111318]">Upload CV / Resume</label>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.docx"
                className="hidden"
                onChange={handleFileChange}
              />
              {cvFile ? (
                <div className="flex items-center justify-between p-3.5 bg-[#EFF4FF] border border-[#DBEAFE] rounded-xl">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-[#1D4ED8] flex-shrink-0" />
                    <span className="text-sm font-medium text-[#111318] truncate">{cvFile.name}</span>
                    <span className="text-xs text-[#5B616E] flex-shrink-0 tabular-nums">
                      ({(cvFile.size / 1024).toFixed(0)} KB)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCvFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-[#5B616E] hover:text-red-600 transition-colors flex-shrink-0"
                    aria-label="Hapus file CV"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : existingCvUrl ? (
                <div className="flex items-center justify-between p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-emerald-700 flex-shrink-0" />
                    <span className="text-sm font-medium text-emerald-900 truncate">
                      CV dari profil Anda terdeteksi
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExistingCvUrl('')}
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center text-emerald-700 hover:text-red-600 transition-colors flex-shrink-0"
                    aria-label="Hapus CV profil"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div
                  onClick={() => fileInputRef.current?.click()}
                  onDrop={handleDrop}
                  onDragOver={(e) => e.preventDefault()}
                  className="border border-dashed border-[#D0CEC7] bg-[#FAF9F7] rounded-xl p-5 text-center hover:border-[#1D4ED8] hover:bg-[#EFF4FF]/40 transition-colors cursor-pointer"
                >
                  <UploadCloud className="w-7 h-7 text-[#5B616E] mx-auto mb-2" />
                  <p className="text-sm text-[#111318] font-medium">Klik atau seret file CV ke sini</p>
                  <p className="text-xs text-[#5B616E] mt-1">Format PDF atau DOCX (maksimal 10MB)</p>
                </div>
              )}
              {cvUploadError && <p className="text-xs text-red-600">{cvUploadError}</p>}
            </div>
          </section>

          <hr className="border-[#E6E4DF]" />

          {/* Module Selection */}
          <section>
            <h2 className="text-base sm:text-lg font-display font-bold text-[#111318] flex items-center gap-2 mb-4">
              <Settings className="w-5 h-5 text-[#1D4ED8]" />
              Pemilihan Modul Latihan
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="interviewType" className="block text-sm font-medium text-[#111318]">
                  Jenis Wawancara <span className="text-red-600">*</span>
                </label>
                <select
                  id="interviewType"
                  required
                  className={INPUT_CLS}
                  value={formData.interviewType}
                  onChange={(e) => setFormData({ ...formData, interviewType: e.target.value })}
                >
                  <option value="Kerja">Wawancara Kerja</option>
                  <option value="Beasiswa">Wawancara Beasiswa</option>
                  <option value="Magang">Wawancara Magang</option>
                  <option value="Organisasi">Wawancara Organisasi</option>
                  <option value="Lainnya">Lainnya</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="moduleCategory" className="block text-sm font-medium text-[#111318]">
                  Kategori Modul <span className="text-red-600">*</span>
                </label>
                <select
                  id="moduleCategory"
                  required
                  className={INPUT_CLS}
                  value={formData.moduleCategory}
                  onChange={(e) => {
                    const selectedCategory = categories.find((item) => item.id === e.target.value);
                    setFormData({
                      ...formData,
                      moduleCategory: e.target.value,
                      interviewType: selectedCategory?.moduleType || formData.interviewType,
                      difficulty: selectedCategory?.difficultyLevel || formData.difficulty,
                    });
                  }}
                >
                  {categories.length === 0 ? (
                    <>
                      <option value="General Interview">General Interview</option>
                      <option value="Technical Interview">Technical Interview</option>
                      <option value="Behavioral Interview">Behavioral Interview</option>
                      <option value="Case Interview">Case Interview</option>
                      <option value="Leadership Interview">Leadership Interview</option>
                    </>
                  ) : (
                    categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.categoryName}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>
          </section>

          <hr className="border-[#E6E4DF]" />

          {/* Job Details */}
          <section>
            <h2 className="text-base sm:text-lg font-display font-bold text-[#111318] flex items-center gap-2 mb-4">
              <Briefcase className="w-5 h-5 text-[#1D4ED8]" />
              Detail Posisi Target
            </h2>
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="role" className="block text-sm font-medium text-[#111318]">
                    Posisi yang Dilamar <span className="text-red-600">*</span>
                  </label>
                  <input
                    type="text"
                    id="role"
                    required
                    className={INPUT_CLS}
                    placeholder="misal: Frontend Developer"
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="company" className="block text-sm font-medium text-[#111318]">
                    Nama Perusahaan / Instansi
                  </label>
                  <input
                    type="text"
                    id="company"
                    className={INPUT_CLS}
                    placeholder="misal: PT Teknologi Maju"
                    value={formData.company}
                    onChange={(e) => setFormData({ ...formData, company: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="jobDescription" className="block text-sm font-medium text-[#111318]">
                  Deskripsi Pekerjaan (opsional)
                </label>
                <textarea
                  id="jobDescription"
                  rows={3}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E6E4DF] bg-white text-sm text-[#111318] placeholder:text-[#848B98] focus:outline-none focus:border-[#1D4ED8] transition-colors resize-none"
                  placeholder="Tempelkan ringkasan tanggung jawab atau kualifikasi agar AI menyesuaikan pertanyaan..."
                  value={formData.jobDescription}
                  onChange={(e) => setFormData({ ...formData, jobDescription: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="focusAreas" className="block text-sm font-medium text-[#111318]">
                  Area Fokus Tambahan (opsional)
                </label>
                <input
                  type="text"
                  id="focusAreas"
                  className={INPUT_CLS}
                  placeholder="misal: React, System Design, Kepemimpinan Tim"
                  value={formData.focusAreas}
                  onChange={(e) => setFormData({ ...formData, focusAreas: e.target.value })}
                />
              </div>
            </div>
          </section>

          <hr className="border-[#E6E4DF]" />

          {/* AI Settings */}
          <section>
            <h2 className="text-base sm:text-lg font-display font-bold text-[#111318] flex items-center gap-2 mb-4">
              <Settings className="w-5 h-5 text-[#1D4ED8]" />
              Pengaturan Pewawancara &amp; Audio
            </h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="language" className="block text-sm font-medium text-[#111318]">
                  Bahasa
                </label>
                <select
                  id="language"
                  className={INPUT_CLS}
                  value={formData.language}
                  onChange={(e) => setFormData({ ...formData, language: e.target.value })}
                >
                  <option value="Indonesian">Bahasa Indonesia</option>
                  <option value="English">English</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="voice" className="block text-sm font-medium text-[#111318]">
                  Suara AI
                </label>
                <select
                  id="voice"
                  className={INPUT_CLS}
                  value={formData.voice}
                  onChange={(e) => setFormData({ ...formData, voice: e.target.value })}
                >
                  <option value="Zephyr">Zephyr (Perempuan)</option>
                  <option value="Kore">Kore (Perempuan)</option>
                  <option value="Puck">Puck (Laki-laki)</option>
                  <option value="Charon">Charon (Laki-laki)</option>
                  <option value="Fenrir">Fenrir (Laki-laki)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="inputDeviceId" className="block text-sm font-medium text-[#111318]">
                  Mikrofon
                </label>
                <select
                  id="inputDeviceId"
                  className={INPUT_CLS}
                  value={formData.inputDeviceId}
                  onChange={(e) => setFormData({ ...formData, inputDeviceId: e.target.value })}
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
              <div className="space-y-1.5">
                <label htmlFor="outputDeviceId" className="block text-sm font-medium text-[#111318]">
                  Speaker
                </label>
                <select
                  id="outputDeviceId"
                  className={INPUT_CLS}
                  value={formData.outputDeviceId}
                  onChange={(e) => setFormData({ ...formData, outputDeviceId: e.target.value })}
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
              <div className="space-y-1.5">
                <label htmlFor="personality" className="block text-sm font-medium text-[#111318]">
                  Gaya Pewawancara
                </label>
                <select
                  id="personality"
                  className={INPUT_CLS}
                  value={formData.personality}
                  onChange={(e) => setFormData({ ...formData, personality: e.target.value })}
                >
                  <option value="technical">Technical Expert (Ketat)</option>
                  <option value="hr">HR Manager (Ramah)</option>
                  <option value="behavioral">Behavioral (Mendalami)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="difficulty" className="block text-sm font-medium text-[#111318]">
                  Tingkat Kesulitan
                </label>
                <select
                  id="difficulty"
                  className={INPUT_CLS}
                  value={formData.difficulty}
                  onChange={(e) => setFormData({ ...formData, difficulty: e.target.value })}
                >
                  <option value="easy">Junior / Fresh Graduate</option>
                  <option value="medium">Mid-Level</option>
                  <option value="hard">Senior / Lead</option>
                </select>
              </div>
            </div>
          </section>

          {submitError && (
            <div
              role="alert"
              className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700 flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0 mt-0.5" />
              <span>{submitError}</span>
            </div>
          )}

          <div className="pt-2">
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[48px] bg-[#1D4ED8] text-white px-6 py-3.5 rounded-xl font-semibold text-base hover:bg-[#1E40AF] transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Play className="w-4 h-4 fill-current" />
              )}
              {isSubmitting
                ? 'Mempersiapkan ruang wawancara...'
                : `Mulai ${selectedPreset.label} (${selectedPreset.shortLabel})`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
