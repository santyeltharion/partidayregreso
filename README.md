This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Supabase y panel de administración

Define `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env.local` (usa la clave `anon`/publishable, nunca una clave `service_role`). El cliente de Supabase se comparte desde `lib/supabase.ts`.

La ruta `/admin` requiere inicio de sesión con correo y contraseña de Supabase Auth. Incluye pestañas para gestionar ejércitos (tabla `facciones`), cartas, entradas del blog y las marcas de listas guardadas en `ejercitos`. La consulta pública `/ejercitos`, el catálogo `/cartas`, el blog `/blog` y el creador `/listas` consultan esas mismas tablas.

El proyecto espera el esquema activo:

- `facciones`: `id`, `nombre`, `slug`, `bando` (`luz`/`oscuridad`), `icono_url`, `imagen_portada_url`, `color_hex`, `descripcion`, `aliados` (`text[]`).
- `cartas`: `id`, `nombre`, `es_unica`, `tipo_carta` (`unidad`, `mejora`, `mando`, `batalla_escaramuza`, `carta_asociada_mazo_batalla`, `defecto`), `faccion` (slug, array JSON de slugs serializado como texto o `null`), `puntos`, `imagen_url`, `reglas_texto`, `datos` (`jsonb`).
- `entradas_blog`: `id`, `titulo`, `slug`, `resumen`, `contenido`, `imagen_url`, `publicado`, `created_at`.
- `ejercitos`: `id`, `user_id`, `nombre`, `modo`, `faccion`, `limite_puntos`, `contenido` (`jsonb`). Las marcas `es_oficial` y `es_destacada` se almacenan dentro de ese JSONB, sin columnas adicionales. `user_id` referencia al propietario de Supabase Auth; solo las filas antiguas pueden tenerlo en `NULL`.

El JSONB `ejercitos.contenido` conserva `unidades`, `mazo_mando` y `notas`; ahora también puede guardar `objetivo_id` y `despliegue_id` como IDs opcionales de cartas de misión/condición y despliegue. Los campos nuevos son compatibles con listas antiguas que no los tengan.

El estado de veto, sorteo, turnos, activaciones y mandos elegidos de una partida se guarda en `partidas.mazo_estado` (`jsonb`). Para habilitar la asignación automática de Jugador Azul, el sorteo del mazo y el flujo de turnos, aplica la migración `supabase/migrations/20270102103000_active_match_turns.sql` en Supabase.

Los campos de `cartas.datos` siguen las estructuras compartidas para cada tipo; en unidades, `categoria` y `mejoras_slots` (objeto de slug a cantidad) alimentan el creador de listas. `ranuras_mejora` se conserva como formato compatible con cartas existentes. En el esquema SQL, `public.cartas` solo necesita las columnas enumeradas arriba: no se añadieron columnas ni migraciones SQL para iconos, incrementos o armas; esos datos se guardan en `cartas.datos` (`jsonb`). Para unidades, `datos.tipo_unidad` usa Infantería, Bestia, Caballería, Monstruo, Máquina de asedio o Carro de guerra; valores históricos distintos se conservan al editar. `datos.defensa` es un campo heredado que ya no se muestra y se guarda como `null`; `datos.tipo_dado_defensa` admite `blanco` o `rojo` y usa blanco como valor predeterminado. `cartas.imagen_url` guarda la imagen completa de la carta y `datos.icono_url` el retrato circular; en unidades antiguas sin esa clave, la interfaz usa `imagen_url` como respaldo. En mejoras, `datos.icono_url` es opcional y, si falta, se usa el icono de su categoría. `datos.incrementos_ataque` y `datos.incrementos_defensa` guardan sus opciones seleccionadas. `datos.armas` contiene objetos con `nombre`, `tipo_ataque`, `alcance` (mínimo-máximo para ataques a distancia), `dados` (conteos blanco/rojo/negro), `reglas` y `gana_incremento_impacto` (booleano por arma); el editor también acepta el formato anterior de armas. Las reglas de unidades se guardan en JSONB: `depende_de` y `imposible_si` contienen IDs de cartas; `es_aliado`, `es_contrapartida`, `tiene_defecto` y `es_comandante_campo` son booleanos; `mejoras_permitidas` es una lista de IDs de cartas de mejora. Si `mejoras_permitidas` está ausente o vacía, se permiten todas las mejoras que encajen en las ranuras. Los slugs guardados en `facciones.aliados` delimitan las alianzas admitidas entre ejércitos.

Los alcances de armas aceptan fracciones como `1/2` y decimales con punto o coma; se normalizan a números dentro de `cartas.datos` (`jsonb`), así que no requieren cambio SQL ni migración.

Las cartas de mando pueden guardar `datos.icono_url` para el icono circular y `datos.reglas_especiales` como lista de IDs del catálogo `lib/special-rules.ts`; no requieren columnas ni migraciones SQL. Las cartas asociadas al mazo de batalla guardan únicamente el icono circular en `datos.icono_url` y la imagen completa en `imagen_url`; tampoco requieren columnas nuevas. Los mandos antiguos conservan `datos.texto_ordenes` y `reglas_texto` al editarse, aunque ya no se muestran como campos editables.

Las mejoras guardan `datos.cambios_ranuras` como un objeto JSONB de slug de categoría a entero con signo; los valores positivos añaden ranuras y los negativos las quitan. `datos.otorga_ranuras` se mantiene como lista heredada de ranuras positivas para compatibilidad con datos previos. `datos.aliados_conveniencia` es una lista JSONB de IDs de unidades, mientras que `datos.es_comandante_campo` sigue siendo booleano; también se acepta el booleano histórico de `datos.aliados_conveniencia` al leer datos antiguos y se conserva como `datos.aliados_conveniencia_legacy` al editar. `datos.incompatible_con` es una lista de IDs de cartas (unidades o mejoras). `datos.sequito` es una lista opcional de IDs de cartas de unidad o mejora. Las mejoras antiguas que incluyan `datos.restricciones` o `datos.es_heroe` conservan esos valores al editarse, aunque ya no se muestran en el formulario. No se requieren columnas ni migraciones SQL.

Las cartas comunes pueden guardar `faccion` como `NULL` y aparecen también al consultar un ejército o crear una lista; una carta también puede pertenecer a varios ejércitos. El editor serializa esas adscripciones como un array JSON dentro de la columna textual existente; al leer, conserva la compatibilidad con cartas antiguas cuyo `faccion` contiene un solo slug. No requiere cambio de esquema ni migración SQL. Las cartas de unidad y mejora pueden guardar `datos.tiene_reverso` y `datos.reverso_url`; la URL es opcional y usa el bucket existente `imagenes-cartas`. Para unidades, `datos.armas_reverso` reutiliza la estructura de `datos.armas` y `datos.reglas_especiales_reverso` guarda IDs del catálogo de reglas especiales. Estos campos se almacenan en JSONB, no requieren columna ni migración nueva, y el modal muestra los datos del reverso al girar la carta. Al editar, los reversos antiguos se detectan por su URL o datos existentes; el texto legado en `datos.reverso_texto`, `datos.texto_reverso`, `datos.reglas_reverso` o `datos.reverso_reglas` se sigue mostrando. Sin datos ni imagen de reverso, la carta se muestra como hasta ahora.

Las imágenes de cartas usan su proporción original con `object-contain`: unidad y carta de batalla con `datos.modo = "batalla"` usan `1063x768`; mejora usa `496x768`; mando, defecto y escaramuza usan `768x1063`. Si una carta de batalla tiene `datos.modo = "ambos"` o no declara modo, se conserva el formato vertical como fallback. La misma proporción se aplica al anverso y al reverso.

El catálogo de reglas especiales se define en `lib/special-rules.ts`; no incluye reglas raciales ni referencias a páginas del reglamento. En las unidades y mandos, `datos.reglas_especiales` guarda una lista de IDs seleccionados y conserva IDs heredados desconocidos al editar; no requiere columnas ni migraciones SQL. El catálogo editable y tipado de palabras clave está en `lib/keywords.ts`; `datos.palabras_clave` guarda sus IDs en un array JSONB. Al leer cartas antiguas se aceptan nombres, etiquetas y valores no catalogados, que se conservan al editar. `datos.solitario` es un booleano opcional de unidad que, si falta, se interpreta como falso. No se requieren columnas ni migraciones SQL.

Para almacenar las portadas de ejércitos, aplica la migración `supabase/migrations/20261224160000_add_faction_cover.sql` (añade `imagen_portada_url` a `public.facciones`). Los slugs se generan automáticamente al crear un ejército y se conservan al editarlo para no romper las referencias de cartas y listas.

Crea el bucket público `imagenes-cartas` para que las imágenes puedan tener URL pública. Activa RLS en las tablas: lectura pública para el catálogo, los ejércitos y las entradas publicadas; escritura de `facciones`, `cartas`, `entradas_blog` y `storage.objects` reservada a administradores (por ejemplo, con el claim de `app_metadata` `role = 'admin'`). La autenticación visual no sustituye a RLS.

Aplica `supabase/migrations/20261225131000_isolate_saved_armies.sql` para añadir `ejercitos.user_id` y reemplazar las políticas anteriores. `/listas` crea una sesión anónima de Supabase Auth cuando no hay sesión existente; habilita **Anonymous Sign-Ins** en Authentication → Sign In / Providers. Las filas nuevas se leen, insertan, actualizan y borran solo si `user_id = auth.uid()`. Las listas antiguas sin propietario quedan invisibles para usuarios normales y solo son accesibles a administradores; no se asignan automáticamente para evitar exponer datos a una persona incorrecta. Las marcas `es_oficial` y `es_destacada` solo pueden establecerse mediante la política administrativa (`app_metadata.role = 'admin'`). Los roles `anon` no tienen acceso a `ejercitos`; esto no modifica el acceso público a las tablas de cartas, facciones o reglas. Las sesiones anónimas se guardan en el navegador; borrar los datos del navegador elimina la posibilidad de recuperar esa identidad anónima.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
