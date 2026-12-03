"use client";
import { useActionState, useState, startTransition } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import {
  signIn,
  signUp,
  signInWithProvider,
  requestPasswordReset,
} from "@/app/auth/actions";
import { PasswordChecklist } from "@/components/password-checklist";
import { isStrongPassword, PASSWORD_ERROR } from "@/lib/password";
import type { AuthState, OAuthProvider, ResetRequestState } from "@/lib/scores";
const IDLE: AuthState = { status: "idle" };
function ProviderButton({
  provider,
  label,
}: {
  provider: OAuthProvider;
  label: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      className="btn ghost"
      type="submit"
      name="provider"
      value={provider}
      disabled={pending}
    >
      {pending ? "CONECTANDO…" : label}
    </button>
  );
}
export function AuthHeader() {
  return (
    <div className="auth-header">
      <div className="mark"></div>
      <h2 className="neon-cyan">ARCADE VAULT</h2>
      <div
        className="mono"
        style={{
          fontSize: 11,
          color: "var(--ink-faint)",
          letterSpacing: "0.16em",
          marginTop: 6,
        }}
      >
        ACCESO AL SISTEMA · v2.6
      </div>
    </div>
  );
}
const LINK_STYLE: React.CSSProperties = {
  background: "none",
  border: 0,
  padding: 0,
  cursor: "pointer",
  fontSize: 11,
  letterSpacing: "0.1em",
  color: "var(--ink-faint)",
  textDecoration: "underline",
};
// Vista "RECUPERAR CONTRASEÑA": pide el correo y envía el enlace de recuperación.
function ResetView({
  email,
  setEmail,
  onBack,
}: {
  email: string;
  setEmail: (value: string) => void;
  onBack: () => void;
}) {
  const [state, action, pending] = useActionState(requestPasswordReset, {
    status: "idle",
  } as ResetRequestState);
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
  return (
    <div className="av-auth-wrap fade-in">
      <div className="auth-card">
        <AuthHeader />
        <h3
          className="mono neon-cyan"
          style={{ fontSize: 13, letterSpacing: "0.14em", margin: "0 0 14px" }}
        >
          RECUPERAR CONTRASEÑA
        </h3>
        {state.status === "sent" ? (
          <div role="status" className="mono" style={{ fontSize: 12 }}>
            <div className="neon-cyan" style={{ letterSpacing: "0.12em" }}>
              ENLACE ENVIADO
            </div>
            <p
              style={{
                color: "var(--ink-faint)",
                letterSpacing: "0.06em",
                lineHeight: 1.6,
                marginTop: 8,
              }}
            >
              SI EXISTE UNA CUENTA CON ESE CORREO, RECIBIRÁS UN ENLACE PARA
              ELEGIR UNA NUEVA CONTRASEÑA.
            </p>
          </div>
        ) : (
          <form onSubmit={submit}>
            <div className="field">
              <label>Correo</label>
              <input
                name="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="jugador@vault.gg"
                autoComplete="email"
                required
              />
            </div>
            {state.status === "error" && (
              <div
                role="alert"
                className="mono neon-magenta"
                style={{ fontSize: 11, letterSpacing: "0.1em", marginTop: 4 }}
              >
                {state.message}
              </div>
            )}
            <button
              className="btn lg"
              type="submit"
              disabled={pending}
              style={{ width: "100%", marginTop: 8 }}
            >
              {pending ? "ENVIANDO…" : "ENVIAR ENLACE"}
            </button>
          </form>
        )}
        <div style={{ marginTop: 18, textAlign: "center" }}>
          <button
            type="button"
            className="mono"
            style={LINK_STYLE}
            onClick={onBack}
          >
            ← VOLVER A INICIAR SESIÓN
          </button>
        </div>
      </div>
    </div>
  );
}
export function AuthForm({ initialError }: { initialError: string | null }) {
  const router = useRouter();
  const [resetView, setResetView] = useState(false);
  const [tab, setTab] = useState<"in" | "up">("in");
  const [user, setUser] = useState("");
  const [pass, setPass] = useState("");
  const [email, setEmail] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const [inState, inAction, inPending] = useActionState(signIn, IDLE);
  const [upState, upAction, upPending] = useActionState(signUp, IDLE);
  const [oauthState, oauthAction] = useActionState(signInWithProvider, IDLE);
  const state = tab === "in" ? inState : upState;
  const errorMessage =
    clientError ??
    (state.status === "error"
      ? state.message
      : oauthState.status === "error"
        ? oauthState.message
        : initialError);
  const pending = tab === "in" ? inPending : upPending;
  // Se invoca la acción a mano (sin el reset automático de <form action>)
  // para conservar lo escrito cuando el servidor devuelve un error.
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    // Se lee del FormData (no del estado) por si un gestor de contraseñas rellenó sin onChange.
    if (tab === "up" && !isStrongPassword(String(data.get("password") ?? ""))) {
      setClientError(PASSWORD_ERROR);
      return;
    }
    setClientError(null);
    startTransition(() => (tab === "in" ? inAction : upAction)(data));
  };
  const changeTab = (next: "in" | "up") => {
    setTab(next);
    setClientError(null);
  };
  if (resetView) {
    return (
      <ResetView
        email={email}
        setEmail={setEmail}
        onBack={() => setResetView(false)}
      />
    );
  }
  return (
    <div className="av-auth-wrap fade-in">
      <div className="auth-card">
        <AuthHeader />
        <div className="auth-tabs">
          <button
            type="button"
            className={tab === "in" ? "on" : ""}
            onClick={() => changeTab("in")}
          >
            INICIAR SESIÓN
          </button>
          <button
            type="button"
            className={tab === "up" ? "on" : ""}
            onClick={() => changeTab("up")}
          >
            CREAR CUENTA
          </button>
        </div>
        <form onSubmit={submit}>
          {tab === "up" && (
            <div className="field slide-in">
              <label>Usuario</label>
              <input
                name="username"
                value={user}
                onChange={(e) => setUser(e.target.value)}
                placeholder="px_kai"
                autoComplete="username"
                minLength={3}
                maxLength={12}
                required
              />
            </div>
          )}
          <div className="field">
            <label>Correo</label>
            <input
              name="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="jugador@vault.gg"
              autoComplete="email"
              required
            />
          </div>
          <div className="field">
            <label>Contraseña</label>
            <input
              name="password"
              type="password"
              value={pass}
              onChange={(e) => {
                setPass(e.target.value);
                setClientError(null);
              }}
              placeholder="••••••••"
              autoComplete={tab === "in" ? "current-password" : "new-password"}
              required
            />
          </div>
          {tab === "up" && <PasswordChecklist value={pass} />}
          {tab === "in" && (
            <div style={{ textAlign: "right", marginBottom: 6 }}>
              <button
                type="button"
                className="mono"
                style={LINK_STYLE}
                onClick={() => setResetView(true)}
              >
                ¿OLVIDASTE TU CONTRASEÑA?
              </button>
            </div>
          )}
          {errorMessage && (
            <div
              role="alert"
              className="mono neon-magenta"
              style={{ fontSize: 11, letterSpacing: "0.1em", marginTop: 4 }}
            >
              {errorMessage}
            </div>
          )}
          <button
            className="btn lg"
            type="submit"
            disabled={pending}
            style={{ width: "100%", marginTop: 8 }}
          >
            {pending
              ? "CONECTANDO…"
              : tab === "in"
                ? "ENTRAR AL VAULT"
                : "CREAR Y JUGAR"}
          </button>
        </form>
        <button
          type="button"
          className="btn ghost"
          style={{ width: "100%", marginTop: 10 }}
          onClick={() => router.push("/juegos")}
        >
          JUGAR COMO INVITADO
        </button>
        <div className="auth-divider">O CONTINÚA CON</div>
        <form className="social" action={oauthAction}>
          <ProviderButton provider="google" label="◆ GOOGLE" />
          <ProviderButton provider="github" label="▣ GITHUB" />
        </form>
        <div
          style={{
            marginTop: 18,
            textAlign: "center",
            fontSize: 11,
            color: "var(--ink-faint)",
            letterSpacing: "0.1em",
          }}
        >
          AL ENTRAR ACEPTAS LOS TÉRMINOS DEL SALÓN ARCADE
        </div>
      </div>
    </div>
  );
}
