ALTER TABLE public.ejercitos
ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS ejercitos_user_id_created_at_idx
ON public.ejercitos (user_id, created_at DESC);

COMMENT ON COLUMN public.ejercitos.user_id IS
'Supabase Auth owner. NULL is retained only for legacy rows and is not visible to regular users.';

ALTER TABLE public.ejercitos ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  policy_record record;
BEGIN
  FOR policy_record IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'ejercitos'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.ejercitos', policy_record.policyname);
  END LOOP;
END;
$$;

REVOKE ALL PRIVILEGES ON TABLE public.ejercitos FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.ejercitos TO authenticated;

CREATE POLICY "Users read own saved armies"
ON public.ejercitos
FOR SELECT
TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Users create own saved armies"
ON public.ejercitos
FOR INSERT
TO authenticated
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND contenido -> 'es_oficial' IS DISTINCT FROM 'true'::jsonb
  AND contenido -> 'es_destacada' IS DISTINCT FROM 'true'::jsonb
);

CREATE POLICY "Users update own saved armies"
ON public.ejercitos
FOR UPDATE
TO authenticated
USING (user_id = (SELECT auth.uid()))
WITH CHECK (
  user_id = (SELECT auth.uid())
  AND contenido -> 'es_oficial' IS DISTINCT FROM 'true'::jsonb
  AND contenido -> 'es_destacada' IS DISTINCT FROM 'true'::jsonb
);

CREATE POLICY "Users delete own saved armies"
ON public.ejercitos
FOR DELETE
TO authenticated
USING (user_id = (SELECT auth.uid()));

CREATE POLICY "Admins manage saved armies"
ON public.ejercitos
FOR ALL
TO authenticated
USING ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
WITH CHECK ((SELECT auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
