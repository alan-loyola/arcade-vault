# SPEC 12 — Seguridad básica: RLS, cabeceras HTTP y endurecimiento de Auth

> **Estado:** Aprobado
> **Depende de:** SPEC 04, SPEC 11
> **Fecha:** 2026-12-03
> **Objetivo:** Cerrar los puntos del checklist `references/security/security-checklist.md` (RLS verificado, funciones `SECURITY DEFINER` no expuestas, cabeceras de seguridad en Next.js y ajustes de Auth de Supabase y una contraseña robusta validada por expresión regular en cliente y servidor) sin cambiar el resto del comportamiento visible de la plataforma.

---

## Por qué existe este spec

El checklist de seguridad y el asesor de Supabase (`get_advisors`, tipo security) señalan tres avisos WARN y cinco puntos de endurecimiento. Parte del trabajo ya está hecho (RLS activo, contraseña mínima validada en el código); otra parte es código nuevo (cabeceras, migración) y otra solo se puede hacer en el panel de Supabase, porque el MCP no gestiona los ajustes de Auth. Este spec registra qué estaba hecho, qué se cambia y qué queda como paso manual.

Estado verificado el 2026-12-03 con `execute_sql`:

- RLS activo en `games`, `scores` y `profiles`. Políticas: `games_select_public`, `profiles_select_public`, `scores_select_public` (SELECT) y `scores_insert_own` (INSERT, rol `authenticated`). No hay políticas de UPDATE ni DELETE, así que esas operaciones quedan denegadas.
- `game_stats` y `global_ranking` son vistas con `security_invoker` (no llevan RLS propio).
- `public.rls_auto_enable()` es la función de un event trigger (`SECURITY DEFINER`, `search_path = pg_catalog`) y `anon` y `authenticated` pueden ejecutarla por RPC (`/rest/v1/rpc/rls_auto_enable`). Origen de los 2 avisos WARN.
- `app/auth/actions.ts` ya valida `MIN_PASSWORD = 8` en `signUp` y en `updatePassword`, y `components/auth-form.tsx` usa `minLength={8}` en el registro.
- `next.config.ts` no define `headers`.
- Hoy la única regla de contraseña es la longitud (≥ 8). No hay exigencia de minúsculas, mayúsculas, dígitos ni símbolos, y `components/auth-form.tsx` y `components/reset-password-form.tsx` solo se apoyan en el error que devuelva el servidor.

---

## Alcance

**Dentro:**

- Migración `supabase/migrations/<timestamp>_revoke_rls_auto_enable.sql` que revoca `EXECUTE` de `public.rls_auto_enable()` a `PUBLIC`, `anon` y `authenticated`. Con esto desaparecen los avisos `anon_security_definer_function_executable` y `authenticated_security_definer_function_executable`.
- Comprobación de RLS en `games` y `scores`: verificar que está activo y que las políticas coinciden con lo esperado. Si faltara algo, se corrige en la misma migración; hoy no falta nada.
- Cabeceras de seguridad en `next.config.ts` mediante `headers()`, para `source: "/(.*)"`:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
- Validar que las cabeceras no rompen nada: OAuth (`/auth/callback`), formulario de contacto, fuentes de `next/font`, imágenes y juegos en canvas.
- Validación de complejidad de contraseña con expresión regular: mínimo 8 caracteres, al menos una minúscula, una mayúscula, un dígito y un símbolo. Vive en un módulo compartido `lib/password.ts` (sin `server-only`) que usan el cliente y el servidor.
- Aplicar esa validación en:
  - Server Actions `signUp` y `updatePassword` de `app/auth/actions.ts` (autoridad final, sustituye al chequeo de solo longitud).
  - Formulario de registro (pestaña CREAR CUENTA) de `components/auth-form.tsx`.
  - Formulario de nueva contraseña `components/reset-password-form.tsx` (`/auth/restablecer`).
- Cambios de UI en esos dos formularios (usar `/frontend-design`, estilo existente en mayúsculas y `neon-magenta` para errores):
  - Lista de requisitos bajo el campo contraseña que se marca en vivo (8 caracteres, minúscula, mayúscula, dígito, símbolo).
  - Si la contraseña no cumple la expresión regular al enviar, se muestra un mensaje de error y **no se invoca la Server Action** (no se manda a autenticar una contraseña que se sabe que no pasará).
- Alinear el ajuste manual de Supabase con la misma regla: Authentication → Password requirements = "Lowercase, uppercase letters, digits and symbols".
- Pasos manuales en el panel de Supabase, documentados en `.env.example` junto a los de SPEC 11:
  1. Authentication → Sign In / Providers → Email → **Minimum password length = 8**.
  2. Authentication → Rate Limits → limitar **sign-ups e inicios de sesión por IP** (valor orientativo: 10 por hora y por IP para registros).
  3. Authentication → Sign In / Providers → Email → **Prevent use of leaked passwords**. Requiere plan Pro; en plan Free queda como pendiente documentado.
- Volver a ejecutar `get_advisors` (security) y dejar el resultado esperado en los criterios de aceptación.

**Fuera de alcance (para otros specs):**

- `Content-Security-Policy`, `Permissions-Policy` y `Strict-Transport-Security`. El CSP con `cacheComponents`, scripts en línea de Next, Google Fonts, Supabase y OAuth puede romper la app y merece su propio spec.
- Validar la complejidad en el inicio de sesión (`signIn`): las cuentas existentes pueden tener contraseñas anteriores a esta regla y no deben quedar bloqueadas.
- Forzar el cambio de contraseña a usuarios existentes, medidor de fuerza (zxcvbn) y sugerencia de contraseñas.
- Rate limiting propio en la aplicación (se usan los límites de Supabase).
- Políticas RLS nuevas de UPDATE o DELETE, o cambios en las existentes.
- CAPTCHA en registro (hCaptcha o Turnstile), 2FA y confirmación de correo.
- Auditoría de dependencias, escaneo de secretos y revisión de la validación de `saveScore` (anti-trampas).
- Mover o eliminar `rls_auto_enable()`.
- Tests automatizados.

---

## Modelo de datos

No hay tablas ni columnas nuevas, ni cambios en `lib/supabase/database.types.ts`. Solo cambian los privilegios de una función.

```sql
-- supabase/migrations/<timestamp>_revoke_rls_auto_enable.sql
-- Es la función de un event trigger: se dispara por DDL, no necesita ser invocable por la API.
revoke execute on function public.rls_auto_enable() from public;
revoke execute on function public.rls_auto_enable() from anon;
revoke execute on function public.rls_auto_enable() from authenticated;
```

Cabeceras en `next.config.ts` (fragmento ilustrativo, el estilo final lo fija el hook de formato):

```ts
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
];
// En nextConfig: headers: async () => [{ source: "/(.*)", headers: securityHeaders }]
```

Módulo compartido de validación (`lib/password.ts`, sin `server-only` para poder importarlo desde Client Components):

```ts
export const MIN_PASSWORD = 8;
// Símbolos = los que acepta Supabase en "Lowercase, uppercase letters, digits and symbols".
export const PASSWORD_RE =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|<>?,./`~]).{8,}$/;
export interface PasswordRule {
  id: string;
  label: string;
  test: (p: string) => boolean;
}
export const PASSWORD_RULES: PasswordRule[] = [
  /* 8 CARACTERES · MINÚSCULA · MAYÚSCULA · NÚMERO · SÍMBOLO */
];
export const PASSWORD_ERROR =
  "LA CONTRASEÑA DEBE TENER 8+ CARACTERES, MINÚSCULA, MAYÚSCULA, NÚMERO Y SÍMBOLO";
export function isStrongPassword(p: string): boolean {
  return PASSWORD_RE.test(p);
}
```

Convenciones:

- `PASSWORD_RE` y `PASSWORD_RULES` describen la misma regla: cada `PasswordRule.test` es una de las condiciones de la expresión, para marcar la lista en vivo sin duplicar criterio. La regla de longitud usa `MIN_PASSWORD`.
- El juego de símbolos es explícito (no `[^A-Za-z0-9]`) para coincidir con el de Supabase; así una contraseña que pasa el cliente no falla luego en Supabase por un "símbolo" que este no reconoce (espacio, `ñ`, emojis).
- `signIn` no usa `PASSWORD_RE`.
- La migración no toca `handle_new_user()`: esa función ya no es ejecutable por `anon` ni `authenticated`.
- `X-Frame-Options: DENY` implica que la web no se puede incrustar en un `<iframe>`. Se verificó que ninguna ruta de la plataforma se usa embebida.
- Los valores de los ajustes manuales se anotan en `.env.example` como comentario; no son variables de entorno.

---

## Plan de implementación

Antes del paso 1: leer en `node_modules/next/dist/docs/` lo relativo a `headers` en `next.config` y su interacción con `cacheComponents` (ver CLAUDE.md), y la documentación vigente de Supabase sobre password security y rate limits (MCP `search_docs`). Leer `next.config.ts`, `app/auth/actions.ts` y `.env.example`.

1. Aplicar la migración de `revoke execute` sobre `rls_auto_enable()` con `apply_migration` y guardar el SQL en `supabase/migrations/`. Verificación: `has_function_privilege('anon', 'public.rls_auto_enable()'::regprocedure, 'execute')` y el equivalente para `authenticated` devuelven `false`; `get_advisors` (security) ya no muestra los avisos 0028 y 0029; el event trigger sigue activo (`select evtname, evtenabled from pg_event_trigger`).
2. Comprobar que el event trigger sigue funcionando: en una transacción con rollback, crear una tabla de prueba en `public` y confirmar que nace con `relrowsecurity = true`. Verificación: resultado `true` y sin tablas residuales.
3. Añadir `securityHeaders` y `headers()` a `next.config.ts`. Verificación: `npx tsc --noEmit` y `npx eslint next.config.ts`.
4. Verificar las cabeceras en ejecución: con `npm run dev` (o `npm run build` y `npm start`), `curl -I` a `/`, `/juegos`, `/auth` y `/salon` muestra las tres cabeceras. Verificación: las tres presentes en las cuatro rutas.
5. Regresión visual y funcional con Playwright: home, `/juegos`, `/juegos/[id]/jugar` de un juego real, `/salon`, `/acerca` y `/auth`. Verificación: consola sin errores ni avisos nuevos, fuentes e imágenes cargan, el juego arranca.
6. Crear `lib/password.ts` con `MIN_PASSWORD`, `PASSWORD_RE`, `PASSWORD_RULES`, `PASSWORD_ERROR` e `isStrongPassword`. Verificación: `npx tsc --noEmit` y `npx eslint lib`; casos manuales en `node` o consola: `Abcdef1!` pasa; `abcdef1!`, `ABCDEF1!`, `Abcdefg!`, `Abcdefg1` y `Ab1!` fallan; `Abcdef1 ` (espacio) y `Abcdeñ1` (sin símbolo válido) fallan.
7. Server Actions: en `app/auth/actions.ts` reemplazar el chequeo de solo longitud por `isStrongPassword` en `signUp` y `updatePassword`, devolviendo `PASSWORD_ERROR`; importar `MIN_PASSWORD` desde `lib/password.ts` y quitar la constante local. `signIn` no cambia. Verificación: tipos y lint; un `signUp` con `abcdefgh` devuelve el error sin llamar a Supabase.
8. UI del registro y de restablecer (`components/auth-form.tsx` y `components/reset-password-form.tsx`): lista de requisitos en vivo bajo el campo contraseña (solo en CREAR CUENTA, no en INICIAR SESIÓN), y en el `submit` comprobar `isStrongPassword(pass)`; si falla, `preventDefault`, mostrar `PASSWORD_ERROR` con el estilo de error existente y **no** llamar a la acción. Usar `/frontend-design`. Verificación en Playwright: con una contraseña débil el envío muestra el error y no se produce ninguna petición de Server Action; con una válida se envía.
9. Documentar en `.env.example` los ajustes manuales de Auth: contraseña mínima, password requirements ("Lowercase, uppercase letters, digits and symbols"), límite de signups por IP y leaked password protection con su requisito de plan Pro. Verificación: `git diff` limitado a `.env.example`.
10. Ejecutar los ajustes manuales en el panel de Supabase y volver a lanzar `get_advisors` (security). Verificación: el único aviso restante, si lo hay, es `auth_leaked_password_protection` por el plan Free, anotado como pendiente.
11. Revisión final: `npx eslint app components lib proxy.ts next.config.ts`, `npm run build`, y flujo de registro, inicio de sesión (incluida una cuenta antigua con contraseña débil), OAuth y recuperación de contraseña sin regresiones.

---

## Criterios de aceptación

- [ ] `npx eslint app components lib proxy.ts next.config.ts` y `npm run build` terminan sin errores.
- [ ] `games`, `scores` y `profiles` tienen `relrowsecurity = true` y las políticas listadas en este spec; no existen políticas de UPDATE ni DELETE sobre `scores`.
- [ ] `anon` y `authenticated` no tienen `EXECUTE` sobre `public.rls_auto_enable()`; llamar a `/rest/v1/rpc/rls_auto_enable` con la clave publicable devuelve error de permisos.
- [ ] El event trigger de `rls_auto_enable` sigue activo: una tabla nueva creada en `public` nace con RLS habilitado.
- [ ] `get_advisors` (security) no reporta `anon_security_definer_function_executable` ni `authenticated_security_definer_function_executable`.
- [ ] `curl -I` a `/`, `/juegos`, `/auth` y `/salon` devuelve `x-content-type-options: nosniff`, `x-frame-options: DENY` y `referrer-policy: strict-origin-when-cross-origin`.
- [ ] La consola no muestra errores nuevos en home, `/juegos`, `/juegos/<id>/jugar`, `/salon`, `/acerca` y `/auth`.
- [ ] `isStrongPassword` devuelve `true` para `Abcdef1!` y `false` para `abcdef1!`, `ABCDEF1!`, `Abcdefg!`, `Abcdefg1`, `Ab1!` (7 o menos caracteres) y una contraseña sin ninguno de los símbolos del juego de Supabase.
- [ ] En CREAR CUENTA, una contraseña que no cumple la expresión regular muestra `PASSWORD_ERROR` al enviar y no se produce ninguna petición de Server Action (verificable en la pestaña de red).
- [ ] En CREAR CUENTA, la lista de requisitos marca en vivo cada condición al escribir y todas quedan marcadas con una contraseña válida.
- [ ] En `/auth/restablecer`, la misma lista y el mismo bloqueo en cliente funcionan; una contraseña válida con confirmación igual cambia la contraseña.
- [ ] El servidor rechaza una contraseña débil aunque se salte el cliente (llamando a `signUp` o `updatePassword` con una débil devuelve `PASSWORD_ERROR` y no crea usuario ni cambia la contraseña).
- [ ] La lista de requisitos y el bloqueo no aparecen en INICIAR SESIÓN; una cuenta existente con contraseña débil sigue iniciando sesión.
- [ ] El registro por correo con una contraseña válida, el login, "JUGAR COMO INVITADO", OAuth y la recuperación de contraseña siguen funcionando.
- [ ] En el panel de Supabase, Minimum password length es 8, Password requirements es "Lowercase, uppercase letters, digits and symbols" y los límites de sign-ups por IP están configurados; todo queda anotado en `.env.example`.
- [ ] Leaked password protection está activado, o queda anotado en `.env.example` como pendiente por requerir plan Pro (si el proyecto sigue en Free).
- [ ] No hay `service_role` ni secretos nuevos en el repo ni en el bundle del cliente.
- [ ] El SQL de la migración está en `supabase/migrations/`.

---

## Decisiones tomadas y descartadas

- **Sí:** `REVOKE EXECUTE` sobre `rls_auto_enable()` para `PUBLIC`, `anon` y `authenticated`. Es la función de un event trigger y se dispara por DDL, no por RPC. Revocar `PUBLIC` también es necesario porque el privilegio por defecto de las funciones es `PUBLIC`. **No:** moverla de esquema o eliminarla. Toca un objeto que no creamos nosotros y pierde la red de seguridad que activa RLS en tablas nuevas.
- **Sí:** pasos manuales documentados para los ajustes de Auth, más validación en código (la de longitud ya existe). El MCP no gestiona esos ajustes; la validación de servidor da defensa en profundidad.
- **Sí:** complejidad de contraseña (minúscula, mayúscula, dígito y símbolo) por expresión regular en un módulo compartido `lib/password.ts`. Una sola fuente de verdad para cliente y servidor. **No:** duplicar la expresión en `actions.ts` y en cada formulario.
- **Sí:** validar en cliente y bloquear el envío con mensaje de error. Evita una ida al servidor y a Supabase con una contraseña que se sabe que será rechazada. **No:** confiar solo en el cliente; el servidor vuelve a validar porque el cliente se puede saltar.
- **Sí:** juego de símbolos explícito, igual al de Supabase. **No:** `[^A-Za-z0-9]`, que acepta espacios o letras con tilde que Supabase no cuenta como símbolo y provocaría un rechazo tardío.
- **Sí:** aplicar la regla solo en registro y restablecer contraseña. **No:** en `signIn`; bloquearía a usuarios con contraseñas creadas antes de esta regla, y el mensaje revelaría la política en vez de "CORREO O CONTRASEÑA INCORRECTOS".
- **Sí:** lista de requisitos en vivo además del mensaje de error. Dice al usuario qué falta antes de enviar. **No:** medidor de fuerza (zxcvbn): otra dependencia sin pedirlo.
- **Sí:** leaked password protection como paso condicionado al plan. En Free no está disponible y no debe bloquear el spec. **No:** exigirlo como criterio bloqueante.
- **Sí:** solo las tres cabeceras del checklist. Bajo riesgo y alto valor (anti MIME sniffing, anti clickjacking, menos fuga de URL). **No:** CSP, HSTS ni `Permissions-Policy` en este spec; el CSP puede romper Next, fuentes, Supabase y OAuth, y HSTS en `localhost` o previews genera efectos persistentes en el navegador.
- **Sí:** cabeceras vía `headers()` de `next.config.ts`. Es lo que pide el checklist y no requiere código en `proxy.ts`. **No:** ponerlas en `proxy.ts`, que ya se ocupa de la sesión y se ejecuta en cada petición.
- **Sí:** límite de signups por IP con los controles de Supabase. **No:** rate limiting propio ni CAPTCHA (otro spec).
- **Sí:** verificar RLS en lugar de reescribirlo. Ya está activo y correcto; tocarlo sin necesidad añade riesgo.

---

## Riesgos identificados

| Riesgo                                                                                      | Mitigación                                                                                                                                             |
| ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Revocar `EXECUTE` deja de activar RLS automático en tablas nuevas                           | El event trigger no depende del privilegio de quien llama; el paso 2 lo comprueba creando una tabla de prueba dentro de una transacción con rollback.  |
| `X-Frame-Options: DENY` rompe algún uso embebido (previsualizaciones, iframes de terceros)  | Verificado que la plataforma no se incrusta; el paso 5 revisa las rutas principales. Si hiciera falta, se cambia a `SAMEORIGIN` y se anota en el spec. |
| `headers()` en `next.config.ts` interactúa con `cacheComponents` o con Turbopack            | Leer la doc de la versión instalada antes del paso 3; verificar con `curl -I` en dev y tras `npm run build`.                                           |
| `Referrer-Policy` afecta al flujo OAuth o a los enlaces de correo                           | `strict-origin-when-cross-origin` mantiene el origen en navegaciones entre sitios; el paso 11 prueba OAuth y recuperación de contraseña.               |
| Límite de signups por IP demasiado bajo bloquea registros legítimos desde redes compartidas | Valor orientativo moderado (10 por hora) y ajustable en el panel sin tocar código.                                                                     |
| Quedar con el aviso `auth_leaked_password_protection` por el plan Free                      | Se documenta como pendiente en `.env.example` y en el resultado de `get_advisors`; se activa al pasar a Pro.                                           |
| Los ajustes manuales se olvidan o se pierden al recrear el proyecto                         | Quedan escritos en `.env.example` junto a los de SPEC 11 y se comprueban en los criterios de aceptación.                                               |

---

Riesgos añadidos por la validación de contraseña:

| Riesgo                                                                                                                         | Mitigación                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| La expresión regular del cliente y los requisitos de Supabase divergen y una contraseña pasa el cliente pero falla en Supabase | Juego de símbolos explícito igual al de Supabase y ajuste "Password requirements" alineado; el error genérico de Supabase se sigue mostrando como `GENERIC_ERROR`. |
| Bloquear a usuarios existentes con contraseñas débiles                                                                         | La regla no se aplica en `signIn`; solo en registro y restablecer. El paso 11 prueba una cuenta antigua.                                                           |
| Lista de requisitos o mensaje de error rompen el diseño de la tarjeta de `/auth` (sobre todo en móvil)                         | Revisar con Playwright en escritorio y en 390×844 antes de cerrar el paso 8.                                                                                       |
| Gestores de contraseñas rellenan sin pasar por `onChange`, y la lista no se actualiza                                          | La comprobación del `submit` lee el valor del `FormData`, no solo el estado; la lista se calcula a partir de `pass`.                                               |

---

## Qué **no** entra en este spec

- `Content-Security-Policy`, `Permissions-Policy` y `Strict-Transport-Security`.
- Validar la complejidad en `signIn` y forzar el cambio de contraseña a usuarios existentes.
- Medidor de fuerza de contraseña (zxcvbn) y generador de contraseñas.
- Rate limiting propio, CAPTCHA, 2FA y confirmación de correo.
- Cambios en políticas RLS o en la validación anti-trampas de `saveScore`.
- Mover o eliminar `rls_auto_enable()`.
- Auditoría de dependencias y escaneo de secretos.
- Tests automatizados.

Cada uno de esos, si llega, va en su propio spec.
