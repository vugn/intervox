import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';

export interface ServerUserProfile {
  id: string;
  auth_id: string | null;
  email: string | null;
  full_name: string | null;
  role: string;
  account_status: string;
}

export type VerifyBearerResult =
  | {
      ok: true;
      token: string;
      authUser: User;
      profile: ServerUserProfile | null;
      supabase: SupabaseClient;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

const rateLimitStore = new Map<string, number[]>();
const MAX_RATE_LIMIT_KEYS = 2000;

/**
 * Verifies a Supabase Bearer JWT using the per-request Authorization header
 * so all DB queries run strictly under the caller's RLS permissions.
 */
export async function verifyBearerUser(
  authHeader: string | null | undefined,
): Promise<VerifyBearerResult> {
  const match = authHeader?.trim().match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();

  if (!token) {
    return { ok: false, status: 401, error: 'Unauthorized: missing access token' };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return { ok: false, status: 500, error: 'Supabase server config missing' };
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: userData, error: authError } = await supabase.auth.getUser(token);
  if (authError || !userData?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired session' };
  }

  const { data: profile, error: profileError } = await supabase
    .from('users')
    .select('id, auth_id, email, full_name, role, account_status')
    .eq('auth_id', userData.user.id)
    .maybeSingle();

  if (profileError) {
    console.error('verifyBearerUser profile query error:', profileError.message);
    return { ok: false, status: 500, error: 'Failed to load user profile' };
  }

  return {
    ok: true,
    token,
    authUser: userData.user,
    profile: (profile as ServerUserProfile | null) ?? null,
    supabase,
  };
}

/**
 * In-memory sliding-window rate limiter with bounded key storage.
 */
export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (rateLimitStore.size >= MAX_RATE_LIMIT_KEYS) {
    for (const [entryKey, timestamps] of rateLimitStore.entries()) {
      const active = timestamps.filter((t) => t > cutoff);
      if (active.length === 0) {
        rateLimitStore.delete(entryKey);
      } else {
        rateLimitStore.set(entryKey, active);
      }
      if (rateLimitStore.size < MAX_RATE_LIMIT_KEYS) {
        break;
      }
    }
    if (rateLimitStore.size >= MAX_RATE_LIMIT_KEYS) {
      const oldestKey = rateLimitStore.keys().next().value;
      if (oldestKey !== undefined) {
        rateLimitStore.delete(oldestKey);
      }
    }
  }

  const existing = (rateLimitStore.get(key) || []).filter((t) => t > cutoff);

  if (existing.length >= maxRequests) {
    const oldestRelevant = existing[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldestRelevant + windowMs - now) / 1000));
    rateLimitStore.set(key, existing);
    return { allowed: false, retryAfterSec };
  }

  existing.push(now);
  rateLimitStore.set(key, existing);
  return { allowed: true, retryAfterSec: 0 };
}
