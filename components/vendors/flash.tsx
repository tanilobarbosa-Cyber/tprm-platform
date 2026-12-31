import { CircleCheck } from "lucide-react";
import { FlashError } from "@/components/ui/flash-error";
import { Alert } from "@/components/ui/alert";
import { IntoView } from "@/components/ui/into-view";

const OK: Record<string, string> = {
  criado: "Fornecedor cadastrado. O sistema calculou o tier pelas respostas do cadastro.",
  salvo: "Alterações salvas e registradas na trilha de auditoria.",
  sem_mudanca: "Nada mudou: nenhum campo foi alterado, então nada foi gravado na trilha de auditoria.",
  criticidade: "Criticidade atualizada e registrada na auditoria.",
  critico_desmarcado: "Fornecedor deixou de ser crítico. Quem desmarcou e o motivo ficaram na trilha.",
  veto_feito: "Registrado o que foi feito com o fornecedor vetado. Ficou na trilha de auditoria.",
  papel_tratamento: "Papel no tratamento salvo e registrado na trilha de auditoria.",
  ropa_criada: "Operação registrada no inventário (ROPA). O código veio do banco e a criação ficou na trilha.",
  ropa_salva: "Mudança salva e registrada na trilha. A data da última revisão não mudou.",
  ropa_revisada: "Operação revisada. A data de hoje, seu nome e o que foi conferido ficaram gravados.",
  ropa_encerrada: "Operação encerrada, com o motivo e o destino dos dados. O registro continua no inventário.",
  ropa_reaberta: "Operação reaberta. O encerramento anterior continua na trilha.",
  ropa_fornecedor: "Fornecedor ligado à operação e registrado na trilha.",
  ropa_fornecedor_removido: "Fornecedor retirado da operação com o motivo. O vínculo continua no histórico e na trilha.",
  ripd_criada: "Triagem de RIPD aberta como rascunho. O sistema calcula o resultado a partir dos critérios.",
  ripd_salva: "Triagem salva e registrada na trilha.",
  ripd_devolvida: "Triagem devolvida com as perguntas. Quem preencheu recebeu o aviso.",
  ripd_respondida: "Triagem salva e resposta enviada ao Encarregado.",
  ripd_concluida_ligada: "Triagem concluída com alto risco e ligada ao risco que a operação já tinha aberto.",
  ripd_concluida: "Triagem concluída sem alto risco. O parecer do Encarregado ficou registrado.",
  ripd_concluida_risco: "Triagem concluída com alto risco: o risco foi aberto no registro, com o gestor da área como dono.",
  risco: "Risco registrado.",
  apetite_proposto: "Proposta de apetite enviada ao comitê. Ela só vale depois da aprovação.",
  apetite_decidido: "Decisão do comitê registrada na trilha de auditoria.",
  aceite: "Pedido de aceite enviado para a alçada certa.",
  decisao: "Assinatura registrada na trilha de auditoria.",
  dono: "Dono atualizado. A justificativa ficou na trilha de auditoria.",
  solicitacao: "Solicitação enviada para a equipe de risco de terceiros.",
  avaliacao: "Avaliação iniciada. O dono de negócio veio da solicitação.",
  recusada: "Solicitação recusada com o motivo registrado.",
  cobrado: "Lembrete enviado aos contatos do fornecedor no portal. A cobrança ficou na trilha de auditoria.",
  area: "Área salva.",
  convite: "Convite liberado. O sistema não envia e-mail: copie a mensagem pronta e envie você mesmo.",
  visitante_renovado: "Acesso renovado e registrado na trilha de auditoria.",
  avisos_email: "Avisos por e-mail salvos. O sino continua mostrando todos os avisos.",
  app_liberado: "App novo liberado e registrado na trilha. A pessoa recebeu aviso e cadastra o app no próximo login.",
  visitante_encerrado: "Acesso encerrado. A pessoa não vê mais nada a partir de agora.",
  gestor: "Gestor da área atualizado. Fornecedores e riscos abertos da área que estavam sem dono passaram para ele, marcados para confirmação.",
  pessoa: "Área da pessoa atualizada.",
  desativada: "Pessoa desativada. Fornecedores e riscos dela foram para o gestor da área.",
  questionario: "Questionário salvo. As perguntas ficaram congeladas, mesmo se a biblioteca mudar.",
  avaliacao_criada: "Avaliação criada como rascunho. Gere o link para enviar ao fornecedor.",
  link: "Link gerado. Ele aparece uma única vez nesta tela; o link anterior, se havia, parou de funcionar.",
  prorrogada: "Prazo prorrogado. A justificativa ficou na trilha de auditoria.",
  cancelada: "Avaliação cancelada. O link do fornecedor parou de funcionar.",
  revisao_iniciar: "Revisão iniciada. O convite do fornecedor foi revogado.",
  revisao_concluir: "Avaliação concluída. Respostas \"Não\" e \"Parcial\" viraram achados com prazo pelo SLA, na página do fornecedor.",
  complemento_pedido: "Complemento pedido. Só as perguntas marcadas ficam abertas para o fornecedor; as outras respostas ficam travadas. O aviso saiu no portal e por e-mail, e o pedido ficou na trilha de auditoria.",
  revisao_devolver: "Devolvida ao fornecedor com o motivo. Os contatos ativos dele recebem o aviso no portal e por e-mail, e o motivo ficou na trilha de auditoria.",
  limpo: "Dados de demonstração removidos.",
  visao_salva: "Visão salva. Ela aparece nas abas só para você e guarda apenas os filtros.",
  visao_apagada: "Visão apagada. Os fornecedores não mudam.",
  achado: "Achado registrado. O prazo veio do SLA da severidade.",
  achado_status: "Status do achado atualizado e registrado na auditoria.",
  severidade: "Severidade alterada. O prazo foi recalculado e a justificativa ficou na auditoria. Risco ligado ao achado passa a pedir revisão.",
  severidade_mesmo_prazo: "Severidade alterada. O prazo continua o mesmo e a justificativa ficou na auditoria. Risco ligado ao achado passa a pedir revisão.",
  achado_reaberto: "Achado reaberto. O encerramento anterior ficou guardado no histórico, e para fechar de novo é preciso uma nova correção validada.",
  achado_sem_risco: "Motivo registrado. O achado segue aberto, sem risco ligado.",
  prorrogacao_pedida: "Pedido de prorrogação enviado ao CISO. O prazo atual continua valendo até a decisão.",
  prorrogacao_aprovada: "Prorrogação aprovada. O novo prazo já vale.",
  prorrogacao_recusada: "Prorrogação recusada. O prazo atual continua valendo.",
  achado_prorrogado: "Prazo do achado prorrogado. O motivo ficou na trilha de auditoria.",
  promovido: "Risco criado a partir do achado, já ligado a ele. Ajuste o residual quando houver controle.",
  vinculado: "Achado ligado ao risco.",
  acao: "Ação criada. O achado passou para \"em tratamento\".",
  acao_risco: "Ação criada no plano deste risco. O responsável recebe o aviso.",
  acao_proposta: "Proposta enviada. Os analistas foram avisados, e você recebe o resultado no sino.",
  contestacao_aceita: "Contestação aceita. A correção saiu do plano, o achado continua aberto e o fornecedor foi avisado.",
  contestacao_mantida: "Resposta enviada. A correção continua no plano, com o mesmo prazo.",
  proposta_aprovada: "Proposta aprovada. A ação ou o prazo já vale no plano, e quem propôs foi avisado.",
  proposta_recusada: "Proposta recusada. O plano não mudou, e quem propôs recebeu o motivo.",
  proposta_retirada: "Proposta retirada. O plano não mudou.",
  acao_enviada: "Evidência enviada para validação. Outra pessoa vai conferir.",
  acao_parcial: "Parte entregue validada. O que falta virou uma ação nova no plano.",
  acao_status: "Ação atualizada e registrada na trilha de auditoria.",
  revisao_risco: "Risco revisado. A próxima revisão foi recalculada pelo nível residual.",
  revisao_risco_pendente: "Queda da nota: o pedido foi registrado e o risco não mudou. CISO ou comitê precisa aprovar.",
  queda_aprovada: "Queda do risco aprovada. A revisão foi aplicada no nome de quem pediu, com a aprovação na trilha.",
  queda_recusada: "Queda do risco recusada. O risco não mudou e o motivo ficou na trilha.",
  risco_encerrado: "Risco encerrado, com todas as assinaturas. O motivo e a prova ficaram no risco e na trilha de auditoria.",
  encerramento_pedido: "Pedido de encerramento registrado. O risco segue aberto até todas as assinaturas; quem assina já foi avisado.",
  encerramento_assinado: "Assinatura registrada. O risco encerra quando os outros níveis assinarem.",
  encerramento_recusado: "Encerramento recusado. O risco segue aberto e quem pediu foi avisado.",
  encerramento_cancelado: "Pedido de encerramento cancelado. O risco segue aberto.",
  risco_nota_pendente: "Risco registrado com a nota do inerente. A nota menor espera a decisão do CISO ou do comitê.",
  promovido_pendente: "Risco criado na faixa de gravidade do achado e já ligado a ele. A nota menor espera a decisão do CISO ou do comitê.",
  plano_link: "Link do plano de ação gerado. Ele aparece uma única vez; o link anterior parou de funcionar.",
  plano_revogado: "Link do plano de ação revogado.",
  contato: "Contato cadastrado. Ele entra em /fornecedor/entrar com um código enviado ao e-mail.",
  contato_desativado: "Contato desativado. O acesso ao portal foi cortado.",
  sla: "SLA atualizado. Vale para achados novos; os prazos já abertos não mudam.",
  dominio: "Domínio salvo e registrado na trilha de auditoria.",
  nota_externa: "Nota externa calculada com dados públicos e guardada no histórico.",
  revisao_resposta: "Parecer da evidência salvo e registrado na auditoria.",
  tier_subiu:
    "Alterações salvas. O tier subiu (veja no topo da ficha): o próximo questionário precisa ser do tier novo, e o prazo de reavaliação do tier novo vale a partir da próxima decisão.",
  tier_pedido: "Pedido enviado ao CISO. O tier só cai se ele aprovar; o resto da edição já foi salvo.",
  tier_aprovado: "Queda de tier aprovada. O tier novo já vale, e o prazo de reavaliação muda na próxima decisão.",
  tier_recusado: "Queda de tier recusada. O tier continua o mesmo, e o motivo ficou na ficha e na trilha.",
  parecer_ciso: "Parecer registrado. O comitê já pode decidir.",
  tier_cancelado: "Pedido de queda de tier cancelado. O tier continua o mesmo.",
  tier_desceu:
    "Alterações salvas. O tier desceu (veja no topo da ficha): o prazo de reavaliação do tier novo vale a partir da próxima decisão.",
  revisao_respostas: "Pareceres salvos e registrados na trilha de auditoria.",
  decisao_vigente: "Decisão registrada com a foto do perfil de risco e já vigente.",
  regra_confirmada: "Revisão registrada: a decisão segue vigente, com o motivo na trilha.",
  regra_reavaliar: "Revisão registrada: envie um novo questionário para reavaliar o fornecedor.",
  decisao_pendente: "Decisão registrada. Ela só vale depois da assinatura de outra pessoa: o CISO ou o comitê; em fornecedor crítico, só o comitê.",
  decisao_assinada: "Decisão assinada. Ela já está em vigor.",
  decisao_recusada: "Decisão recusada. O motivo ficou registrado e o analista precisa decidir de novo.",
  excecao_aprovada: "Exceção aprovada. A decisão ficou vigente.",
  excecao_recusada: "Exceção recusada e registrada na auditoria.",
  obrigatorio_proposto: "Controle obrigatório proposto. Outra pessoa (CISO ou comitê) precisa aprovar.",
  obrigatorio_decidido: "Decisão registrada na trilha de auditoria.",
  obrigatorio_retirado: "Controle obrigatório retirado. Questionários já montados mantêm a marca que tinham.",
  obrigatorio_nenhum: "Decisão registrada: a empresa não exige controles obrigatórios por enquanto.",
  modelo_proposto: "Proposta de versão nova enviada ao comitê. O modelo em uso só muda depois da aprovação.",
  modelo_aprovado: "Versão nova aprovada e já em uso. A anterior ficou no histórico; decisões já gravadas não mudam.",
  modelo_recusado: "Proposta recusada. O modelo em uso não mudou e o parecer ficou na trilha.",
  modelo_cancelado: "Proposta cancelada. O motivo ficou na trilha.",
  modelo_revisado: "Revisão registrada. O prazo de 12 meses recomeça hoje.",
  setor: "Setor atualizado. O motivo ficou na trilha de auditoria; os questionários novos já sugerem as normas dele.",
};

/**
 * Retorno de uma ação. O sucesso vem por código da lista OK acima (texto da URL nunca
 * aparece). O erro não passa mais pela URL: vem do cookie gravado pela ação
 * (lib/flash.ts) e é mostrado uma vez por FlashError (UX-1, item 6).
 * showError=false quando outra parte da página mostra o erro (ex.: card de tratamento).
 */
export function FlashMessage({ ok, showError = true }: { ok?: string; showError?: boolean }) {
  return (
    <>
      {showError && <FlashError key={crypto.randomUUID()} />}
      {ok && OK[ok] && (
        <IntoView key={crypto.randomUUID()}>
          <Alert variant="success" role="status">
            <CircleCheck aria-hidden="true" />
            <span>{OK[ok]}</span>
          </Alert>
        </IntoView>
      )}
    </>
  );
}

/** Aviso de quem abriu Novo ou Editar fornecedor sem ser da equipe de TPRM (UX-11, mínimo privilégio na tela). */
export function AvisoSoEquipe({ aviso }: { aviso?: string }) {
  if (aviso !== "so-equipe") return null;
  return (
    <Alert variant="info" role="status">
      Cadastrar e editar fornecedor é da equipe de TPRM (admin e analista). Você vê os cadastros sem alterar.
    </Alert>
  );
}
