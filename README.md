This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Panel de administración de cartas

La ruta `/admin` inicia sesión con Supabase Auth (correo y contraseña) y permite crear, editar y borrar registros de `cartas`. Para habilitarla:

1. Define `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` en `.env.local`. Usa la clave anon/public, nunca la `service_role`.
2. Crea en Supabase una tabla `cartas` con una columna primaria `id` (por ejemplo, UUID con `gen_random_uuid()`), además de `nombre` (texto), `tipo` (texto), `faccion` (texto), `puntos` (numérico), `reglas` (texto) e `imagen_url` (texto).
3. Crea el bucket `imagenes-cartas` y configúralo como público para que las URL de imagen se puedan mostrar. La carga, actualización y borrado de objetos deben quedar limitados a administradores.
4. Crea las cuentas administrativas desde Supabase Auth. Activa RLS en `cartas` y `storage.objects` y crea políticas que permitan cambios solo a esas cuentas; no concedas permisos de escritura a cualquier usuario autenticado. Por ejemplo, las políticas pueden comprobar el claim no editable por el usuario `auth.jwt() -> 'app_metadata' ->> 'role' = 'admin'`.

El panel no contiene secretos y la comprobación de sesión en la interfaz no sustituye a RLS: las políticas de la base de datos y de Storage son las que protegen los datos y las imágenes.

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
