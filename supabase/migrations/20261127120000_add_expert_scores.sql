-- Revisi penguji: nilai dosen per dimensi untuk dibandingkan dengan skor sistem.
-- Bentuk: {"communication":80,"technical":75,"problemSolving":70,"cultureFit":85,"expression":78}
ALTER TABLE interview_sessions
ADD COLUMN IF NOT EXISTS expert_scores JSONB;
