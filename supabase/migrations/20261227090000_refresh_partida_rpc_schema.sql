CREATE OR REPLACE FUNCTION public.crear_partida()
RETURNS TABLE (id uuid, codigo_invitacion text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_code text := upper(replace(gen_random_uuid()::text, '-', ''));
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión para crear una partida';
  END IF;

  INSERT INTO public.partidas (codigo_invitacion, creador_id)
  VALUES (v_code, auth.uid())
  RETURNING partidas.id INTO v_id;

  INSERT INTO public.partida_participantes (partida_id, jugador_id, asiento)
  VALUES (v_id, auth.uid(), 1);

  RETURN QUERY SELECT v_id, v_code;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_partida() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.unirse_partida(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.obtener_partida_rival(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.iniciar_partida(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.accion_mazo_partida(uuid, text) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.crear_partida() TO authenticated;
GRANT EXECUTE ON FUNCTION public.unirse_partida(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_partida_rival(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.iniciar_partida(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.accion_mazo_partida(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
