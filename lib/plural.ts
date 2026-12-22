/**
 * "1 controle", "3 controles" (UX-5, item 26: um só vocabulário). Evita "controle(s)" e "1 altos".
 * Passe as duas formas: o português tem plural irregular ("parecer"/"pareceres", "crítico"/"críticos").
 */
export function plural(n: number, um: string, varios: string): string {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? um : varios}`;
}
