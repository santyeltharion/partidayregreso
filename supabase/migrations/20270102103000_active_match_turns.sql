CREATE OR REPLACE FUNCTION public.iniciar_partida(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phase text;
  v_participant_count integer;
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
  v_catalog_fallback boolean;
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
  INTO v_blue_player, v_list_id, v_points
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
  INTO v_red_player
  FROM public.partida_participantes AS participant
  WHERE participant.partida_id = p_partida_id
    AND participant.jugador_id <> v_blue_player;

  IF v_blue_player IS NULL OR v_red_player IS NULL THEN
    RAISE EXCEPTION 'La partida necesita dos jugadores';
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
        WHEN translate(lower(COALESCE(NULLIF(card.datos ->> 'subtipo', ''), 'mision')), 'áéíóú', 'aeiou')
          IN ('mision', 'objetivo') THEN 'mision'
        ELSE translate(lower(COALESCE(NULLIF(card.datos ->> 'subtipo', ''), 'mision')), 'áéíóú', 'aeiou')
      END AS fila
    FROM candidate_ids
    JOIN public.cartas AS card ON card.id::text = candidate_ids.card_id
    WHERE card.tipo_carta = 'batalla_escaramuza'
      AND translate(lower(COALESCE(NULLIF(card.datos ->> 'subtipo', ''), 'mision')), 'áéíóú', 'aeiou')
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
      'estado', 'disponible',
      'origen', CASE WHEN numbered_cards.priority < 2 THEN 'lista' ELSE 'catalogo' END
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

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(COALESCE(v_cards, '[]'::jsonb)) AS item(value)
    WHERE item.value ->> 'origen' = 'catalogo'
  )
  INTO v_catalog_fallback;

  v_turns := jsonb_build_array(
    jsonb_build_object('jugador_id', v_blue_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_red_player, 'ronda', 1),
    jsonb_build_object('jugador_id', v_blue_player, 'ronda', 2),
    jsonb_build_object('jugador_id', v_red_player, 'ronda', 2)
  );
  v_state := jsonb_build_object(
    'version', 4,
    'jugador_con_menos_puntos', v_blue_player,
    'jugador_aportador_id', v_blue_player,
    'jugador_azul_id', v_blue_player,
    'jugador_rojo_id', v_red_player,
    'puntos_aportador', v_points,
    'cartas', v_cards,
    'fila', v_cards,
    'descartadas', '[]'::jsonb,
    'cartas_vetadas', '[]'::jsonb,
    'cartas_finales', '[]'::jsonb,
    'origen_seleccion_mazo', 'veto',
    'relleno_catalogo', v_catalog_fallback,
    'turnos', v_turns,
    'indice_turno', 0,
    'acciones', '[]'::jsonb,
    'catalogo_conectado', true,
    'turno_actual', 1,
    'activaciones_turno', '[]'::jsonb,
    'mandos_por_turno', '{}'::jsonb,
    'mandos_usados', '[]'::jsonb
  );

  UPDATE public.partidas
  SET fase = 'mazo_batalla',
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'mazo_batalla', 'mazo_estado', v_state);
END;
$$;

CREATE OR REPLACE FUNCTION public.accion_mazo_partida(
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
  v_phase text;
  v_state jsonb;
  v_turn jsonb;
  v_row jsonb;
  v_removed jsonb;
  v_remaining jsonb;
  v_final_cards jsonb;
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

  IF COALESCE(v_state ->> 'origen_seleccion_mazo', 'veto') = 'azar' THEN
    RAISE EXCEPTION 'Ya se sortearon las cartas; reinicia el veto para volver al modo manual';
  END IF;

  IF p_accion IS NULL OR p_accion NOT IN ('pasar', 'vetar') THEN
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

  IF p_accion = 'vetar' THEN
    IF p_carta_id IS NULL THEN
      RAISE EXCEPTION 'Selecciona una carta para vetar';
    END IF;

    v_row := COALESCE(v_state -> 'fila', '[]'::jsonb);
    SELECT item.value
    INTO v_removed
    FROM jsonb_array_elements(v_row) AS item(value)
    WHERE item.value ->> 'carta_id' = p_carta_id::text
    LIMIT 1;

    IF v_removed IS NULL THEN
      RAISE EXCEPTION 'La carta ya no está disponible para vetar';
    END IF;

    SELECT COALESCE(jsonb_agg(item.value ORDER BY item.ordinality), '[]'::jsonb)
    INTO v_remaining
    FROM jsonb_array_elements(v_row) WITH ORDINALITY AS item(value, ordinality)
    WHERE item.value ->> 'carta_id' <> p_carta_id::text;

    v_state := jsonb_set(v_state, '{fila}', v_remaining, true);
    v_state := jsonb_set(
      v_state,
      '{cartas_vetadas}',
      COALESCE(v_state -> 'cartas_vetadas', '[]'::jsonb)
        || jsonb_build_array(v_removed || jsonb_build_object('estado', 'vetada', 'retirado_por', auth.uid())),
      true
    );
    v_state := jsonb_set(
      v_state,
      '{descartadas}',
      COALESCE(v_state -> 'descartadas', '[]'::jsonb)
        || jsonb_build_array(v_removed || jsonb_build_object('estado', 'vetada', 'retirado_por', auth.uid())),
      true
    );
  ELSIF p_carta_id IS NOT NULL THEN
    RAISE EXCEPTION 'Pasar no admite una carta seleccionada';
  END IF;

  v_state := jsonb_set(
    v_state,
    '{acciones}',
    COALESCE(v_state -> 'acciones', '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object(
        'jugador_id', auth.uid(),
        'ronda', v_turn -> 'ronda',
        'accion', p_accion,
        'carta_id', p_carta_id
      )),
    true
  );
  v_index := v_index + 1;
  v_state := jsonb_set(v_state, '{indice_turno}', to_jsonb(v_index), true);
  v_next_phase := CASE WHEN v_index >= v_turn_count THEN 'en_curso' ELSE 'mazo_batalla' END;

  IF v_next_phase = 'en_curso' THEN
    WITH available AS (
      SELECT item.value,
        CASE
          WHEN translate(lower(COALESCE(NULLIF(item.value ->> 'subtipo', ''), 'mision')), 'áéíóú', 'aeiou')
            IN ('mision', 'objetivo') THEN 'mision'
          ELSE translate(lower(COALESCE(NULLIF(item.value ->> 'subtipo', ''), 'mision')), 'áéíóú', 'aeiou')
        END AS fila,
        item.ordinality
      FROM jsonb_array_elements(COALESCE(v_state -> 'fila', '[]'::jsonb))
        WITH ORDINALITY AS item(value, ordinality)
      WHERE NULLIF(item.value ->> 'carta_id', '') IS NOT NULL
    ),
    first_by_row AS (
      SELECT DISTINCT ON (available.fila) available.fila, available.value
      FROM available
      WHERE available.fila IN ('despliegue', 'mision', 'condicion')
      ORDER BY available.fila, available.ordinality
    )
    SELECT COALESCE(jsonb_agg(
      first_by_row.value || jsonb_build_object('estado', 'activa')
      ORDER BY CASE first_by_row.fila
        WHEN 'despliegue' THEN 1
        WHEN 'mision' THEN 2
        WHEN 'condicion' THEN 3
      END
    ), '[]'::jsonb)
    INTO v_final_cards
    FROM first_by_row;

    v_state := jsonb_set(v_state, '{cartas_finales}', COALESCE(v_final_cards, '[]'::jsonb), true);
    v_state := jsonb_set(v_state, '{origen_seleccion_mazo}', '"veto"'::jsonb, true);
    v_state := jsonb_set(v_state, '{turno_actual}', '1'::jsonb, true);
    v_state := jsonb_set(v_state, '{activaciones_turno}', '[]'::jsonb, true);
    v_state := jsonb_set(v_state, '{mandos_por_turno}', '{}'::jsonb, true);
    v_state := jsonb_set(v_state, '{mandos_usados}', '[]'::jsonb, true);
  END IF;

  UPDATE public.partidas
  SET fase = v_next_phase,
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', v_next_phase, 'mazo_estado', v_state);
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

  v_blue_player := NULLIF(v_state ->> 'jugador_azul_id', '')::uuid;
  IF v_blue_player IS NULL THEN
    v_blue_player := NULLIF(v_state ->> 'jugador_aportador_id', '')::uuid;
  END IF;
  IF v_blue_player IS NULL THEN
    SELECT participant.jugador_id INTO v_blue_player
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id AND participant.asiento = 1;
  END IF;

  v_red_player := NULLIF(v_state ->> 'jugador_rojo_id', '')::uuid;
  IF v_red_player IS NULL THEN
    SELECT participant.jugador_id INTO v_red_player
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id <> v_blue_player;
  END IF;
  IF v_blue_player IS NULL OR v_red_player IS NULL THEN
    RAISE EXCEPTION 'La partida necesita dos jugadores';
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
  v_state := jsonb_set(v_state, '{jugador_azul_id}', to_jsonb(v_blue_player::text), true);
  v_state := jsonb_set(v_state, '{jugador_rojo_id}', to_jsonb(v_red_player::text), true);
  v_state := jsonb_set(v_state, '{fila}', v_cards, true);
  v_state := jsonb_set(v_state, '{descartadas}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{cartas_vetadas}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{cartas_finales}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{origen_seleccion_mazo}', '"veto"'::jsonb, true);
  v_state := jsonb_set(v_state, '{turnos}', v_turns, true);
  v_state := jsonb_set(v_state, '{indice_turno}', '0'::jsonb, true);
  v_state := jsonb_set(v_state, '{acciones}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{turno_actual}', '1'::jsonb, true);
  v_state := jsonb_set(v_state, '{activaciones_turno}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{mandos_por_turno}', '{}'::jsonb, true);
  v_state := jsonb_set(v_state, '{mandos_usados}', '[]'::jsonb, true);

  UPDATE public.partidas
  SET fase = 'mazo_batalla',
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'mazo_batalla', 'mazo_estado', v_state);
END;
$$;

CREATE OR REPLACE FUNCTION public.sortear_mazo_partida(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state jsonb;
  v_final_cards jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  SELECT match.mazo_estado INTO v_state
  FROM public.partidas AS match
  WHERE match.id = p_partida_id AND match.fase = 'mazo_batalla'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El sorteo solo se puede hacer antes de empezar la partida';
  END IF;

  WITH candidates AS (
    SELECT item.value,
      CASE
        WHEN translate(lower(COALESCE(NULLIF(item.value ->> 'subtipo', ''), 'mision')), 'áéíóú', 'aeiou')
          IN ('mision', 'objetivo') THEN 'mision'
        ELSE translate(lower(COALESCE(NULLIF(item.value ->> 'subtipo', ''), 'mision')), 'áéíóú', 'aeiou')
      END AS fila
    FROM jsonb_array_elements(COALESCE(v_state -> 'cartas', v_state -> 'fila', '[]'::jsonb))
      AS item(value)
    WHERE NULLIF(item.value ->> 'carta_id', '') IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(COALESCE(v_state -> 'cartas_vetadas', '[]'::jsonb)) AS banned(value)
        WHERE banned.value ->> 'carta_id' = item.value ->> 'carta_id'
      )
  ),
  chosen AS (
    SELECT DISTINCT ON (candidates.fila) candidates.fila, candidates.value
    FROM candidates
    WHERE candidates.fila IN ('despliegue', 'mision', 'condicion')
    ORDER BY candidates.fila, random()
  )
  SELECT COALESCE(jsonb_agg(
    chosen.value || jsonb_build_object('estado', 'activa')
    ORDER BY CASE chosen.fila
      WHEN 'despliegue' THEN 1
      WHEN 'mision' THEN 2
      WHEN 'condicion' THEN 3
    END
  ), '[]'::jsonb)
  INTO v_final_cards
  FROM chosen;

  v_state := jsonb_set(v_state, '{cartas_finales}', COALESCE(v_final_cards, '[]'::jsonb), true);
  v_state := jsonb_set(v_state, '{origen_seleccion_mazo}', '"azar"'::jsonb, true);
  v_state := jsonb_set(v_state, '{turno_actual}', '1'::jsonb, true);

  UPDATE public.partidas
  SET mazo_estado = v_state, updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('mazo_estado', v_state);
END;
$$;

CREATE OR REPLACE FUNCTION public.confirmar_sorteo_mazo_partida(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  SELECT match.mazo_estado INTO v_state
  FROM public.partidas AS match
  WHERE match.id = p_partida_id AND match.fase = 'mazo_batalla'
  FOR UPDATE;

  IF NOT FOUND OR v_state ->> 'origen_seleccion_mazo' <> 'azar' THEN
    RAISE EXCEPTION 'Primero debes sortear las cartas del mazo de batalla';
  END IF;

  v_state := jsonb_set(v_state, '{indice_turno}', to_jsonb(jsonb_array_length(COALESCE(v_state -> 'turnos', '[]'::jsonb))), true);
  v_state := jsonb_set(v_state, '{turno_actual}', '1'::jsonb, true);
  v_state := jsonb_set(v_state, '{activaciones_turno}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{mandos_por_turno}', '{}'::jsonb, true);
  v_state := jsonb_set(v_state, '{mandos_usados}', '[]'::jsonb, true);

  UPDATE public.partidas
  SET fase = 'en_curso',
      mazo_estado = v_state,
      updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'en_curso', 'mazo_estado', v_state);
END;
$$;

CREATE OR REPLACE FUNCTION public.actualizar_turno_partida(
  p_partida_id uuid,
  p_accion text,
  p_indice_unidad integer DEFAULT NULL,
  p_carta_mando_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state jsonb;
  v_turn_number integer;
  v_turn_key text;
  v_turn_choices jsonb;
  v_activations jsonb;
  v_used_commands jsonb;
  v_content jsonb;
  v_command jsonb;
  v_list_unit jsonb;
  v_required_units integer;
  v_activated_units integer;
  v_participant record;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  SELECT match.mazo_estado INTO v_state
  FROM public.partidas AS match
  WHERE match.id = p_partida_id AND match.fase = 'en_curso'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'La partida no está en curso';
  END IF;

  v_turn_number := GREATEST(COALESCE((v_state ->> 'turno_actual')::integer, 1), 1);
  v_turn_key := v_turn_number::text;
  v_turn_choices := COALESCE(v_state -> 'mandos_por_turno' -> v_turn_key, '{}'::jsonb);
  v_activations := COALESCE(v_state -> 'activaciones_turno', '[]'::jsonb);
  v_used_commands := COALESCE(v_state -> 'mandos_usados', '[]'::jsonb);

  IF p_accion = 'elegir_mando' THEN
    IF p_carta_mando_id IS NULL THEN
      RAISE EXCEPTION 'Selecciona una carta de mando';
    END IF;

    SELECT army.contenido INTO v_content
    FROM public.partida_participantes AS participant
    JOIN public.ejercitos AS army ON army.id = participant.lista_id
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
      AND army.user_id = auth.uid();

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se encontró tu lista de partida';
    END IF;

    SELECT item.value INTO v_command
    FROM jsonb_array_elements(
      CASE WHEN jsonb_typeof(v_content -> 'mazo_mando') = 'array'
        THEN v_content -> 'mazo_mando' ELSE '[]'::jsonb END
    ) AS item(value)
    WHERE item.value ->> 'carta_id' = p_carta_mando_id::text
    LIMIT 1;

    IF v_command IS NULL THEN
      RAISE EXCEPTION 'Solo puedes elegir cartas de mando de tu propia lista';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_used_commands) AS used(value)
      WHERE used.value ->> 'jugador_id' = auth.uid()::text
        AND used.value ->> 'carta_id' = p_carta_mando_id::text
    ) THEN
      RAISE EXCEPTION 'Esa carta de mando ya se usó en un turno anterior';
    END IF;

    v_turn_choices := jsonb_set(
      v_turn_choices,
      ARRAY[auth.uid()::text],
      jsonb_build_object(
        'carta_id', p_carta_mando_id,
        'nombre', COALESCE(NULLIF(v_command ->> 'nombre', ''), 'Carta de mando'),
        'prioridad', CASE WHEN v_command ->> 'prioridad' ~ '^[1-4]$'
          THEN (v_command ->> 'prioridad')::integer ELSE 4 END
      ),
      true
    );
    v_state := jsonb_set(
      v_state,
      '{mandos_por_turno}',
      COALESCE(v_state -> 'mandos_por_turno', '{}'::jsonb),
      true
    );
    v_state := jsonb_set(v_state, ARRAY['mandos_por_turno', v_turn_key], v_turn_choices, true);
  ELSIF p_accion = 'alternar_activacion' THEN
    IF p_indice_unidad IS NULL OR p_indice_unidad < 0 THEN
      RAISE EXCEPTION 'Selecciona una unidad válida';
    END IF;

    IF (SELECT count(*) FROM jsonb_each(v_turn_choices)) < 2 THEN
      RAISE EXCEPTION 'Ambos jugadores deben elegir una carta de mando antes de activar unidades';
    END IF;

    SELECT army.contenido INTO v_content
    FROM public.partida_participantes AS participant
    JOIN public.ejercitos AS army ON army.id = participant.lista_id
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
      AND army.user_id = auth.uid();

    IF NOT FOUND THEN
      RAISE EXCEPTION 'No se encontró tu lista de partida';
    END IF;
    IF COALESCE(jsonb_typeof(v_content -> 'unidades'), '') <> 'array' THEN
      RAISE EXCEPTION 'Tu lista no contiene unidades válidas';
    END IF;
    IF p_indice_unidad >= jsonb_array_length(v_content -> 'unidades') THEN
      RAISE EXCEPTION 'La unidad seleccionada no pertenece a tu lista';
    END IF;

    v_list_unit := v_content -> 'unidades' -> p_indice_unidad;
    IF jsonb_typeof(v_list_unit) <> 'object' THEN
      RAISE EXCEPTION 'La unidad seleccionada no es válida';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM jsonb_array_elements(v_activations) AS activation(value)
      WHERE activation.value ->> 'jugador_id' = auth.uid()::text
        AND activation.value ->> 'unidad_indice' = p_indice_unidad::text
    ) THEN
      SELECT COALESCE(jsonb_agg(activation.value ORDER BY activation.ordinality), '[]'::jsonb)
      INTO v_activations
      FROM jsonb_array_elements(v_activations) WITH ORDINALITY AS activation(value, ordinality)
      WHERE NOT (
        activation.value ->> 'jugador_id' = auth.uid()::text
        AND activation.value ->> 'unidad_indice' = p_indice_unidad::text
      );
    ELSE
      v_activations := v_activations || jsonb_build_array(jsonb_build_object(
        'jugador_id', auth.uid(),
        'unidad_indice', p_indice_unidad
      ));
    END IF;
    v_state := jsonb_set(v_state, '{activaciones_turno}', v_activations, true);
  ELSIF p_accion = 'siguiente_turno' THEN
    IF (SELECT count(*) FROM jsonb_each(v_turn_choices)) < 2 THEN
      RAISE EXCEPTION 'Ambos jugadores deben elegir una carta de mando antes de avanzar';
    END IF;

    FOR v_participant IN
      SELECT participant.jugador_id, army.contenido
      FROM public.partida_participantes AS participant
      JOIN public.ejercitos AS army ON army.id = participant.lista_id
      WHERE participant.partida_id = p_partida_id
      ORDER BY participant.asiento
    LOOP
      IF jsonb_typeof(v_participant.contenido -> 'unidades') = 'array' THEN
        v_required_units := jsonb_array_length(v_participant.contenido -> 'unidades');
      ELSE
        v_required_units := 0;
      END IF;

      SELECT count(DISTINCT activation.value ->> 'unidad_indice')
      INTO v_activated_units
      FROM jsonb_array_elements(v_activations) AS activation(value)
      WHERE activation.value ->> 'jugador_id' = v_participant.jugador_id::text;

      IF v_activated_units < v_required_units THEN
        RAISE EXCEPTION 'Todas las unidades de ambos jugadores deben activarse antes de avanzar';
      END IF;

      IF v_turn_choices -> v_participant.jugador_id::text IS NULL THEN
        RAISE EXCEPTION 'Ambos jugadores deben elegir una carta de mando antes de avanzar';
      END IF;

      v_command := v_turn_choices -> v_participant.jugador_id::text;
      v_used_commands := v_used_commands || jsonb_build_array(jsonb_build_object(
        'jugador_id', v_participant.jugador_id,
        'carta_id', v_command ->> 'carta_id',
        'nombre', v_command ->> 'nombre',
        'turno', v_turn_number
      ));
    END LOOP;

    v_state := jsonb_set(v_state, '{mandos_usados}', v_used_commands, true);
    v_state := jsonb_set(v_state, '{turno_actual}', to_jsonb(v_turn_number + 1), true);
    v_state := jsonb_set(v_state, '{activaciones_turno}', '[]'::jsonb, true);
  ELSE
    RAISE EXCEPTION 'Acción de turno no válida';
  END IF;

  UPDATE public.partidas
  SET mazo_estado = v_state, updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'en_curso', 'mazo_estado', v_state);
END;
$$;

CREATE OR REPLACE FUNCTION public.reiniciar_mandos_partida(p_partida_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_state jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.partida_participantes AS participant
    WHERE participant.partida_id = p_partida_id
      AND participant.jugador_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'No participas en esta partida';
  END IF;

  SELECT match.mazo_estado INTO v_state
  FROM public.partidas AS match
  WHERE match.id = p_partida_id AND match.fase = 'en_curso'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo puedes reiniciar los mandos durante una partida activa';
  END IF;

  v_state := jsonb_set(v_state, '{mandos_por_turno}', '{}'::jsonb, true);
  v_state := jsonb_set(v_state, '{mandos_usados}', '[]'::jsonb, true);
  v_state := jsonb_set(v_state, '{activaciones_turno}', '[]'::jsonb, true);

  UPDATE public.partidas
  SET mazo_estado = v_state, updated_at = now()
  WHERE partidas.id = p_partida_id;

  RETURN jsonb_build_object('fase', 'en_curso', 'mazo_estado', v_state);
END;
$$;

REVOKE ALL ON FUNCTION public.sortear_mazo_partida(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirmar_sorteo_mazo_partida(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.actualizar_turno_partida(uuid, text, integer, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reiniciar_mandos_partida(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sortear_mazo_partida(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_sorteo_mazo_partida(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.actualizar_turno_partida(uuid, text, integer, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reiniciar_mandos_partida(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
