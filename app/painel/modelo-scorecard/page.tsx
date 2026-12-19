import { redirect } from "next/navigation";

/** Endereço antigo da tela (etapa 2.1). A tela passou a se chamar Metodologia de avaliação (2.1b). */
export default function ModeloScorecardRedirect() {
  redirect("/painel/metodologia-avaliacao");
}
