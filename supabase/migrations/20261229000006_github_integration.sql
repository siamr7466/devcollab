-- Add GitHub username to profiles
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS github_username TEXT;

-- Add GitHub repo URL to projects
ALTER TABLE projects ADD COLUMN IF NOT EXISTS github_repo_url TEXT;

-- Allow users to update their own github_username
-- (existing RLS policies should cover this)