import { CircleAlert } from "lucide-react";

/**
 * Erro de campo (padrão GOV.UK / WCAG 3.3.1 e 3.3.3): a mensagem fica logo
 * abaixo do campo e é ligada a ele por aria-describedby, para o leitor de tela
 * ler junto com o rótulo. A mensagem diz o que corrigir, não só "inválido".
 *
 * Uso:
 *   <Input id="motivo" {...fieldErrorProps("motivo", erros.motivo)} />
 *   <FieldError field="motivo" message={erros.motivo} />
 */
export function fieldErrorId(field: string) {
  return `${field}-erro`;
}

export function fieldErrorProps(field: string, message?: string | null) {
  return message ? { "aria-invalid": true as const, "aria-describedby": fieldErrorId(field) } : {};
}

export function FieldError({ field, message }: { field: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={fieldErrorId(field)} className="mt-1 flex items-start gap-1.5 text-sm font-medium text-destructive">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>
        <span className="sr-only">Erro: </span>
        {message}
      </span>
    </p>
  );
}
