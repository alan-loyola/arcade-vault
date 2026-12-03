# SPEC 11 — Autenticación: OAuth (Google y GitHub) y recuperación de contraseña

> **Estado:** Aprobado
> **Depende de:** SPEC 04
> **Fecha:** 2026-12-03
> **Objetivo:** Ampliar la autenticación de Supabase con inicio de sesión mediante Google y GitHub (botones de `/auth` hoy inertes) y con recuperación de contraseña por enlace de correo, sin cambiar el login por correo y contraseña existente.

---

## Por qué existe este spec

SPEC 04 dejó funcionando el registro, el inicio y el cierre de sesión con correo y contraseña, el refresco de sesión en `proxy.ts` y el guardado de puntuaciones solo con sesión. Dejó explícitamente fuera OAuth y la recuperación de contraseña: los botones GOOGLE y GITHUB de `components/auth-form.tsx` no hacen nada y quien olvida su contraseña pierde la cuenta (y sus puntuaciones). Este spec cubre ambos huecos con una pieza común: la ruta `/auth/callback`, que intercambia el `code` de Supabase (PKCE) por una sesión.

---

## Alcance

**Dentro:**

- Ruta `app/auth/callback/route.ts` (Route Handler `GET`): recibe `code` y `next`, llama a `supabase.auth.exchangeCodeForSession(code)` y redirige a `next` (solo rutas internas) o a `/auth` con error si falla.
- Server Action `signInWithProvider(provider)` en `app/auth/actions.ts`: llama a `supabase.auth.signInWithOAuth({ provider, options: { redirectTo } })` y redirige a la URL devuelta. `redirectTo` = `<origen>/auth/callback?next=/juegos`, con el origen leído de las cabeceras de la petición.
- Conectar los botones `GOOGLE` y `GITHUB` de `components/auth-form.tsx` a esa acción (formulario por botón, estado pendiente).
- Migración que reemplaza `handle_new_user()` para que, si `raw_user_meta_data->>'username'` no viene (caso OAuth), **autogenere** un `username` válido y único: base saneada (`[A-Za-z0-9_]`, máx. 8 caracteres, `jugador` si queda de menos de 3) + `_` + sufijo hexadecimal derivado del `id`, reintentando con otro sufijo si choca. Con `username` en los metadatos (registro por correo) el comportamiento no cambia.
- Vinculación automática de identidades con el mismo correo verificado (comportamiento por defecto de Supabase): una persona, una cuenta, sus mismas puntuaciones.
- Recuperación de contraseña:
  - Enlace "¿OLVIDASTE TU CONTRASEÑA?" en la pestaña INICIAR SESIÓN que abre una vista de `/auth` para pedir el correo.
  - Server Action `requestPasswordReset` que llama a `resetPasswordForEmail(email, { redirectTo: <origen>/auth/callback?next=/auth/restablecer })`.
  - Página `app/auth/restablecer/page.tsx` con formulario de nueva contraseña (mín. 8, confirmación) y Server Action `updatePassword` que usa `supabase.auth.updateUser({ password })`; tras el éxito redirige a `/juegos`.
  - Sin sesión de recuperación válida (enlace caducado o acceso directo), `/auth/restablecer` redirige a `/auth` con aviso.
- Ajuste de `proxy.ts` solo si hace falta: `/auth/callback` y `/auth/restablecer` no deben redirigirse a `/juegos` aunque haya sesión (hoy solo se redirige la ruta exacta `/auth`; verificar).
- Mensajes de error visibles en español y en mayúsculas, con el estilo existente de `AuthState`.
- Documentar en el spec y en `.env.example` los pasos manuales de configuración (no son código): proveedores y URLs de redirección en Supabase.

**Fuera de alcance (para otros specs):**

- Pantalla para elegir o editar el nombre de usuario tras OAuth y cualquier página de perfil (cambio de usuario, correo o contraseña con sesión iniciada, borrado de cuenta).
- Confirmación de correo en el registro.
- Otros proveedores (Discord, Apple, etc.) y desvincular identidades.
- Autenticación de dos factores y enlaces mágicos / OTP.
- Rate limiting propio (se usan los límites de Supabase).
- Plantillas de correo personalizadas y SMTP propio (se usa el SMTP por defecto de Supabase).
- Cambios de diseño más allá de los elementos nuevos (enlace de olvido, vista de correo, página de restablecer).
- Tests automatizados.

---

## Modelo de datos

No hay tablas nuevas. Lo único que cambia es la función del trigger de SPEC 04, en `supabase/migrations/<timestamp>_oauth_username.sql` (nombre exacto lo fija `apply_migration`).

```sql
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta_name text := new.raw_user_meta_data ->> 'username';
  base text;
  candidate text;
  attempt int := 0;
begin
  -- Registro por correo: el nombre viene validado desde signUp.
  if meta_name is not null then
    insert into public.profiles (id, username) values (new.id, meta_name);
    return new;
  end if;
  -- OAuth: base saneada a partir de user_name / preferred_username / correo.
  base := regexp_replace(
    coalesce(
      new.raw_user_meta_data ->> 'user_name',
      new.raw_user_meta_data ->> 'preferred_username',
      split_part(new.email, '@', 1)
    ),
    '[^A-Za-z0-9_]', '', 'g'
  );
  base := left(base, 8);
  if length(base) < 3 then base := 'jugador'; end if;
  loop
    candidate := base || '_' || left(md5(new.id::text || attempt::text), 3);
    exit when not exists (
      select 1 from public.profiles where lower(username) = lower(candidate)
    );
    attempt := attempt + 1;
  end loop;
  insert into public.profiles (id, username) values (new.id, candidate);
  return new;
end;
$$;
```

- `base` ≤ 8 + `_` + 3 hex = máx. 12 caracteres, cumple `^[A-Za-z0-9_]{3,12}$`. Los grants y el trigger `on_auth_user_created` de SPEC 04 se mantienen (`create or replace` no los toca).
- Sin cambios en RLS ni en `lib/supabase/database.types.ts` (verificar con `generate_typescript_types`; si no hay diff, no se versiona nada nuevo).

Tipos de aplicación (en `lib/scores.ts`, junto a `AuthState`):

```ts
export type OAuthProvider = "google" | "github";
// AuthState se reutiliza; la solicitud de recuperación añade un estado de éxito:
export type ResetRequestState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "sent" };
```

Convenciones:

- `next` en el callback solo se acepta si empieza por `/` y no por `//` (anti open-redirect); si no, se usa `/juegos`.
- `requestPasswordReset` responde siempre `sent` aunque el correo no exista (no revela qué cuentas hay). Solo valida el formato con la misma `EMAIL_RE` de `signIn`.
- `updatePassword` exige sesión (`getUser()`), contraseña ≥ 8 y confirmación igual; no confía en datos del cliente más allá del formulario.
- Errores de Supabase: `console.error` en servidor y `GENERIC_ERROR` al cliente, como en SPEC 04.
- El origen para `redirectTo` sale de `headers()` (`origin` o `x-forwarded-host` + `x-forwarded-proto`), no de una variable de entorno.

Configuración manual (fuera del repo, documentar en `.env.example` como comentario):

- Supabase → Authentication → Providers: habilitar **Google** y **GitHub** con su Client ID y Secret (apps OAuth creadas en Google Cloud Console y GitHub Developer Settings, con callback `https://kbxoxbvzmrpxytlwpgsd.supabase.co/auth/v1/callback`).
- Supabase → Authentication → URL Configuration: añadir a Redirect URLs `http://localhost:3000/auth/callback` y la URL de producción.

---

## Plan de implementación

Antes del paso 1: leer en `node_modules/next/dist/docs/` lo relativo a Route Handlers, `headers()`, Server Actions y `cacheComponents` (ver CLAUDE.md), y la documentación vigente de Supabase para `signInWithOAuth`, PKCE con `@supabase/ssr` y `resetPasswordForEmail` (MCP `search_docs`). Para las vistas nuevas usar `/frontend-design` (ver CLAUDE.md). Leer `components/auth-form.tsx`, `app/auth/page.tsx` y `proxy.ts`.

1. Aplicar la migración `handle_new_user` con autogeneración de `username`; guardar el SQL en `supabase/migrations/`. Verificación: con `execute_sql` en una transacción con rollback, insertar un `auth.users` sin `username` en metadatos crea un perfil con nombre válido; insertar uno con `username` conserva ese nombre; `get_advisors` (security) sin avisos nuevos; `generate_typescript_types` sin diferencias.
2. Crear `app/auth/callback/route.ts` con el intercambio de `code`, validación de `next` y redirección de error a `/auth?error=...`. Verificación: tipos y `npm run lint`; abrir `/auth/callback` sin `code` redirige a `/auth` con aviso sin lanzar excepción.
3. Añadir `signInWithProvider` a `app/auth/actions.ts` y conectar los botones GOOGLE y GITHUB en `components/auth-form.tsx` con estado pendiente y error visible. Mostrar en `/auth` el aviso cuando llegue `?error=`. Verificación: tipos y lint; el clic redirige al proveedor (requiere la configuración manual del proveedor).
4. Revisar `proxy.ts`: asegurar que `/auth/callback` y `/auth/restablecer` no se redirigen con sesión activa. Verificación: con sesión, abrir `/auth/restablecer` no salta a `/juegos`; `/auth` sigue redirigiendo.
5. Añadir `requestPasswordReset` y la vista "RECUPERAR CONTRASEÑA" en `/auth` (enlace en la pestaña de login, campo Correo, mensaje de enviado, enlace para volver). Verificación: tipos y lint; enviar un correo existente y uno inexistente muestra el mismo mensaje.
6. Crear `app/auth/restablecer/page.tsx` y `updatePassword`: formulario con nueva contraseña y confirmación, redirección a `/auth` sin sesión, redirección a `/juegos` al terminar. Verificación: abrir el enlace del correo lleva a esta página con sesión de recuperación y permite iniciar sesión con la nueva contraseña.
7. Actualizar `.env.example` con los comentarios de configuración manual y, en `CLAUDE.md`, la mención de `/auth/callback` y `/auth/restablecer` en la lista de rutas (solo si el usuario lo aprueba al implementar). Verificación: `git diff` limitado a esos archivos.
8. Revisión final: `npx eslint app components lib proxy.ts`, `npm run build`, flujo completo con Playwright donde sea posible (UI y redirecciones) y comprobación manual del OAuth real y del correo de recuperación en escritorio y móvil.

---

## Criterios de aceptación

- [ ] `npx eslint app components lib proxy.ts` y `npm run build` terminan sin errores.
- [ ] La consola no muestra errores ni avisos de hidratación en `/auth` (ambas pestañas y la vista de recuperación) ni en `/auth/restablecer`.
- [ ] Los botones GOOGLE y GITHUB redirigen al proveedor correspondiente y, tras autorizar, el usuario vuelve a `/juegos` con sesión iniciada.
- [ ] Tras el primer inicio con OAuth existe una fila en `profiles` con un `username` que cumple `^[A-Za-z0-9_]{3,12}$` y el nav lo muestra.
- [ ] Dos cuentas OAuth con la misma base de nombre reciben `username` distintos y no falla el alta.
- [ ] El registro por correo con `username` elegido sigue creando el perfil con ese nombre exacto; "USUARIO YA EN USO" sigue funcionando.
- [ ] Entrar con Google o GitHub con un correo que ya tiene cuenta de correo y contraseña inicia sesión en la misma cuenta (mismo `user_id`, mismas puntuaciones, sin perfil duplicado).
- [ ] Cancelar la autorización en el proveedor o un `code` inválido en `/auth/callback` lleva a `/auth` con un mensaje de error, sin pantalla de error de Next.
- [ ] `/auth/callback?next=https://otro.sitio` y `?next=//otro.sitio` redirigen a `/juegos`, no a un sitio externo.
- [ ] "¿OLVIDASTE TU CONTRASEÑA?" aparece solo en la pestaña INICIAR SESIÓN y abre la vista de recuperación con campo Correo.
- [ ] Enviar un correo con formato inválido muestra error; con formato válido (exista o no la cuenta) muestra el mismo mensaje de "ENLACE ENVIADO".
- [ ] El enlace del correo lleva a `/auth/restablecer` con sesión; una contraseña < 8 o con confirmación distinta muestra error y no cambia nada.
- [ ] Tras restablecer, el usuario queda con sesión en `/juegos` y puede iniciar sesión con la nueva contraseña; la antigua deja de funcionar.
- [ ] Abrir `/auth/restablecer` sin sesión (o con enlace caducado) redirige a `/auth` con aviso.
- [ ] `/auth` con sesión activa sigue redirigiendo a `/juegos`; "JUGAR COMO INVITADO", el login por correo y "CERRAR SESIÓN" funcionan igual que antes.
- [ ] No existe `service_role` ni ningún secreto de proveedor OAuth en el repo ni en el bundle del cliente.
- [ ] `get_advisors` (security) no reporta avisos nuevos y el SQL de la migración está en `supabase/migrations/`.

---

## Decisiones tomadas y descartadas

- **Sí:** OAuth con Google y GitHub, los dos botones ya presentes en la UI. **No:** un solo proveedor ni proveedores adicionales.
- **Sí:** un solo spec para OAuth y recuperación. Comparten `/auth/callback`, `actions.ts` y la misma área (auth). **No:** dividirlo; cada mitad por separado repetiría el callback.
- **Sí:** `username` autogenerado para OAuth desde el trigger. No añade pantallas ni estado intermedio sin perfil. **No:** pantalla de elegir usuario tras el primer login (más rutas y estado "autenticado sin perfil"); la edición del nombre queda para un spec de perfil.
- **Sí:** vinculación automática de identidades por correo verificado (comportamiento nativo de Supabase). Una persona, una cuenta, un historial de puntuaciones. **No:** rechazar el inicio con mensaje (más fricción y código a medida).
- **Sí:** recuperación por enlace de correo con `/auth/callback` y `/auth/restablecer`, reutilizando el flujo PKCE. **No:** OTP de 6 dígitos (obliga a cambiar la plantilla de correo y añadir un paso de verificación).
- **Sí:** respuesta idéntica en la recuperación exista o no el correo. Evita enumerar cuentas.
- **Sí:** origen de `redirectTo` desde las cabeceras. Funciona en local, preview y producción sin variable nueva. **No:** `NEXT_PUBLIC_SITE_URL` (otra variable que mantener).
- **Sí:** `next` restringido a rutas internas. Evita open redirect.
- **Sí:** SMTP por defecto de Supabase. Suficiente para desarrollo. **No:** SMTP propio con Resend en este spec.
- **Sí:** configuración de proveedores y URLs de redirección como paso manual documentado, igual que la confirmación de correo en SPEC 04. El MCP no gestiona esos ajustes de Auth.

---

## Riesgos identificados

| Riesgo                                                                                               | Mitigación                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| El OAuth real no se puede probar sin credenciales de Google/GitHub y sin las URLs permitidas         | Paso manual documentado; Playwright verifica la UI y las redirecciones, y la prueba extremo a extremo se hace a mano antes de aprobar el spec.              |
| Vinculación automática con un correo no verificado permitiría tomar una cuenta ajena                 | Confiar solo en el comportamiento de Supabase (vincula con correo verificado); comprobar en la doc vigente y revisar que GitHub entregue correo verificado. |
| El SMTP por defecto de Supabase tiene límite bajo de envíos y puede entregar a spam                  | Aceptado en desarrollo; si molesta, SMTP propio con Resend en otro spec.                                                                                    |
| El trigger falla en el alta OAuth y el usuario queda sin cuenta (el error de Postgres es opaco)      | Bucle con reintento por colisión, `base` siempre válida y prueba del paso 1 con varios casos (correo con símbolos, muy corto, duplicado).                   |
| El enlace de recuperación abre sesión y un tercero con acceso al correo podría cambiar la contraseña | Inherente al método; el enlace caduca y es de un solo uso (ajustes de Supabase). Sin cambio de correo ni borrado en este spec.                              |
| `proxy.ts` o `cacheComponents` interfieren con el callback o con leer `headers()`                    | Paso 4 revisa el proxy; `headers()` solo en Server Actions y Route Handlers; verificar en `npm run build`.                                                  |
| Open redirect vía `next`                                                                             | Validación estricta (empieza por `/`, no por `//`) con criterio de aceptación explícito.                                                                    |

---

## Qué **no** entra en este spec

- Página de perfil y edición de `username`, correo o contraseña con sesión iniciada.
- Confirmación de correo en el registro.
- Otros proveedores OAuth, desvincular identidades, 2FA, enlaces mágicos y OTP.
- SMTP propio y plantillas de correo personalizadas.
- Rate limiting propio.
- Tests automatizados.

Cada uno de esos, si llega, va en su propio spec.
