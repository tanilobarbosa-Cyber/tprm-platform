import { CircleAlert, CircleCheck } from "lucide-react";
import { Alert } from "@/components/ui/alert";

const OK: Record<string, string> = {
  criado: "Fornecedor cadastrado. O tier foi calculado pelo banco.",
  salvo: "Alterações salvas e registradas na trilha de auditoria.",
  criticidade: "Criticidade atualizada e registrada na auditoria.",
  risco: "Risco registrado.",
  aceite: "Pedido de aceite enviado para a alçada certa.",
  decisao: "Assinatura registrada na trilha de auditoria.",
  dono: "Dono atualizado. A justificativa ficou na trilha de auditoria.",
  solicitacao: "Solicitação enviada para a equipe de risco de terceiros.",
  avaliacao: "Avaliação iniciada. O dono de negócio veio da solicitação.",
  recusada: "Solicitação recusada com o motivo registrado.",
  area: "Área salva.",
  gestor: "Gestor da área atualizado.",
  pessoa: "Área da pessoa atualizada.",
  desativada: "Pessoa desativada. Fornecedores e riscos dela foram para o gestor da área.",
  questionario: "Questionário salvo. As perguntas ficaram congeladas, mesmo se a biblioteca mudar.",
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
