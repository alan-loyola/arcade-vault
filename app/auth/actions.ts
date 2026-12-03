"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { AuthState, OAuthProvider, ResetRequestState } from "@/lib/scores";
const USERNAME_RE = /^[A-Za-z0-9_]{3,12}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const GENERIC_ERROR = "NO SE PUDO COMPLETAR LA OPERACIÓN. INTÉNTALO DE NUEVO.";
function fail(message: string): AuthState {
  return { status: "error", message };
}
function field(formData: FormData, name: string): string {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}
export async function signIn(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!EMAIL_RE.test(email) || password.length === 0) {
    return fail("CORREO O CONTRASEÑA INCORRECTOS");
  }
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    if (error.code !== "invalid_credentials") {
      console.error("signIn:", error);
      return fail(GENERIC_ERROR);
    }
    return fail("CORREO O CONTRASEÑA INCORRECTOS");
  }
  redirect("/juegos");
}
export async function signUp(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const username = field(formData, "username");
  const email = field(formData, "email");
  const password = String(formData.get("password") ?? "");
  if (!USERNAME_RE.test(username)) {
    return fail("USUARIO: 3-12 CARACTERES (LETRAS, NÚMEROS O _)");
  }
  if (!EMAIL_RE.test(email)) {
    return fail("CORREO ELECTRÓNICO NO VÁLIDO");
  }
  if (password.length < MIN_PASSWORD) {
    return fail(`LA CONTRASEÑA DEBE TENER AL MENOS ${MIN_PASSWORD} CARACTERES`);
  }
  const supabase = await createClient();
  // Pre-validación de unicidad: el error del trigger de Postgres es opaco.
  const { data: existing, error: lookupError } = await supabase
    .from("profiles")
    .select("id")
    .ilike("username", username)
    .maybeSingle();
  if (lookupError) {
    console.error("signUp (lookup):", lookupError);
    return fail(GENERIC_ERROR);
  }
  if (existing) {
    return fail("USUARIO YA EN USO");
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { username } },
  });
  if (error) {
    if (error.code === "user_already_exists") {
      return fail("CORREO YA REGISTRADO");
    }
    console.error("signUp:", error);
    return fail(GENERIC_ERROR);
  }
  // Sin sesión = el proyecto tiene la confirmación de correo activada.
  if (!data.session) {
    console.error(
      "signUp: no session returned; ¿confirmación de correo activada en Supabase?",
    );
    return fail("CUENTA CREADA, PERO LA CONFIRMACIÓN DE CORREO ESTÁ ACTIVA");
  }
  redirect("/juegos");
}
const PROVIDERS: readonly OAuthProvider[] = ["google", "github"];
// Origen de la petición para construir `redirectTo`: sirve en local, preview
// y producción sin variable de entorno.
async function getOrigin(): Promise<string | null> {
  const h = await headers();
  const origin = h.get("origin");
  if (origin) return origin;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  if (!host) return null;
  const proto = h.get("x-forwarded-proto") ?? "http";
  return `${proto}://${host}`;
}
export async function signInWithProvider(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const provider = field(formData, "provider");
  if (!PROVIDERS.includes(provider as OAuthProvider)) {
    return fail(GENERIC_ERROR);
  }
  const origin = await getOrigin();
  if (!origin) return fail(GENERIC_ERROR);
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: provider as OAuthProvider,
    options: { redirectTo: `${origin}/auth/callback?next=/juegos` },
  });
  if (error || !data.url) {
    console.error("signInWithProvider:", error);
    return fail(GENERIC_ERROR);
  }
  redirect(data.url);
}
// Responde "sent" exista o no la cuenta: no revela qué correos están registrados.
export async function requestPasswordReset(
  _prev: ResetRequestState,
  formData: FormData,
): Promise<ResetRequestState> {
  const email = field(formData, "email");
  if (!EMAIL_RE.test(email)) {
    return { status: "error", message: "CORREO ELECTRÓNICO NO VÁLIDO" };
  }
  const origin = await getOrigin();
  if (!origin) return { status: "error", message: GENERIC_ERROR };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/callback?next=/auth/restablecer`,
  });
  if (error) {
    console.error("requestPasswordReset:", error);
    return { status: "error", message: GENERIC_ERROR };
  }
  return { status: "sent" };
}
// Cambia la contraseña de la sesión de recuperación abierta por /auth/callback.
export async function updatePassword(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < MIN_PASSWORD) {
    return fail(`LA CONTRASEÑA DEBE TENER AL MENOS ${MIN_PASSWORD} CARACTERES`);
  }
  if (password !== confirm) {
    return fail("LAS CONTRASEÑAS NO COINCIDEN");
  }
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return fail("EL ENLACE HA CADUCADO. SOLICITA UNO NUEVO.");
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    if (error.code === "same_password") {
      return fail("LA NUEVA CONTRASEÑA DEBE SER DISTINTA DE LA ACTUAL");
    }
    console.error("updatePassword:", error);
    return fail(GENERIC_ERROR);
  }
  redirect("/juegos");
}
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut();
  if (error) console.error("signOut:", error);
  redirect("/auth");
}
