import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
const DEFAULT_NEXT = "/juegos";
const CALLBACK_ERROR = "NO SE PUDO INICIAR SESIÓN. INTÉNTALO DE NUEVO.";
// Solo rutas internas: empieza por "/" y no por "//" ni "/\" (anti open-redirect).
function safeNext(next: string | null) {
  if (!next || !next.startsWith("/")) return DEFAULT_NEXT;
  if (next.startsWith("//") || next.startsWith("/\\")) return DEFAULT_NEXT;
  return next;
}
function fail(request: NextRequest) {
  const url = new URL("/auth", request.nextUrl.origin);
  url.searchParams.set("error", CALLBACK_ERROR);
  return NextResponse.redirect(url);
}
// Intercambia el `code` de Supabase (PKCE) por una sesión. Lo usan OAuth y
// el enlace de recuperación de contraseña.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  // Sin code (acceso directo, autorización cancelada o enlace caducado).
  if (!code) return fail(request);
  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("exchangeCodeForSession:", error.message);
    return fail(request);
  }
  return NextResponse.redirect(
    new URL(safeNext(searchParams.get("next")), origin),
  );
}
