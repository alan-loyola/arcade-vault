"use client";
import { useActionState, useState, startTransition } from "react";
import { updatePassword } from "@/app/auth/actions";
import { AuthHeader } from "@/components/auth-form";
import type { AuthState } from "@/lib/scores";
const IDLE: AuthState = { status: "idle" };
export function ResetPasswordForm() {
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [state, action, pending] = useActionState(updatePassword, IDLE);
  // Se invoca a mano para conservar lo escrito si el servidor devuelve error.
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
          NUEVA CONTRASEÑA
        </h3>
        <form onSubmit={submit}>
          <div className="field">
            <label>Contraseña nueva</label>
            <input
              name="password"
              type="password"
              value={pass}
              onChange={(e) => setPass(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
          <div className="field">
            <label>Repite la contraseña</label>
            <input
              name="confirm"
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              placeholder="••••••••"
              autoComplete="new-password"
              minLength={8}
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
            {pending ? "GUARDANDO…" : "GUARDAR CONTRASEÑA"}
          </button>
        </form>
      </div>
    </div>
  );
}
