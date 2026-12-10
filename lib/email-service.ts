import { Resend } from 'resend';

interface EmailParams {
  to: string;
  subject: string;
  html: string;
}

function getResendClient(): Resend | null {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  return apiKey ? new Resend(apiKey) : null;
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URLs
  }
  return '#';
}

export function getAppBaseUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL?.trim(),
    process.env.APP_URL?.trim(),
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : undefined,
  ];

  for (const candidate of candidates) {
    if (candidate && sanitizeHttpUrl(candidate) !== '#') {
      return candidate.replace(/\/+$/, '');
    }
  }
  return 'http://localhost:3000';
}

/**
 * Send an email using Resend.
 * If RESEND_API_KEY is not configured, logs the notification in server output instead.
 */
export async function sendEmail({ to, subject, html }: EmailParams) {
  const resend = getResendClient();
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() || 'onboarding@resend.dev';

  if (!resend) {
    console.log('\n=============================================');
    console.log('MOCK EMAIL NOTIFICATION (Resend not configured)');
    console.log(`TO: ${to}`);
    console.log(`SUBJECT: ${subject}`);
    console.log('=============================================\n');
    return { success: true, mocked: true };
  }

  try {
    const { data, error } = await resend.emails.send({
      from: `Intervox <${fromEmail}>`,
      to: [to],
      subject,
      html,
    });

    if (error) {
      console.error('Failed to send email via Resend:', error);
      return { success: false, error };
    }

    return { success: true, data };
  } catch (error) {
    console.error('Unexpected error sending email:', error);
    return { success: false, error };
  }
}

export function getWelcomeAndVerificationEmailTemplate(userName: string) {
  const safeName = escapeHtml(userName);
  return `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px;">
      <h2 style="color: #4f46e5;">Selamat Datang di Intervox, ${safeName}!</h2>
      <p style="color: #334155; line-height: 1.6;">
        Terima kasih telah mendaftar di Intervox, platform latihan wawancara berbasis AI.
      </p>
      <div style="background-color: #fffbeb; border-left: 4px solid #f59e0b; padding: 15px; margin: 20px 0;">
        <p style="margin: 0; color: #92400e; font-weight: bold;">
          Status Akun Anda Saat Ini: Menunggu Verifikasi
        </p>
        <p style="margin: 10px 0 0 0; color: #92400e;">
          Akun Anda sedang ditinjau oleh Administrator kampus. Anda akan menerima email pemberitahuan ketika akun Anda telah diaktifkan dan siap digunakan.
        </p>
      </div>
      <p style="color: #334155; font-size: 14px;">
        Salam Hangat,<br/>
        Tim Intervox
      </p>
    </div>
  `;
}

export function getAccountApprovedEmailTemplate(userName: string, loginUrl: string) {
  const safeName = escapeHtml(userName);
  const safeUrl = escapeHtml(sanitizeHttpUrl(loginUrl));
  return `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px;">
      <h2 style="color: #10b981;">Akun Anda Telah Diverifikasi!</h2>
      <p style="color: #334155; line-height: 1.6;">
        Halo ${safeName}, kabar gembira! Akun Anda di Intervox telah disetujui oleh Administrator.
      </p>
      <p style="color: #334155; line-height: 1.6;">
        Sekarang Anda dapat login dan mulai berlatih wawancara menggunakan AI.
      </p>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${safeUrl}" style="background-color: #4f46e5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
          Masuk ke Intervox
        </a>
      </div>
      <p style="color: #334155; font-size: 14px;">
        Salam Hangat,<br/>
        Tim Intervox
      </p>
    </div>
  `;
}

export function getAdminNewUserNotificationTemplate(
  adminName: string,
  newUserName: string,
  newUserEmail: string,
  dashboardUrl: string,
) {
  const safeAdmin = escapeHtml(adminName);
  const safeName = escapeHtml(newUserName);
  const safeEmail = escapeHtml(newUserEmail);
  const safeUrl = escapeHtml(sanitizeHttpUrl(dashboardUrl));
  return `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 10px;">
      <h2 style="color: #4f46e5;">Pendaftaran Pengguna Baru</h2>
      <p style="color: #334155; line-height: 1.6;">
        Halo ${safeAdmin}, ada mahasiswa baru yang mendaftar dan menunggu verifikasi Anda:
      </p>
      <ul style="color: #334155; line-height: 1.6; background-color: #f8fafc; padding: 20px 40px; border-radius: 8px;">
        <li><strong>Nama:</strong> ${safeName}</li>
        <li><strong>Email:</strong> ${safeEmail}</li>
      </ul>
      <div style="text-align: center; margin: 30px 0;">
        <a href="${safeUrl}" style="background-color: #4f46e5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
          Verifikasi Sekarang
        </a>
      </div>
    </div>
  `;
}

export function getInterviewAnalysisReadyEmailTemplate(params: {
  candidateName: string;
  roleTarget: string;
  overallScore: number;
  scores: {
    communication: number;
    technical: number;
    problemSolving: number;
    cultureFit: number;
    expression: number;
  };
  overallFeedback: string;
  reportUrl: string;
}) {
  const safeName = escapeHtml(params.candidateName);
  const safeRole = escapeHtml(params.roleTarget);
  const safeFeedback = escapeHtml(params.overallFeedback);
  const safeUrl = escapeHtml(sanitizeHttpUrl(params.reportUrl));

  const rows = [
    { label: 'Komunikasi', score: params.scores.communication },
    { label: 'Kemampuan Teknis', score: params.scores.technical },
    { label: 'Pemecahan Masalah', score: params.scores.problemSolving },
    { label: 'Culture Fit', score: params.scores.cultureFit },
    { label: 'Ekspresi Wajah', score: params.scores.expression },
  ];

  const rowsHtml = rows
    .map(
      (r) => `
        <tr>
          <td style="padding: 8px 12px; border-bottom: 1px solid #E6E4DF; color: #5B616E; font-size: 13px;">${r.label}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #E6E4DF; color: #111318; font-weight: 700; text-align: right; font-size: 13px;">${Math.round(r.score)} / 100</td>
        </tr>`,
    )
    .join('');

  return `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background-color: #FAF9F7; color: #111318;">
      <div style="background-color: #FFFFFF; border: 1px solid #E6E4DF; border-radius: 14px; padding: 28px;">
        <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #1D4ED8;">
          Evaluasi Wawancara Selesai
        </p>
        <h2 style="margin: 0 0 12px 0; font-size: 20px; color: #111318;">
          Hasil Analisis Intervox Anda Sudah Keluar
        </h2>
        <p style="margin: 0 0 20px 0; font-size: 14px; color: #5B616E; line-height: 1.6;">
          Halo <strong style="color: #111318;">${safeName}</strong>, hasil evaluasi AI untuk simulasi posisi <strong style="color: #111318;">${safeRole}</strong> telah selesai diproses.
        </p>

        <div style="background-color: #EFF4FF; border: 1px solid #DBEAFE; border-radius: 10px; padding: 16px; margin-bottom: 20px;">
          <p style="margin: 0; font-size: 12px; color: #1E40AF; font-weight: 600;">Skor Keseluruhan Sistem</p>
          <p style="margin: 4px 0 0 0; font-size: 28px; font-weight: 700; color: #1D4ED8;">${Math.round(params.overallScore)} / 100</p>
        </div>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        ${
          safeFeedback
            ? `<div style="background-color: #FAF9F7; border: 1px solid #E6E4DF; border-radius: 10px; padding: 14px; margin-bottom: 20px;">
                <p style="margin: 0 0 6px 0; font-size: 12px; font-weight: 700; color: #111318;">Ringkasan Umpan Balik</p>
                <p style="margin: 0; font-size: 13px; color: #5B616E; line-height: 1.6;">${safeFeedback}</p>
              </div>`
            : ''
        }

        <p style="margin: 0 0 20px 0; font-size: 13px; color: #5B616E; line-height: 1.5;">
          Laporan saat ini siap ditinjau dan akan diterbitkan sepenuhnya kepada mahasiswa setelah proses validasi dosen pembimbing selesai.
        </p>

        <div style="text-align: center;">
          <a href="${safeUrl}" style="background-color: #1D4ED8; color: #FFFFFF; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; display: inline-block;">
            Buka Laporan Wawancara
          </a>
        </div>
      </div>
      <p style="margin: 16px 0 0 0; font-size: 12px; color: #848B98; text-align: center;">
        Intervox · Platform Simulasi &amp; Evaluasi Wawancara Kerja AI
      </p>
    </div>
  `;
}

export function getReportValidatedEmailTemplate(params: {
  candidateName: string;
  roleTarget: string;
  systemScore: number;
  lecturerScore: number;
  expertFeedback?: string;
  reportUrl: string;
}) {
  const safeName = escapeHtml(params.candidateName);
  const safeRole = escapeHtml(params.roleTarget);
  const safeNotes = params.expertFeedback ? escapeHtml(params.expertFeedback) : '';
  const safeUrl = escapeHtml(sanitizeHttpUrl(params.reportUrl));

  return `
    <div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background-color: #FAF9F7; color: #111318;">
      <div style="background-color: #FFFFFF; border: 1px solid #E6E4DF; border-radius: 14px; padding: 28px;">
        <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #059669;">
          Laporan Divalidasi &amp; Diterbitkan
        </p>
        <h2 style="margin: 0 0 12px 0; font-size: 20px; color: #111318;">
          Laporan Wawancara Anda Telah Disetujui Dosen
        </h2>
        <p style="margin: 0 0 20px 0; font-size: 14px; color: #5B616E; line-height: 1.6;">
          Halo <strong style="color: #111318;">${safeName}</strong>, dosen pembimbing telah memvalidasi dan menerbitkan laporan akhir wawancara Anda untuk posisi <strong style="color: #111318;">${safeRole}</strong>.
        </p>

        <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
          <tbody>
            <tr>
              <td style="padding: 10px 12px; border: 1px solid #E6E4DF; font-size: 13px; color: #5B616E;">Skor Rata-rata Sistem AI</td>
              <td style="padding: 10px 12px; border: 1px solid #E6E4DF; font-size: 14px; font-weight: 700; text-align: right; color: #111318;">${params.systemScore.toFixed(1)}</td>
            </tr>
            <tr>
              <td style="padding: 10px 12px; border: 1px solid #E6E4DF; font-size: 13px; color: #5B616E;">Skor Rata-rata Dosen</td>
              <td style="padding: 10px 12px; border: 1px solid #E6E4DF; font-size: 14px; font-weight: 700; text-align: right; color: #1D4ED8;">${params.lecturerScore.toFixed(1)}</td>
            </tr>
          </tbody>
        </table>

        ${
          safeNotes
            ? `<div style="background-color: #FAF9F7; border: 1px solid #E6E4DF; border-radius: 10px; padding: 14px; margin-bottom: 20px;">
                <p style="margin: 0 0 6px 0; font-size: 12px; font-weight: 700; color: #111318;">Catatan Dosen Pembimbing</p>
                <p style="margin: 0; font-size: 13px; color: #5B616E; line-height: 1.6;">${safeNotes}</p>
              </div>`
            : ''
        }

        <div style="text-align: center;">
          <a href="${safeUrl}" style="background-color: #1D4ED8; color: #FFFFFF; padding: 12px 24px; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 14px; display: inline-block;">
            Lihat &amp; Unduh Laporan Lengkap
          </a>
        </div>
      </div>
      <p style="margin: 16px 0 0 0; font-size: 12px; color: #848B98; text-align: center;">
        Intervox · Platform Simulasi &amp; Evaluasi Wawancara Kerja AI
      </p>
    </div>
  `;
}
