export type Profile = {
  id: string;
  username: string;
  full_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  unique_id: string;
  created_at: string;
  github_username: string | null;
  expertise: string[] | null;
  social_links: Record<string, string> | null;
};



export type ProjectMember = {
  project_id: string;
  user_id: string;
  joined_at: string;
  status: 'pending' | 'accepted';
  role?: string | null;
  profile?: Profile;
  project?: Project;
};

export type Project = {
  id: string;
  title: string;
  description: string;
  user_id: string;
  status: 'draft' | 'published' | 'archived';
  tags: string[];
  media_url: string | null;
  created_at: string;
  profile?: Profile;
  github_repo_url: string | null;
};

export type Message = {
  id: string;
  channel_id: string | null;
  sender_id: string;
  content: string | null;
  type: 'text' | 'image' | 'voice';
  media_url: string | null;
  parent_id?: string | null;
  is_help_request?: boolean;
  upvoted_by?: string[];
  downvoted_by?: string[];
  created_at: string;
  profile?: Profile;
};

export type ProjectInvite = {
  project_id: string;
  user_id: string;
  joined_at: string;
  status: 'pending' | 'accepted';
  project?: Project;
  profile?: Profile;
};

/** A declined invite, kept so the project owner can be notified. */
export type InviteDecline = {
  id: string;
  project_id: string;
  user_id: string;
  created_at: string;
  profile?: Profile;
  project?: { id?: string; title?: string | null };
};
