"use server";

import { redirectWithError } from "@/lib/flash";
import { addFinding } from "@/app/painel/fornecedores/findings-actions";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * "Novo achado" da tela Achados e planos (UX-9): só escolhe o fornecedor e reaproveita o
 * addFinding da ficha (equipe de TPRM, prazo pelo SLA da severidade, trilha no banco). Ao gravar,
 * leva para a aba Achados da ficha, onde se cria o plano.
 */
export async function novoAchado(fd: FormData) {
  const vendorId = String(fd.get("vendor_id") ?? "");
  if (!UUID.test(vendorId)) return redirectWithError("/painel/achados/novo", "Escolha o fornecedor.");
  return addFinding(vendorId, fd);
}
