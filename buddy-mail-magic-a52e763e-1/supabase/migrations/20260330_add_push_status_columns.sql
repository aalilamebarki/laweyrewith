-- Add push_status and push_sent columns to notifications table
-- Run this in Supabase SQL Editor

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS push_status text DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS push_sent timestamptz;
