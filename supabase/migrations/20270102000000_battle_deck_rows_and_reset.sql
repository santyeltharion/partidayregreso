CREATE OR REPLACE FUNCTION public.iniciar_partida(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phase text;
  v_participant_count integer;
  v_provider_player uuid;
  v_blue_player uuid;
  v_red_player uuid;
  v_list_id uuid;
  v_points integer;
  v_content jsonb;
  v_mode text;
  v_faction text;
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

  SELECT participant.jugador_id, participant.lista_id, participant.puntos_snapshot
  INTO v_provider_player, v_list_id, v_points
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.puntos_snapshot = (
      SELECT min(other.puntos_snapshot)
      FROM public.partida_participantes AS other
      WHERE other.partida_id = p_partida_id
        AND other.lista_id IS NOT NULL
        AND other.puntos_snapshot IS NOT NULL
    )
  ORDER BY random()
  LIMIT 1;

  SELECT participant.jugador_id
  INTO v_blue_player
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.asiento = 1;

  SELECT participant.jugador_id
  INTO v_red_player
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.asiento = 2;

  IF v_blue_player IS NULL OR v_red_player IS NULL THEN
    RAISE EXCEPTION 'La partida necesita un Jugador Azul y un Jugador Rojo';
  END IF;

  SELECT army.contenido, army.modo, army.faccion
  INTO v_content, v_mode, v_faction
  FROM public.ejercitos AS army
  WHERE army.id = v_list_id;

  WITH selected_ids AS (
    SELECT selected.card_id, 0 AS priority
    FROM (
      SELECT jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(v_content -> 'objetivos_ids') = 'array'
          THEN v_content -> 'objetivos_ids' ELSE '[]'::jsonb END
      ) AS card_id
      UNION ALL
      SELECT v_content ->> 'objetivo_id'
      WHERE NULLIF(v_content ->> 'objetivo_id', '') IS NOT NULL
      UNION ALL
      SELECT jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(v_content -> 'despliegues_ids') = 'array'
          THEN v_content -> 'despliegues_ids' ELSE '[]'::jsonb END
      )
      UNION ALL
      SELECT v_content ->> 'despliegue_id'
      WHERE NULLIF(v_content ->> 'despliegue_id', '') IS NOT NULL
      UNION ALL
      SELECT jsonb_array_elements_text(
        CASE WHEN jsonb_typeof(v_content -> 'condiciones_ids') = 'array'
          THEN v_content -> 'condiciones_ids' ELSE '[]'::jsonb END
      )
    ) AS selected(card_id)
  ),
  linked_ids AS (
    SELECT linked.card_id, 1 AS priority
    FROM selected_ids AS selected
    JOIN public.cartas AS source ON source.id::text = selected.card_id
    CROSS JOIN LATERAL jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(source.datos -> 'cartas_vinculadas') = 'array'
        THEN source.datos -> 'cartas_vinculadas' ELSE '[]'::jsonb END
    ) AS linked(card_id)
  ),
  candidate_ids AS (
    SELECT candidates.card_id, min(candidates.priority) AS priority
    FROM (
      SELECT selected_ids.card_id, selected_ids.priority FROM selected_ids
      UNION ALL
      SELECT linked_ids.card_id, linked_ids.priority FROM linked_ids
      UNION ALL
      SELECT card.id::text, 2 AS priority
      FROM public.cartas AS card
      WHERE card.tipo_carta = 'batalla_escaramuza'
    ) AS candidates
    WHERE NULLIF(candidates.card_id, '') IS NOT NULL
    GROUP BY candidates.card_id
  ),
  eligible_cards AS (
    SELECT card.id, card.nombre, card.imagen_url, card.datos, candidate_ids.priority,
      CASE
        WHEN COALESCE(NULLIF(card.datos ->> 'subtipo', ''), 'mision') IN ('mision', 'objetivo') THEN 'mision'
        ELSE COALESCE(NULLIF(card.datos ->> 'subtipo', ''), 'mision')
      END AS fila
    FROM candidate_ids
    JOIN public.cartas AS card ON card.id::text = candidate_ids.card_id
    WHERE card.tipo_carta = 'batalla_escaramuza'
      AND COALESCE(NULLIF(card.datos ->> 'subtipo', ''), 'mision')
        IN ('mision', 'objetivo', 'despliegue', 'condicion')
      AND COALESCE(NULLIF(card.datos ->> 'modo', ''), 'ambos')
        IN ('ambos', v_mode)
      AND (
        candidate_ids.priority < 2
        OR NULLIF(card.faccion, '') IS NULL
        OR card.faccion = v_faction
        OR card.faccion IN (
          SELECT unnest(COALESCE(army_faction.aliados, ARRAY[]::text[]))
          FROM public.facciones AS army_faction
          WHERE army_faction.slug = v_faction
        )
      )
  ),
  numbered_cards AS (
    SELECT eligible_cards.*,
      row_number() OVER (
        PARTITION BY eligible_cards.fila
        ORDER BY eligible_cards.priority, eligible_cards.nombre, eligible_cards.id
      ) AS posicion
    FROM eligible_cards
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'posicion', numbered_cards.posicion,
      'carta_id', numbered_cards.id,
      'nombre', numbered_cards.nombre,
      'subtipo', numbered_cards.fila,
      'icono_url', numbered_cards.datos ->> 'icono_url',
      'imagen_url', numbered_cards.imagen_url,
      'estado', 'disponible'
    )
    ORDER BY
      CASE numbered_cards.fila
        WHEN 'despliegue' THEN 1
        WHEN 'mision' THEN 2
        WHEN 'condicion' THEN 3
        ELSE 4
      END,
      numbered_cards.posicion
  ), '[]'::jsonb)
  INTO v_cards
  FROM numbered_cards
  WHERE numbered_cards.posicion <= 4;

  v_turns := jsonb_build_array(
    jsonb_build_object('jugador_id', v_blue_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_red_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_blue_player, 'ronda', 2),
    jsonb_build_object('jugador_id', v_red_player, 'ronda', 2)
  );
  v_state := jsonb_build_object(
    'version', 3,
    'jugador_con_menos_puntos', v_provider_player,
    'jugador_aportador_id', v_provider_player,
    'puntos_aportador', v_points,
    'cartas', v_cards,
    'fila', v_cards,
    'descartadas', '[]'::jsonb,
    'cartas_vetadas', '[]'::jsonb,
    'cartas_finales', '[]'::jsonb,
    'turnos', v_turns,
    'indice_turno', 0,
    'acciones', '[]'::jsonb,
    'catalogo_conectado', true
  );

  UPDATE public.partidas
  SET fase = 'mazo_batalla',
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'mazo_batalla', 'mazo_estado', v_state);
END;
$$;

CREATE OR REPLACE FUNCTION public.accion_mazo_partida_por_fila(
  p_partida_id uuid,
  p_accion text,
  p_carta_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state jsonb;
  v_row jsonb;
  v_subtype text;
  v_first_card uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  SELECT match.mazo_estado
  INTO v_state
  FROM public.partidas AS match
  WHERE match.id = p_partida_id
    AND match.fase = 'mazo_batalla'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La partida no está en la fase de mazo de batalla';
  END IF;

  IF p_accion = 'vetar' THEN
    IF p_carta_id IS NULL THEN
      RAISE EXCEPTION 'Selecciona una carta para vetar';
    END IF;

    v_row := COALESCE(v_state -> 'fila', '[]'::jsonb);
    SELECT COALESCE(NULLIF(item.value ->> 'subtipo', ''), 'mision')
    INTO v_subtype
    FROM jsonb_array_elements(v_row) AS item(value)
    WHERE item.value ->> 'carta_id' = p_carta_id::text
    LIMIT 1;

    IF v_subtype IS NULL THEN
      RAISE EXCEPTION 'La carta ya no está disponible para vetar';
    END IF;
    IF v_subtype IN ('objetivo', 'mision') THEN
      v_subtype := 'mision';
    END IF;

    SELECT (item.value ->> 'carta_id')::uuid
    INTO v_first_card
    FROM jsonb_array_elements(v_row) WITH ORDINALITY AS item(value, ordinality)
    WHERE CASE
      WHEN COALESCE(NULLIF(item.value ->> 'subtipo', ''), 'mision') IN ('objetivo', 'mision') THEN 'mision'
      ELSE COALESCE(NULLIF(item.value ->> 'subtipo', ''), 'mision')
    END = v_subtype
    ORDER BY item.ordinality
    LIMIT 1;

    IF v_first_card IS DISTINCT FROM p_carta_id THEN
      RAISE EXCEPTION 'Solo puedes vetar la primera carta disponible de cada fila';
    END IF;
  END IF;

  RETURN public.accion_mazo_partida(p_partida_id, p_accion, p_carta_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.reiniciar_mazo_partida(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phase text;
  v_state jsonb;
  v_cards jsonb;
  v_turns jsonb;
  v_blue_player uuid;
  v_red_player uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  SELECT match.fase, match.mazo_estado
  INTO v_phase, v_state
  FROM public.partidas AS match
  WHERE match.id = p_partida_id
  FOR UPDATE;

  IF NOT FOUND OR v_phase NOT IN ('mazo_batalla', 'en_curso') THEN
    RAISE EXCEPTION 'No se puede reiniciar el veto en esta fase';
  END IF;

  SELECT participant.jugador_id
  INTO v_blue_player
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.asiento = 1;

  SELECT participant.jugador_id
  INTO v_red_player
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.asiento = 2;

  IF v_blue_player IS NULL OR v_red_player IS NULL THEN
    RAISE EXCEPTION 'La partida necesita un Jugador Azul y un Jugador Rojo';
  END IF;

  IF jsonb_typeof(v_state -> 'cartas') = 'array' THEN
    v_cards := v_state -> 'cartas';
  ELSIF jsonb_typeof(v_state -> 'fila') = 'array' THEN
    v_cards := v_state -> 'fila';
  ELSE
    v_cards := '[]'::jsonb;
  END IF;

  v_turns := jsonb_build_array(
    jsonb_build_object('jugador_id', v_blue_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_red_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_blue_player, 'ronda', 2),
    jsonb_build_object('jugador_id', v_red_player, 'ronda', 2)
  );
  v_state := jsonb_set(v_state, '{fila}', v_cards, true);
  v_state := jsonb_set(v_state, '{descartadas}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{cartas_vetadas}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{cartas_finales}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{turnos}', v_turns, true);
  v_state := jsonb_set(v_state, '{indice_turno}', '0'::jsonb, true);
  v_state := jsonb_set(v_state, '{acciones}', '[]'::jsonb, true);

  UPDATE public.partidas
  SET fase = 'mazo_batalla',
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'mazo_batalla', 'mazo_estado', v_state);
END;
$$;

REVOKE ALL ON FUNCTION public.accion_mazo_partida_por_fila(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reiniciar_mazo_partida(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.accion_mazo_partida_por_fila(uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reiniciar_mazo_partida(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
