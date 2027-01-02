-- ================================================
-- Collab AI — Private Instagram Connections Table
-- Run this in your Supabase SQL Editor:
-- https://supabase.com → Project → SQL Editor
-- ================================================

CREATE TABLE IF NOT EXISTS instagram_connections (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  instagram_account_id TEXT NOT NULL,
  instagram_username TEXT,
  account_name TEXT,
  followers_count INTEGER,
  media_count INTEGER,
  profile_picture_url TEXT,
  encrypted_access_token TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'expired', 'revoked', 'error')),
  last_synced_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable strict Row Level Security (private per user)
ALTER TABLE instagram_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own Instagram connection" ON instagram_connections;
CREATE POLICY "Users can view own Instagram connection" ON instagram_connections
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own Instagram connection" ON instagram_connections;
CREATE POLICY "Users can insert own Instagram connection" ON instagram_connections
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own Instagram connection" ON instagram_connections;
CREATE POLICY "Users can update own Instagram connection" ON instagram_connections
  FOR UPDATE USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own Instagram connection" ON instagram_connections;
CREATE POLICY "Users can delete own Instagram connection" ON instagram_connections
  FOR DELETE USING (auth.uid() = user_id);
