CREATE TABLE IF NOT EXISTS public.partidas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_invitacion text NOT NULL UNIQUE,
  creador_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  fase text NOT NULL DEFAULT 'preparacion'
    CHECK (fase IN ('preparacion', 'mazo_batalla', 'en_curso')),
  mazo_estado jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partida_participantes (
  partida_id uuid NOT NULL REFERENCES public.partidas(id) ON DELETE CASCADE,
  jugador_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  asiento smallint NOT NULL CHECK (asiento IN (1, 2)),
  lista_id uuid REFERENCES public.ejercitos(id) ON DELETE SET NULL,
  puntos_snapshot integer CHECK (puntos_snapshot IS NULL OR puntos_snapshot >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (partida_id, jugador_id),
  UNIQUE (partida_id, asiento)
);

CREATE INDEX IF NOT EXISTS partida_participantes_jugador_idx
  ON public.partida_participantes (jugador_id, created_at DESC);

ALTER TABLE public.partidas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partida_participantes ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.partidas FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.partida_participantes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.partidas, public.partida_participantes TO authenticated;
GRANT UPDATE (lista_id) ON TABLE public.partida_participantes TO authenticated;

DROP POLICY IF EXISTS "Participants read their matches" ON public.partidas;
CREATE POLICY "Participants read their matches"
ON public.partidas
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = id
      AND participant.jugador_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS "Players read their own participation" ON public.partida_participantes;
CREATE POLICY "Players read their own participation"
ON public.partida_participantes
FOR SELECT
TO authenticated
USING (jugador_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Players update their own list selection" ON public.partida_participantes;
CREATE POLICY "Players update their own list selection"
ON public.partida_participantes
FOR UPDATE
TO authenticated
USING (jugador_id = (SELECT auth.uid()))
WITH CHECK (
  jugador_id = (SELECT auth.uid())
  AND (
    lista_id IS NULL
    OR EXISTS (
      SELECT 1
      FROM public.ejercitos AS army
      WHERE army.id = lista_id
        AND army.user_id = (SELECT auth.uid())
    )
  )
);

CREATE OR REPLACE FUNCTION public.set_partida_list_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phase text;
  v_content jsonb;
BEGIN
  SELECT match.fase
  INTO v_phase
  FROM public.partidas AS match
  WHERE match.id = NEW.partida_id
  FOR UPDATE;

  IF v_phase IS DISTINCT FROM 'preparacion' THEN
    RAISE EXCEPTION 'Solo se puede cambiar la lista durante la preparación';
  END IF;

  IF NEW.lista_id IS NULL THEN
    NEW.puntos_snapshot := NULL;
    RETURN NEW;
  END IF;

  SELECT army.contenido
  INTO v_content
  FROM public.ejercitos AS army
  WHERE army.id = NEW.lista_id
    AND army.user_id = NEW.jugador_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La lista seleccionada no pertenece a este jugador';
  END IF;

  SELECT COALESCE(SUM(
    CASE
      WHEN unidades.unidad ->> 'puntos' ~ '^[0-9]+$'
        THEN (unidades.unidad ->> 'puntos')::integer
      ELSE 0
    END
    +
    COALESCE((
      SELECT SUM(
        CASE
          WHEN mejoras.mejora ->> 'puntos' ~ '^[0-9]+$'
            THEN (mejoras.mejora ->> 'puntos')::integer
          ELSE 0
        END
      )
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(unidades.unidad -> 'mejoras') = 'array'
            THEN unidades.unidad -> 'mejoras'
          ELSE '[]'::jsonb
        END
      ) AS mejoras(mejora)
    ), 0)
  ), 0)::integer
  INTO NEW.puntos_snapshot
  FROM jsonb_array_elements(
    CASE
      WHEN jsonb_typeof(v_content -> 'unidades') = 'array'
        THEN v_content -> 'unidades'
      ELSE '[]'::jsonb
    END
  ) AS unidades(unidad);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_partida_list_snapshot ON public.partida_participantes;
CREATE TRIGGER set_partida_list_snapshot
BEFORE INSERT OR UPDATE OF lista_id
ON public.partida_participantes
FOR EACH ROW
EXECUTE FUNCTION public.set_partida_list_snapshot();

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

  INSERT INTO public.partidas AS created (codigo_invitacion, creador_id)
  VALUES (v_code, auth.uid())
  RETURNING created.id INTO v_id;

  INSERT INTO public.partida_participantes (partida_id, jugador_id, asiento)
  VALUES (v_id, auth.uid(), 1);

  RETURN QUERY SELECT v_id, v_code;
END;
$$;

CREATE OR REPLACE FUNCTION public.unirse_partida(p_codigo text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
  v_creator uuid;
  v_phase text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión para unirse a una partida';
  END IF;

  SELECT match.id, match.creador_id, match.fase
  INTO v_id, v_creator, v_phase
  FROM public.partidas AS match
  WHERE match.codigo_invitacion = upper(btrim(p_codigo))
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró una partida con ese código';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = v_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RETURN v_id;
  END IF;

  IF v_creator = auth.uid() OR v_phase <> 'preparacion' THEN
    RAISE EXCEPTION 'La partida no admite más participantes';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = v_id
      AND participant.asiento = 2
  ) THEN
    RAISE EXCEPTION 'La partida ya tiene dos participantes';
  END IF;

  INSERT INTO public.partida_participantes (partida_id, jugador_id, asiento)
  VALUES (v_id, auth.uid(), 2);

  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.obtener_partida_rival(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_opponent jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  SELECT jsonb_build_object(
    'jugador_id', opponent.jugador_id,
    'asiento', opponent.asiento,
    'puntos_snapshot', opponent.puntos_snapshot,
    'lista',
      CASE
        WHEN army.id IS NULL THEN NULL
        ELSE jsonb_build_object(
          'id', army.id,
          'nombre', army.nombre,
          'modo', army.modo,
          'faccion', army.faccion,
          'limite_puntos', army.limite_puntos,
          'contenido', jsonb_build_object(
            'unidades',
            CASE
              WHEN jsonb_typeof(army.contenido -> 'unidades') = 'array'
                THEN army.contenido -> 'unidades'
              ELSE '[]'::jsonb
            END
          )
        )
      END
  )
  INTO v_opponent
  FROM public.partida_participantes AS opponent
  LEFT JOIN public.ejercitos AS army ON army.id = opponent.lista_id
  WHERE opponent.partida_id = p_partida_id
    AND opponent.jugador_id <> auth.uid();

  RETURN v_opponent;
END;
$$;

CREATE OR REPLACE FUNCTION public.iniciar_partida(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phase text;
  v_participant_count integer;
  v_first_player uuid;
  v_second_player uuid;
  v_cards jsonb;
  v_turns jsonb;
  v_state jsonb;
BEGIN
  SELECT match.fase
  INTO v_phase
  FROM public.partidas AS match
  WHERE match.id = p_partida_id
  FOR UPDATE;

  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  IF v_phase <> 'preparacion' THEN
    RAISE EXCEPTION 'La partida ya ha comenzado';
  END IF;

  SELECT count(*)
  INTO v_participant_count
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.lista_id IS NOT NULL
    AND participant.puntos_snapshot IS NOT NULL;

  IF v_participant_count <> 2 THEN
    RAISE EXCEPTION 'Ambos jugadores deben seleccionar una lista antes de empezar';
  END IF;

  SELECT participant.jugador_id
  INTO v_first_player
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
  ORDER BY participant.puntos_snapshot ASC, participant.asiento ASC
  LIMIT 1;

  SELECT participant.jugador_id
  INTO v_second_player
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.jugador_id <> v_first_player
  LIMIT 1;

  SELECT jsonb_agg(
    jsonb_build_object(
      'posicion', slot.position,
      'carta_id', NULL,
      'estado', 'pendiente'
    )
    ORDER BY slot.position
  )
  INTO v_cards
  FROM generate_series(1, 12) AS slot(position);

  v_turns := jsonb_build_array(
    jsonb_build_object('jugador_id', v_first_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_second_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_first_player, 'ronda', 2),
    jsonb_build_object('jugador_id', v_second_player, 'ronda', 2)
  );
  v_state := jsonb_build_object(
    'version', 1,
    'jugador_con_menos_puntos', v_first_player,
    'cartas', v_cards,
    'fila', v_cards,
    'descartadas', '[]'::jsonb,
    'turnos', v_turns,
    'indice_turno', 0,
    'acciones', '[]'::jsonb,
    'catalogo_conectado', false
  );

  UPDATE public.partidas
  SET fase = 'mazo_batalla',
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'mazo_batalla', 'mazo_estado', v_state);
END;
$$;

CREATE OR REPLACE FUNCTION public.accion_mazo_partida(p_partida_id uuid, p_accion text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phase text;
  v_state jsonb;
  v_turn jsonb;
  v_row jsonb;
  v_removed jsonb;
  v_index integer;
  v_turn_count integer;
  v_next_phase text;
BEGIN
  SELECT match.fase, match.mazo_estado
  INTO v_phase, v_state
  FROM public.partidas AS match
  WHERE match.id = p_partida_id
  FOR UPDATE;

  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  IF v_phase <> 'mazo_batalla' THEN
    RAISE EXCEPTION 'La partida no está en la fase de mazo de batalla';
  END IF;

  IF p_accion IS NULL OR p_accion NOT IN ('pasar', 'quitar_izquierda') THEN
    RAISE EXCEPTION 'Acción de mazo no válida';
  END IF;

  v_index := COALESCE((v_state ->> 'indice_turno')::integer, 0);
  v_turn_count := jsonb_array_length(COALESCE(v_state -> 'turnos', '[]'::jsonb));
  IF v_index >= v_turn_count THEN
    RAISE EXCEPTION 'Ya se completaron los turnos de preparación';
  END IF;

  v_turn := v_state -> 'turnos' -> v_index;
  IF v_turn ->> 'jugador_id' <> auth.uid()::text THEN
    RAISE EXCEPTION 'Espera tu turno para realizar una acción';
  END IF;

  IF p_accion = 'quitar_izquierda' THEN
    v_row := COALESCE(v_state -> 'fila', '[]'::jsonb);
    IF jsonb_array_length(v_row) = 0 THEN
      RAISE EXCEPTION 'No quedan cartas en la fila';
    END IF;

    v_removed := v_row -> 0;
    v_state := jsonb_set(v_state, '{fila}', v_row - 0, true);
    v_state := jsonb_set(
      v_state,
      '{descartadas}',
      COALESCE(v_state -> 'descartadas', '[]'::jsonb)
        || jsonb_build_array(v_removed || jsonb_build_object('retirado_por', auth.uid())),
      true
    );
  END IF;

  v_state := jsonb_set(
    v_state,
    '{acciones}',
    COALESCE(v_state -> 'acciones', '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object(
        'jugador_id', auth.uid(),
        'ronda', v_turn -> 'ronda',
        'accion', p_accion
      )),
    true
  );
  v_index := v_index + 1;
  v_state := jsonb_set(v_state, '{indice_turno}', to_jsonb(v_index), true);
  v_next_phase := CASE WHEN v_index >= v_turn_count THEN 'en_curso' ELSE 'mazo_batalla' END;

  UPDATE public.partidas
  SET fase = v_next_phase,
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', v_next_phase, 'mazo_estado', v_state);
END;
$$;

REVOKE ALL ON FUNCTION public.set_partida_list_snapshot() FROM PUBLIC, anon, authenticated;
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
