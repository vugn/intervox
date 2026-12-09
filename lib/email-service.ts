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
