import { CircleAlert, CircleCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";

const OK: Record<string, string> = {
  criado: "Fornecedor cadastrado. O tier foi calculado pelo banco.",
  salvo: "Alterações salvas e registradas na trilha de auditoria.",
  criticidade: "Criticidade atualizada e registrada na auditoria.",
  risco: "Risco registrado.",
  aceite: "Pedido de aceite enviado para a alçada certa.",
  decisao: "Assinatura registrada na trilha de auditoria.",
  dono: "Dono do risco definido.",
  limpo: "Dados de demonstração removidos.",
};

export function FlashMessage({ erro, ok }: { erro?: string; ok?: string }) {
  if (erro) {
    return (
      <Alert variant="destructive" role="alert">
        <CircleAlert aria-hidden="true" />
        <span>{erro.slice(0, 300)}</span>
      </Alert>
    );
  }
  if (ok && OK[ok]) {
    return (
      <Alert variant="info" role="status">
        <CircleCheck aria-hidden="true" />
        <span>{OK[ok]}</span>
      </Alert>
    );
  }
  return null;
}
