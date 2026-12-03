import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ResetPasswordForm } from "@/components/reset-password-form";
import { createClient } from "@/lib/supabase/server";
const EXPIRED = "EL ENLACE HA CADUCADO. SOLICITA UNO NUEVO.";
// Solo se entra con la sesión de recuperación que abre /auth/callback.
// Sin ella (enlace caducado o acceso directo) se vuelve a /auth con aviso.
async function ResetContent() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/auth?error=${encodeURIComponent(EXPIRED)}`);
  return <ResetPasswordForm />;
}
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="av-auth-wrap" />}>
      <ResetContent />
    </Suspense>
  );
}
