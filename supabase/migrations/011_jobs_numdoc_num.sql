-- Coluna numérica para ordenar os jobs pelo n.º do documento Wintouch.
-- É calculada automaticamente a partir de wintouch_numdoc (só os dígitos).
ALTER TABLE public.jobs
  ADD COLUMN IF NOT EXISTS wintouch_numdoc_num integer
  GENERATED ALWAYS AS (
    NULLIF(regexp_replace(COALESCE(wintouch_numdoc::text, ''), '\D', '', 'g'), '')::integer
  ) STORED;

CREATE INDEX IF NOT EXISTS jobs_serie_numdoc_num_idx
  ON public.jobs (wintouch_serie, wintouch_numdoc_num);

NOTIFY pgrst, 'reload schema';
