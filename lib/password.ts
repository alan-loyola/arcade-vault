// Regla de contraseña compartida por cliente y servidor (sin `server-only`).
export const MIN_PASSWORD = 8;
// Símbolos = los que acepta Supabase en "Lowercase, uppercase letters, digits and symbols".
export const PASSWORD_RE =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|<>?,./`~]).{8,}$/;
export interface PasswordRule {
  id: string;
  label: string;
  test: (p: string) => boolean;
}
// Cada regla es una de las condiciones de PASSWORD_RE, para marcar la lista en vivo.
export const PASSWORD_RULES: PasswordRule[] = [
  {
    id: "length",
    label: `${MIN_PASSWORD} CARACTERES`,
    test: (p) => p.length >= MIN_PASSWORD,
  },
  { id: "lower", label: "UNA MINÚSCULA", test: (p) => /[a-z]/.test(p) },
  { id: "upper", label: "UNA MAYÚSCULA", test: (p) => /[A-Z]/.test(p) },
  { id: "digit", label: "UN NÚMERO", test: (p) => /\d/.test(p) },
  {
    id: "symbol",
    label: "UN SÍMBOLO",
    test: (p) => /[!@#$%^&*()_+\-=\[\]{};':"\\|<>?,./`~]/.test(p),
  },
];
export const PASSWORD_ERROR =
  "LA CONTRASEÑA DEBE TENER 8+ CARACTERES, MINÚSCULA, MAYÚSCULA, NÚMERO Y SÍMBOLO";
export function isStrongPassword(p: string): boolean {
  return PASSWORD_RE.test(p);
}
