import { CircleAlert, CircleCheck, CircleDashed, CircleMinus, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { STATUS_LABEL, type IndicatorStatus } from "@/lib/indicators/privacy";

const ICON = { verde: CircleCheck, amarelo: TriangleAlert, vermelho: CircleAlert, acompanhar: CircleMinus, sem_dados: CircleDashed } as const;

/**
 * Faixa do indicador: ícone + texto, nunca só cor (ISO 9241-171; WCAG 1.4.1). Usa o Badge que já
 * existe; "vermelho" ganha o tom destructive do tema (mesmas cores no claro e no escuro).
 */
export function IndicatorStatusBadge({ status }: { status: IndicatorStatus }) {
  const s = STATUS_LABEL[status] ?? STATUS_LABEL.sem_dados;
  const Icon = ICON[status] ?? CircleDashed;
  const variant = s.tone === "danger" ? "outline" : s.tone;
  return (
    <Badge variant={variant} className={cn(s.tone === "danger" && "border-transparent bg-destructive/10 text-destructive")}>
      <Icon aria-hidden />
      {s.label}
    </Badge>
  );
}
