import { Suspense } from "react";
import { AuthForm } from "@/components/auth-form";
// Con sesión activa, proxy.ts redirige /auth a /juegos antes de renderizar.
// searchParams es dato de petición: se lee dentro de <Suspense>.
async function AuthContent({ searchParams }: PageProps<"/auth">) {
  const { error } = await searchParams;
  return <AuthForm initialError={typeof error === "string" ? error : null} />;
}
export default function AuthPage(props: PageProps<"/auth">) {
  return (
    <Suspense fallback={<AuthForm initialError={null} />}>
      <AuthContent {...props} />
    </Suspense>
  );
}
