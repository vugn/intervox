'use server';

import {
  sendEmail,
  getAppBaseUrl,
  getWelcomeAndVerificationEmailTemplate,
  getAdminNewUserNotificationTemplate,
  getAccountApprovedEmailTemplate,
  getReportValidatedEmailTemplate,
} from '@/lib/email-service';
import { checkRateLimit, verifyBearerUser } from '@/lib/server-auth';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function notifyNewRegistration(accessToken: string, userName?: string) {
  const auth = await verifyBearerUser(`Bearer ${accessToken}`);
  if (!auth.ok) {
    return { success: false, error: 'Unauthorized' };
  }

  const limit = checkRateLimit(`email:reg:${auth.authUser.id}`, 2, 10 * 60 * 1000);
  if (!limit.allowed) {
    return { success: false, error: 'Rate limit exceeded' };
  }

  const targetEmail = auth.authUser.email?.trim();
  if (!targetEmail) {
    return { success: false, error: 'User email not available' };
  }

  const safeName =
    userName?.trim().slice(0, 120) ||
    (typeof auth.authUser.user_metadata?.full_name === 'string'
      ? auth.authUser.user_metadata.full_name.trim().slice(0, 120)
      : '') ||
    targetEmail.split('@')[0];

  await sendEmail({
    to: targetEmail,
    subject: 'Selamat Datang di Intervox - Menunggu Verifikasi',
    html: getWelcomeAndVerificationEmailTemplate(safeName),
  });

  try {
    const adminEmail = process.env.RESEND_ADMIN_EMAIL?.trim() || 'gustiranda3014@gmail.com';
    const dashboardUrl = `${getAppBaseUrl()}/admin/users`;

    await sendEmail({
      to: adminEmail,
      subject: 'Pendaftaran Pengguna Baru - Perlu Verifikasi',
      html: getAdminNewUserNotificationTemplate('Admin', safeName, targetEmail, dashboardUrl),
    });
  } catch (error) {
    console.error('Failed to notify admins:', error);
  }

  return { success: true };
}

export async function notifyAccountApproved(accessToken: string, targetUserId: string) {
  const auth = await verifyBearerUser(`Bearer ${accessToken}`);
  if (!auth.ok) {
    return { success: false, error: 'Unauthorized' };
  }

  if (auth.profile?.role !== 'administrator') {
    return { success: false, error: 'Forbidden' };
  }

  if (!UUID_PATTERN.test(targetUserId?.trim() || '')) {
    return { success: false, error: 'Invalid user ID' };
  }

  const limit = checkRateLimit(`email:approve:${auth.authUser.id}`, 30, 10 * 60 * 1000);
  if (!limit.allowed) {
    return { success: false, error: 'Rate limit exceeded' };
  }

  const { data: targetUser, error } = await auth.supabase
    .from('users')
    .select('full_name, email')
    .eq('id', targetUserId.trim())
    .maybeSingle();

  if (error || !targetUser?.email) {
    return { success: false, error: 'User not found' };
  }

  const safeName = targetUser.full_name?.trim() || targetUser.email.split('@')[0];
  const loginUrl = `${getAppBaseUrl()}/auth`;

  return sendEmail({
    to: targetUser.email,
    subject: 'Akun Intervox Diverifikasi!',
    html: getAccountApprovedEmailTemplate(safeName, loginUrl),
  });
}

export async function notifyReportValidated(accessToken: string, sessionId: string) {
  const auth = await verifyBearerUser(`Bearer ${accessToken}`);
  if (!auth.ok) {
    return { success: false, error: 'Unauthorized' };
  }

  if (!['lecturer', 'administrator'].includes(auth.profile?.role || '')) {
    return { success: false, error: 'Forbidden' };
  }

  const cleanSessionId = sessionId?.trim() || '';
  if (!UUID_PATTERN.test(cleanSessionId)) {
    return { success: false, error: 'Invalid session ID' };
  }

  const limit = checkRateLimit(`email:validated:${cleanSessionId}`, 2, 10 * 60 * 1000);
  if (!limit.allowed) {
    return { success: false, error: 'Rate limit exceeded' };
  }

  const { data: sessionRow, error: sessionErr } = await auth.supabase
    .from('interview_sessions')
    .select('id, user_id, candidate_name, candidate_email, role_target, score, expert_scores, expert_feedback')
    .eq('id', cleanSessionId)
    .maybeSingle();

  if (sessionErr || !sessionRow) {
    return { success: false, error: 'Session not found' };
  }

  let recipientEmail = sessionRow.candidate_email?.trim() || '';
  let candidateName = sessionRow.candidate_name?.trim() || '';

  if ((!recipientEmail || !candidateName) && sessionRow.user_id) {
    const { data: userRow } = await auth.supabase
      .from('users')
      .select('email, full_name')
      .eq('id', sessionRow.user_id)
      .maybeSingle();
    if (!recipientEmail && userRow?.email) recipientEmail = userRow.email.trim();
    if (!candidateName && userRow?.full_name) candidateName = userRow.full_name.trim();
  }

  if (!recipientEmail) {
    return { success: false, error: 'Candidate email not available' };
  }

  const safeName = candidateName || recipientEmail.split('@')[0];
  const expertScoreValues = Object.values((sessionRow.expert_scores as Record<string, unknown>) || {})
    .map((v) => Number(v))
    .filter((v) => Number.isFinite(v));
  const lecturerScore =
    expertScoreValues.length > 0
      ? expertScoreValues.reduce((a, b) => a + b, 0) / expertScoreValues.length
      : Number(sessionRow.score || 0);
  const systemScore = Number(sessionRow.score || 0);
  const reportUrl = `${getAppBaseUrl()}/dashboard/report/${cleanSessionId}`;

  return sendEmail({
    to: recipientEmail,
    subject: `Laporan Wawancara ${sessionRow.role_target || 'Anda'} Telah Divalidasi`,
    html: getReportValidatedEmailTemplate({
      candidateName: safeName,
      roleTarget: sessionRow.role_target || 'Wawancara AI',
      systemScore,
      lecturerScore,
      expertFeedback: sessionRow.expert_feedback || '',
      reportUrl,
    }),
  });
}
