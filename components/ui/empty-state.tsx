import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * Tela ou lista vazia (padrão Carbon "empty states"): diz por que está vazio
 * e qual é o próximo passo. A ação só aparece para quem pode executá-la;
 * quem não pode lê só a explicação (ex.: "quem cadastra é a equipe de TPRM").
 * Dentro de tabela, use <EmptyState as="td" colSpan={n} />.
 */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  as = "div",
  colSpan,
}: {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  as?: "div" | "td";
  colSpan?: number;
}) {
  const body = (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2 py-10 text-center">
      {Icon ? <Icon aria-hidden="true" className="size-8 text-muted-foreground" /> : null}
      <p className="font-medium text-foreground">{title}</p>
      {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
  if (as === "td") return <td colSpan={colSpan}>{body}</td>;
  return body;
}
