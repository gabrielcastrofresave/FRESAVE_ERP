ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS nome_contabilidade text;
NOTIFY pgrst, 'reload schema';
