-- Run once on the database used by Vercel before uploading documents.
create table if not exists public.document_files (
  user_id uuid not null references public.app_users(id) on delete cascade,
  path text not null,
  content bytea not null,
  created_at timestamptz not null default now(),
  primary key (user_id, path)
);
