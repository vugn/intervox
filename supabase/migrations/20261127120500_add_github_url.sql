-- Menambahkan kolom github_url pada student_profiles agar sesuai form edit profil.
ALTER TABLE student_profiles
ADD COLUMN IF NOT EXISTS github_url TEXT;
