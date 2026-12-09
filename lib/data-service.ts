import { supabase } from "@/lib/supabase";

// ─── Types ───────────────────────────────────────────────────────────────────

export type CategoryItem = {
  id: string;
  categoryName: string;
  description?: string;
  moduleType?: string;
  difficultyLevel?: string;
  isActive?: boolean;
};

export type QuestionItem = {
  id: string;
  categoryId?: string;
  questionText?: string;
  idealKeywords?: string;
  difficultyLevel?: string;
};

export type ScoringCriteriaItem = {
  id: string;
  criteriaName: string;
  weightScore: number;
  idealKeywords?: string;
  description?: string;
  isActive?: boolean;
};

export type LecturerItem = {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  department?: string;
  faculty?: string;
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Convert snake_case DB row to camelCase app object */
function toCamel(row: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    const camelKey = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    result[camelKey] = value;
  }
  return result;
}

/** Convert camelCase app object to snake_case for DB */
function toSnake(obj: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value === undefined) continue;
    const snakeKey = key.replace(/([A-Z])/g, "_$1").toLowerCase();
    result[snakeKey] = value;
  }
  return result;
}

// ─── Users ───────────────────────────────────────────────────────────────────

export async function getUserByUid(uid: string) {
  const { data: user, error } = await supabase
    .from("users")
    .select("*, student_profiles(*)")
    .eq("auth_id", uid)
    .maybeSingle();

  if (error || !user) return null;

  const profile = Array.isArray(user.student_profiles)
    ? user.student_profiles[0]
    : user.student_profiles;

  return {
    uid: user.auth_id,
    id: user.id,
    email: user.email,
    displayName: user.full_name,
    fullName: user.full_name,
    role: user.role,
    accountStatus: user.account_status,
    phone: user.phone,
    department: user.department,
    faculty: user.faculty,
    photoURL: user.photo_url,
    // Profile fields
    npm: profile?.npm,
    university: profile?.university,
    major: profile?.major,
    graduationYear: profile?.graduation_year,
    targetIndustry: profile?.target_industry,
    bio: profile?.bio,
    cvPath: profile?.cv_url,
    cvUrl: profile?.cv_url,
    gpa: profile?.gpa,
    skills: profile?.skills,
    linkedinUrl: profile?.linkedin_url,
    githubUrl: profile?.github_url,
  };
}

export async function upsertUser(uid: string, data: Record<string, unknown>) {
  // 1. Upsert user record
  const { data: existing } = await supabase
    .from("users")
    .select("id, account_status, role")
    .eq("auth_id", uid)
    .maybeSingle();

  const userPayload: Record<string, any> = {
    auth_id: uid,
    email: data.email as string,
    full_name: (data.displayName ?? data.fullName ?? "") as string,
    // Keep the existing role. Callers such as the profile form don't send a
    // role, so defaulting to "student" here would demote lecturers/admins.
    role: ((existing as any)?.role ?? data.role ?? "student") as string,
    account_status: (existing as any)?.account_status || data.accountStatus || "pending",
    phone: data.phone as string | undefined,
    department: data.department as string | undefined,
    faculty: data.faculty as string | undefined,
    photo_url: data.photoURL as string | undefined,
    updated_at: new Date().toISOString(),
  };

  let userId: string;

  if (existing) {
    userId = existing.id;
    const { error: updateError } = await supabase
      .from("users")
      .update(userPayload)
      .eq("id", userId);

    if (updateError) {
      console.error("Error updating user:", updateError.message, updateError.details, updateError.code);
      throw new Error(updateError.message || "Failed to update user record");
    }
  } else {
    const { data: newUser, error } = await supabase
      .from("users")
      .insert({ ...userPayload, created_at: new Date().toISOString() })
      .select("id")
      .single();

    if (error || !newUser) {
      console.error("Error creating user:", error?.message, error?.details, error?.code, error);
      throw new Error(error?.message || "Failed to create user record");
    }
    userId = newUser.id;
  }

  // 2. Upsert student profile if there's profile data
  const hasProfileData = [
    "npm", "university", "major", "graduationYear", "targetIndustry",
    "bio", "cvPath", "cvUrl", "gpa", "skills", "linkedinUrl", "githubUrl",
  ].some((key) => data[key] !== undefined);

  if (hasProfileData) {
    const profilePayload = {
      user_id: userId,
      npm: data.npm as string | undefined,
      university: data.university as string | undefined,
      major: data.major as string | undefined,
      graduation_year: data.graduationYear as string | undefined,
      target_industry: data.targetIndustry as string | undefined,
      bio: data.bio as string | undefined,
      cv_url: (data.cvPath ?? data.cvUrl) as string | undefined,
      gpa: data.gpa as number | undefined,
      skills: data.skills as string | undefined,
      linkedin_url: data.linkedinUrl as string | undefined,
      github_url: data.githubUrl as string | undefined,
      updated_at: new Date().toISOString(),
    };

    const { data: existingProfile } = await supabase
      .from("student_profiles")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle();

    const { error: profileError } = existingProfile
      ? await supabase
          .from("student_profiles")
          .update(profilePayload)
          .eq("user_id", userId)
      : await supabase
          .from("student_profiles")
          .insert({ ...profilePayload, created_at: new Date().toISOString() });

    if (profileError) {
      console.error("Error saving student profile:", profileError.message, profileError.details, profileError.code);
      throw new Error(profileError.message || "Failed to save student profile");
    }
  }
}

export async function getInternalUserId(authUid: string): Promise<string | null> {
  const { data } = await supabase
    .from("users")
    .select("id")
    .eq("auth_id", authUid)
    .maybeSingle();
  return data?.id ?? null;
}

/**
 * Accepts either a Supabase auth uid or an internal users.id and returns the
 * internal users.id, or null when the row doesn't exist. Use this before
 * writing any column that has a foreign key to users(id).
 */
export async function resolveUserId(id: string): Promise<string | null> {
  const internalId = await getInternalUserId(id);
  if (internalId) return internalId;

  const { data } = await supabase
    .from("users")
    .select("id")
    .eq("id", id)
    .maybeSingle();

  return data?.id ?? null;
}

export async function listAllUsers() {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) {
    console.error("Error fetching all users:", error);
    return [];
  }

  return data.map((u) => ({
    id: u.id,
    authId: u.auth_id,
    email: u.email,
    fullName: u.full_name,
    role: u.role,
    accountStatus: u.account_status || 'pending',
    createdAt: u.created_at,
  }));
}

export async function updateUserAccountStatus(userId: string, status: 'pending' | 'approved' | 'rejected') {
  const { error } = await supabase
    .from("users")
    .update({ account_status: status, updated_at: new Date().toISOString() })
    .eq("id", userId);

  if (error) {
    console.error("Error updating account status:", error);
    throw error;
  }
}

export async function updateUserRole(userId: string, role: string) {
  const { error } = await supabase
    .from("users")
    .update({ role, updated_at: new Date().toISOString() })
    .eq("id", userId);

  if (error) {
    console.error("Error updating user role:", error);
    throw error;
  }
}

// ─── System Settings ─────────────────────────────────────────────────────────

export async function getSystemSettings(key: string) {
  const { data, error } = await supabase
    .from("system_settings")
    .select("setting_value")
    .eq("setting_key", key)
    .maybeSingle();

  if (error || !data) return null;
  return data.setting_value;
}

export async function updateSystemSettings(key: string, value: any, userId?: string) {
  // updated_by has a foreign key to users(id), so accept either id form.
  const updatedBy = userId ? await resolveUserId(userId) : null;

  const { error } = await supabase
    .from("system_settings")
    .upsert({ 
      setting_key: key, 
      setting_value: value, 
      updated_at: new Date().toISOString(),
      updated_by: updatedBy 
    }, { onConflict: 'setting_key' });

  if (error) {
    // Log the fields individually — a PostgrestError serialises to "{}" in the
    // Next.js console overlay, which hides the actual reason.
    console.error(
      "Error updating system settings:",
      error.message,
      error.code,
      error.details,
      error.hint,
    );
    throw new Error(error.message || "Failed to update system settings");
  }
}

// ─── Sessions ────────────────────────────────────────────────────────────────

export async function createSession(data: Record<string, unknown>) {
  const authUid = data.userId as string;
  let internalId = await getInternalUserId(authUid);
  
  // Auto-create user record if not found (safety net for first login after email confirm)
  if (!internalId) {
    const { data: authData } = await supabase.auth.getUser();
    if (authData?.user) {
      await upsertUser(authData.user.id, {
        email: authData.user.email,
        displayName: authData.user.user_metadata?.full_name || authData.user.email?.split('@')[0] || '',
        role: 'student',
      });
      internalId = await getInternalUserId(authUid);
    }
  }

  if (!internalId) throw new Error("User not found. Please log out and log in again.");

  const payload = {
    user_id: internalId,
    category_id: (data.categoryId || data.moduleCategory || null) as string | null,
    module_type: (data.moduleType ?? data.interviewType ?? null) as string | null,
    role_target: (data.jobRole ?? null) as string | null,
    company: (data.company ?? null) as string | null,
    language: (data.language ?? null) as string | null,
    personality: (data.personality ?? null) as string | null,
    difficulty: (data.difficulty ?? null) as string | null,
    status: (data.status ?? "in-progress") as string,
    score: (data.score ?? null) as number | null,
    start_time: (data.startedAt ?? new Date().toISOString()) as string,
    end_time: (data.completedAt ?? null) as string | null,
    transcript: (data.transcript ?? []) as unknown,
    analysis: (data.analysis ?? null) as unknown,
    self_assessment: (data.selfAssessment ?? null) as unknown,
    candidate_name: (data.candidateName ?? null) as string | null,
    candidate_email: (data.candidateEmail ?? null) as string | null,
    job_description: (data.jobDescription ?? null) as string | null,
    focus_areas: (data.focusAreas ?? null) as string | null,
    cv_url: (data.cvUrl ?? null) as string | null,
    education: (data.education ?? null) as string | null,
    years_experience: (data.yearsExperience ?? null) as string | null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data: session, error } = await supabase
    .from("interview_sessions")
    .insert(payload)
    .select("id")
    .single();

  if (error) throw error;
  return session.id;
}

export async function updateSession(
  sessionId: string,
  data: Record<string, unknown>,
) {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (data.status !== undefined) payload.status = data.status;
  if (data.score !== undefined) payload.score = data.score;
  if (data.transcript !== undefined) payload.transcript = data.transcript;
  if (data.analysis !== undefined) payload.analysis = data.analysis;
  if (data.selfAssessment !== undefined) payload.self_assessment = data.selfAssessment;
  if (data.completedAt !== undefined) payload.end_time = data.completedAt;
  if (data.expressionData !== undefined) payload.expression_data = data.expressionData;
  if (data.isVerifiedByExpert !== undefined) payload.is_verified_by_expert = data.isVerifiedByExpert;
  if (data.expertFeedback !== undefined) payload.expert_feedback = data.expertFeedback;
  if (data.expertScores !== undefined) payload.expert_scores = data.expertScores;
  // expert_id has a foreign key to users(id), so accept either id form.
  if (data.expertId !== undefined) {
    payload.expert_id = data.expertId
      ? await resolveUserId(data.expertId as string)
      : null;
  }
  if (data.starAnalysis !== undefined) payload.star_analysis = data.starAnalysis;

  const { error } = await supabase
    .from("interview_sessions")
    .update(payload)
    .eq("id", sessionId);

  if (error) {
    console.error("updateSession error:", error.message, error.code, error.details);
    throw new Error(`Failed to update session: ${error.message}`);
  }
}

export async function getSessionById(sessionId: string) {
  const { data: session, error } = await supabase
    .from("interview_sessions")
    .select("*")
    .eq("id", sessionId)
    .maybeSingle();

  if (error || !session) return null;

  return {
    id: session.id,
    userId: session.user_id,
    categoryId: session.category_id,
    moduleType: session.module_type,
    jobRole: session.role_target,
    roleTarget: session.role_target,
    company: session.company,
    language: session.language,
    personality: session.personality,
    difficulty: session.difficulty,
    status: session.status,
    score: session.score,
    totalScore: session.score,
    startedAt: session.start_time,
    completedAt: session.end_time,
    startTime: session.start_time,
    endTime: session.end_time,
    transcript: session.transcript,
    analysis: session.analysis,
    selfAssessment: session.self_assessment,
    expressionData: session.expression_data,
    starAnalysis: session.star_analysis,
    isVerifiedByExpert: session.is_verified_by_expert,
    expertFeedback: session.expert_feedback,
    expertScores: session.expert_scores,
    expertId: session.expert_id,
    candidateName: session.candidate_name,
    candidateEmail: session.candidate_email,
    jobDescription: session.job_description,
    focusAreas: session.focus_areas,
    cvUrl: session.cv_url,
    education: session.education,
    yearsExperience: session.years_experience,
    createdAt: session.created_at,
    updatedAt: session.updated_at,
  };
}

export async function listSessionsByUser(userId: string) {
  // userId here is auth UID — need internal id
  const internalId = await getInternalUserId(userId);
  if (!internalId) return [];

  const { data, error } = await supabase
    .from("interview_sessions")
    .select("*")
    .eq("user_id", internalId)
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return data.map((session) => ({
    id: session.id,
    userId: session.user_id,
    categoryId: session.category_id,
    moduleType: session.module_type,
    jobRole: session.role_target,
    roleTarget: session.role_target,
    language: session.language,
    difficulty: session.difficulty,
    status: session.status,
    score: session.score,
    totalScore: session.score,
    candidateName: session.candidate_name,
    createdAt: session.created_at,
    completedAt: session.end_time,
    analysis: session.analysis,
    transcript: session.transcript,
    expertScores: session.expert_scores,
  }));
}

export async function listAllSessions() {
  const { data, error } = await supabase
    .from("interview_sessions")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return data.map((session) => ({
    id: session.id,
    userId: session.user_id,
    categoryId: session.category_id,
    moduleType: session.module_type,
    jobRole: session.role_target,
    roleTarget: session.role_target,
    language: session.language,
    difficulty: session.difficulty,
    status: session.status,
    score: session.score,
    totalScore: session.score,
    candidateName: session.candidate_name,
    createdAt: session.created_at,
    completedAt: session.end_time,
    analysis: session.analysis,
    transcript: session.transcript,
    expertScores: session.expert_scores,
  }));
}

// ─── Categories ──────────────────────────────────────────────────────────────

export async function listCategories(): Promise<CategoryItem[]> {
  // Sorted by name so the dropdown selection stays stable. Sorting by
  // created_at meant the auto-selected category changed every time a new
  // category row appeared.
  const { data, error } = await supabase
    .from("interview_categories")
    .select("*")
    .order("category_name", { ascending: true });

  if (error || !data) return [];

  return data.map((row) => ({
    id: row.id,
    categoryName: row.category_name,
    description: row.description,
    moduleType: row.module_type,
    difficultyLevel: row.difficulty_level,
    isActive: row.is_active,
  }));
}

export async function createCategory(input: Omit<CategoryItem, "id">) {
  // Reuse an existing category with the same name instead of creating a
  // duplicate. Without this the lecturer page kept spawning extra rows, and the
  // dropdown ended up pointing at an empty duplicate while the questions sat
  // under the original category.
  const { data: existing } = await supabase
    .from("interview_categories")
    .select("*")
    .ilike("category_name", input.categoryName.trim())
    .limit(1)
    .maybeSingle();

  if (existing) {
    return {
      id: existing.id,
      categoryName: existing.category_name,
      description: existing.description,
      moduleType: existing.module_type,
      difficultyLevel: existing.difficulty_level,
      isActive: existing.is_active,
    } as CategoryItem;
  }

  const { data, error } = await supabase
    .from("interview_categories")
    .insert({
      category_name: input.categoryName.trim(),
      description: input.description,
      module_type: input.moduleType,
      difficulty_level: input.difficultyLevel,
      is_active: input.isActive ?? true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    categoryName: data.category_name,
    description: data.description,
    moduleType: data.module_type,
    difficultyLevel: data.difficulty_level,
    isActive: data.is_active,
  } as CategoryItem;
}

export async function updateCategory(id: string, input: Partial<CategoryItem>) {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.categoryName !== undefined) payload.category_name = input.categoryName;
  if (input.description !== undefined) payload.description = input.description;
  if (input.moduleType !== undefined) payload.module_type = input.moduleType;
  if (input.difficultyLevel !== undefined) payload.difficulty_level = input.difficultyLevel;
  if (input.isActive !== undefined) payload.is_active = input.isActive;

  const { data, error } = await supabase
    .from("interview_categories")
    .update(payload)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;

  return {
    id: data.id,
    categoryName: data.category_name,
    description: data.description,
    moduleType: data.module_type,
    difficultyLevel: data.difficulty_level,
    isActive: data.is_active,
  } as CategoryItem;
}

// ─── Questions ───────────────────────────────────────────────────────────────

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function listQuestionsByCategory(categoryId: string) {
  // A placeholder id such as "default-0" is not a UUID: Postgres rejects the
  // query and the empty result used to look like "there are no questions".
  if (!UUID_PATTERN.test(categoryId)) {
    console.warn(
      `listQuestionsByCategory: "${categoryId}" bukan UUID kategori yang valid, query dilewati.`,
    );
    return [];
  }

  const { data, error } = await supabase
    .from("question_banks")
    .select("*")
    .eq("category_id", categoryId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error(
      "listQuestionsByCategory error:",
      error.message,
      error.code,
      error.details,
    );
    return [];
  }

  if (!data) return [];

  return data.map((row) => ({
    id: row.id,
    categoryId: row.category_id,
    questionText: row.question_text,
    idealKeywords: row.ideal_keywords,
    difficultyLevel: row.difficulty_level,
  }));
}

export async function createQuestion(input: {
  categoryId: string;
  questionText: string;
  idealKeywords?: string;
  difficultyLevel?: string;
  createdBy?: string;
}) {
  // question_banks.created_by references users.id (the internal PK), but callers
  // hand over the Supabase auth uid. Resolve it, and fall back to NULL rather
  // than letting the insert fail on a foreign key violation.
  let createdById: string | null = null;
  if (input.createdBy) {
    createdById = await resolveUserId(input.createdBy);
  }

  const { data, error } = await supabase
    .from("question_banks")
    .insert({
      category_id: input.categoryId,
      question_text: input.questionText,
      ideal_keywords: input.idealKeywords,
      difficulty_level: input.difficultyLevel,
      created_by: createdById,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw error;
  return {
    id: data.id,
    categoryId: data.category_id,
    questionText: data.question_text,
    idealKeywords: data.ideal_keywords,
    difficultyLevel: data.difficulty_level,
  };
}

// ─── Scoring Criteria ────────────────────────────────────────────────────────

export async function listScoringCriteria() {
  const { data, error } = await supabase
    .from("scoring_criteria")
    .select("*")
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return data.map((row) => ({
    id: row.id,
    criteriaName: row.criteria_name,
    weightScore: row.weight_score,
    idealKeywords: row.ideal_keywords,
    description: row.description,
    isActive: row.is_active,
  }));
}

export async function createScoringCriteria(input: Omit<ScoringCriteriaItem, "id">) {
  const { data, error } = await supabase
    .from("scoring_criteria")
    .insert({
      criteria_name: input.criteriaName,
      description: input.description,
      weight_score: input.weightScore,
      ideal_keywords: input.idealKeywords,
      is_active: input.isActive ?? true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw error;
  return {
    id: data.id,
    criteriaName: data.criteria_name,
    weightScore: data.weight_score,
    idealKeywords: data.ideal_keywords,
    description: data.description,
    isActive: data.is_active,
  };
}

// ─── Lecturers ───────────────────────────────────────────────────────────────

export async function listLecturers(): Promise<LecturerItem[]> {
  const { data, error } = await supabase
    .from("users")
    .select("*")
    .eq("role", "lecturer")
    .order("created_at", { ascending: false });

  if (error || !data) return [];

  return data.map((row) => ({
    id: row.id,
    fullName: row.full_name || "-",
    email: row.email || "-",
    phone: row.phone,
    department: row.department,
    faculty: row.faculty,
  }));
}

export async function createLecturer(input: Omit<LecturerItem, "id">) {
  const { data, error } = await supabase
    .from("users")
    .insert({
      email: input.email,
      full_name: input.fullName,
      role: "lecturer",
      phone: input.phone,
      department: input.department,
      faculty: input.faculty,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (error) throw error;
  return {
    id: data.id,
    fullName: data.full_name,
    email: data.email,
    phone: data.phone,
    department: data.department,
    faculty: data.faculty,
  } as LecturerItem;
}

// ─── Conversation Logs ──────────────────────────────────────────────────────

export async function getConversationBySession(sessionId: string) {
  const { data, error } = await supabase
    .from("conversation_logs")
    .select("*")
    .eq("session_id", sessionId)
    .order("timestamp", { ascending: true });

  if (data && data.length > 0) {
    return data.map((row) => ({
      id: row.id,
      sessionId: row.session_id,
      questionText: row.question_text,
      userAnswer: row.user_answer,
      answerType: row.answer_type,
      timestamp: row.timestamp,
    }));
  }

  // Fallback: read from session transcript
  const session = await getSessionById(sessionId);
  const transcript = Array.isArray((session as any)?.transcript)
    ? ((session as any).transcript as Array<any>)
    : [];
  return transcript.map((entry, index) => ({
    id: `tr-${index}`,
    questionText: entry.role === "ai" ? entry.text : "",
    userAnswer: entry.role === "user" ? entry.text : "",
    answerType: "transcript",
    timestamp: entry.timestamp ?? index,
  }));
}

export async function saveConversationLogs(
  sessionId: string,
  transcript: Array<{
    role: string;
    text: string;
    timestamp?: number | string;
  }>,
) {
  const logs = transcript
    .map((entry, index) => ({
      session_id: sessionId,
      question_text: entry.role === "ai" ? entry.text : "",
      user_answer: entry.role === "user" ? entry.text : "",
      answer_type: entry.role,
      timestamp: new Date(
        typeof entry.timestamp === "number" ? entry.timestamp : Date.now() + index,
      ).toISOString(),
      created_at: new Date().toISOString(),
    }))
    .filter((item) => item.question_text || item.user_answer);

  if (logs.length > 0) {
    const { error } = await supabase.from("conversation_logs").insert(logs);
    if (error) {
      console.error("saveConversationLogs error:", error.message, error.code);
    }
  }
}

// ─── Analysis Results ────────────────────────────────────────────────────────

export async function getAnalysisBySession(sessionId: string) {
  const { data, error } = await supabase
    .from("analysis_results")
    .select("*")
    .eq("session_id", sessionId)
    .order("analyzed_at", { ascending: false });

  if (data && data.length > 0) {
    return data.map((row) => ({
      id: row.id,
      communicationScore: row.communication_score,
      technicalScore: row.technical_score,
      problemSolvingScore: row.problem_solving_score,
      cultureFitScore: row.culture_fit_score,
      expressionScore: row.expression_score,
      strengths: row.strengths,
      weaknesses: row.weaknesses,
      overallFeedback: row.overall_feedback,
      confidenceLevel: row.confidence_level,
      expressionFeedback: row.expression_feedback,
      dominantExpression: row.dominant_expression,
    }));
  }

  // Fallback: read from session analysis
  const session = await getSessionById(sessionId);
  const analysis = (session as any)?.analysis;
  if (!analysis) return [];

  return [
    {
      id: `analysis-${sessionId}`,
      communicationScore: analysis.scores?.communication,
      technicalScore: analysis.scores?.technical,
      problemSolvingScore: analysis.scores?.problemSolving,
      cultureFitScore: analysis.scores?.cultureFit,
      expressionScore: analysis.scores?.expression ?? null,
      strengths: analysis.strengths,
      weaknesses: analysis.weaknesses,
      overallFeedback: analysis.overallFeedback,
      confidenceLevel: analysis.expressionAnalysis?.confidenceLevel ?? null,
      expressionFeedback: analysis.expressionAnalysis?.expressionFeedback ?? null,
      dominantExpression: analysis.expressionAnalysis?.dominantExpression ?? null,
    },
  ];
}

export async function saveAnalysisResult(
  sessionId: string,
  analysis: {
    strengths?: string[];
    weaknesses?: string[];
    overallFeedback?: string;
    scores?: {
      communication?: number;
      technical?: number;
      problemSolving?: number;
      cultureFit?: number;
      expression?: number;
    };
    expressionAnalysis?: {
      confidenceLevel?: string;
      expressionFeedback?: string;
      dominantExpression?: string;
    };
  },
) {
  const { error } = await supabase.from("analysis_results").insert({
    session_id: sessionId,
    communication_score: analysis.scores?.communication ?? 0,
    technical_score: analysis.scores?.technical ?? 0,
    problem_solving_score: analysis.scores?.problemSolving ?? 0,
    culture_fit_score: analysis.scores?.cultureFit ?? 0,
    expression_score: analysis.scores?.expression ?? 0,
    strengths: analysis.strengths ?? [],
    weaknesses: analysis.weaknesses ?? [],
    overall_feedback: analysis.overallFeedback ?? "",
    confidence_level: analysis.expressionAnalysis?.confidenceLevel ?? null,
    expression_feedback: analysis.expressionAnalysis?.expressionFeedback ?? null,
    dominant_expression: analysis.expressionAnalysis?.dominantExpression ?? null,
    analyzed_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  });

  if (error) {
    console.error("saveAnalysisResult error:", error.message, error.code);
  }
}

// ─── Recommendations ─────────────────────────────────────────────────────────

export async function getRecommendationsBySession(sessionId: string) {
  const { data, error } = await supabase
    .from("ai_recommendations")
    .select("*")
    .eq("session_id", sessionId)
    .order("created_at", { ascending: false });

  if (data && data.length > 0) {
    return data.map((row) => ({
      id: row.id,
      recommendationText: row.recommendation_text,
      recommendationType: row.recommendation_type,
      priority: row.priority,
    }));
  }

  // Fallback: generate from analysis weaknesses
  const analysisRows = await getAnalysisBySession(sessionId);
  if (!analysisRows[0]) return [];

  const weaknesses = Array.isArray((analysisRows[0] as any).weaknesses)
    ? ((analysisRows[0] as any).weaknesses as string[])
    : [];
  return weaknesses.map((weakness, idx) => ({
    id: `rec-${idx}`,
    recommendationText: `Focus on improving: ${weakness}`,
    recommendationType: "improvement",
    priority: idx + 1,
  }));
}

export async function saveRecommendations(
  sessionId: string,
  recommendations: Array<{
    recommendationText: string;
    recommendationType?: string;
    priority?: number;
  }>,
) {
  const rows = recommendations.map((rec, index) => ({
    session_id: sessionId,
    recommendation_text: rec.recommendationText,
    recommendation_type: rec.recommendationType ?? "improvement",
    priority: rec.priority ?? index + 1,
    created_at: new Date().toISOString(),
  }));

  if (rows.length > 0) {
    const { error } = await supabase.from("ai_recommendations").insert(rows);
    if (error) {
      console.error("saveRecommendations error:", error.message, error.code);
    }
  }
}

// ─── User Feedbacks ──────────────────────────────────────────────────────────

export async function createUserFeedback(input: {
  userId: string;
  sessionId: string;
  rating: number;
  comments?: string;
  selfAssessment?: Record<string, unknown>;
}) {
  const internalId = await getInternalUserId(input.userId);
  if (!internalId) throw new Error("User not found");

  const { data, error } = await supabase
    .from("user_feedbacks")
    .insert({
      user_id: internalId,
      session_id: input.sessionId,
      rating: input.rating,
      comments: input.comments ?? "",
      submitted_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error) throw error;

  // Also save self-assessment to session if provided
  if (input.selfAssessment) {
    await updateSession(input.sessionId, {
      selfAssessment: input.selfAssessment,
    });
  }

  return data.id;
}

// ─── Seed / Bulk ─────────────────────────────────────────────────────────────

export async function seedSessions(
  userId: string,
  sessions: Record<string, unknown>[],
) {
  for (const session of sessions) {
    await createSession({
      userId,
      ...session,
    });
  }
}

// ─── User Feedbacks ────────────────────────────────────────────────────────────

export async function saveUserFeedback(input: {
  userId: string;
  sessionId?: string;
  rating: number;
  comments?: string;
}) {
  const internalId = await getInternalUserId(input.userId);
  if (!internalId) throw new Error("User not found");

  const { error } = await supabase.from("user_feedbacks").insert({
    user_id: internalId,
    session_id: input.sessionId,
    rating: input.rating,
    comments: input.comments,
    submitted_at: new Date().toISOString(),
    created_at: new Date().toISOString(),
  });

  if (error) {
    console.error("saveUserFeedback error:", error.message);
    throw error;
  }
}

export async function listUserFeedbacks() {
  const { data, error } = await supabase
    .from("user_feedbacks")
    .select(`
      id,
      rating,
      comments,
      submitted_at,
      session_id,
      users (
        full_name,
        email
      )
    `)
    .order("submitted_at", { ascending: false });

  if (error) {
    console.error("Error fetching user feedbacks:", error);
    return [];
  }
  return data;
}

// ─── System Stats View ───────────────────────────────────────────────────────

export async function getSystemUsageStats() {
  const { data, error } = await supabase
    .from("system_usage_stats")
    .select("*")
    .order("month_period", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error(
      "Error fetching system stats:",
      error.message,
      error.code,
      error.details,
      error.hint,
    );
    return null;
  }
  return data;
}


