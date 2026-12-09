'use server';

import {
  sendEmail,
  getWelcomeAndVerificationEmailTemplate,
  getAdminNewUserNotificationTemplate,
  getAccountApprovedEmailTemplate,
} from '@/lib/email-service';
import { checkRateLimit, verifyBearerUser } from '@/lib/server-auth';

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidHttpUrl(raw?: string): raw is string {
  if (!raw) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function getBaseUrl(): string {
  const candidates = [
    process.env.NEXT_PUBLIC_SITE_URL?.trim(),
    process.env.APP_URL?.trim(),
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : undefined,
  ];

  for (const candidate of candidates) {
    if (isValidHttpUrl(candidate)) {
      return candidate.replace(/\/+$/, '');
    }
  }
  return 'http://localhost:3000';
}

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
    const dashboardUrl = `${getBaseUrl()}/admin/users`;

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
  const loginUrl = `${getBaseUrl()}/auth`;

  return sendEmail({
    to: targetUser.email,
    subject: 'Akun Intervox Diverifikasi!',
    html: getAccountApprovedEmailTemplate(safeName, loginUrl),
  });
}
