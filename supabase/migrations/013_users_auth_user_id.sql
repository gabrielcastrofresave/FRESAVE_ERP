-- Ligação de cada utilizador ao Supabase Authentication. Não apaga nada.
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS auth_user_id uuid UNIQUE;
NOTIFY pgrst, 'reload schema';
