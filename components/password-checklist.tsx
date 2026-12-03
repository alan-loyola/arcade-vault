import { PASSWORD_RULES } from "@/lib/password";
// Lista de requisitos de contraseña que se marca en vivo a partir de `value`.
export function PasswordChecklist({ value }: { value: string }) {
  return (
    <ul className="pw-rules" aria-label="Requisitos de la contraseña">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(value);
        return (
          <li key={rule.id} data-ok={ok}>
            {rule.label}
            <span className="sr-only">
              {ok ? " (cumplido)" : " (pendiente)"}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
