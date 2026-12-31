import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/field";
import { Eye, EyeOff, FileDown } from "lucide-react";
import { formatBytes, type EvidenceFile } from "@/lib/evidence/rules";
import { decideDispute, addAction, addRiskAction, moveAction, moveRiskAction, revokeActionLink, sendActionLink, setActionVisibility, validatePartial } from "@/app/painel/fornecedores/findings-actions";
import { Textarea } from "@/components/ui/field";
import { ACTION_PARTY, ACTION_STATUS } from "@/lib/vendors/labels";
import { cn } from "@/lib/utils";
import { dia } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";
import { ActionEvidenceForm } from "@/components/vendors/action-evidence-form";
import { PedirPrazo, PropostaItem, type ActionProposal, type Volta } from "@/components/risk/propostas";

export type RemediationAction = {
  id: string;
  finding_id: string | null;
  risk_id: string | null;
  title: string;
  owner_party: keyof typeof ACTION_PARTY;
  owner_id: string | null;
  due_date: string;
  status: keyof typeof ACTION_STATUS;
  evidence_note: string | null;
  submitted_by: string | null;
  submitted_at: string | null;
  validation_note: string | null;
  validated_by: string | null;
  validated_at: string | null;
  visible_to_vendor: boolean;
  submitted_via: "app" | "portal" | null;
  evidence_comment: string | null;
  validation_checklist: Record<string, unknown> | null;
  /** 107: o que falta na entrega parcial, a ação de onde esta saiu, e a condição que lhe deu o prazo. */
  remaining_note: string | null;
  parent_id: string | null;
  acceptance_id: string | null;
  screening_id: string | null;
  /** 108: por que a correção valeu sem arquivo (R8), e cada entrega com a resposta. */
  no_file_reason: string | null;
  /** 109: o pedido escrito para o fornecedor e as contestações dele. */
  vendor_brief: string | null;
  action_disputes: { id: string; reason: string; status: "pendente" | "aceita" | "mantida" | "encerrada"; raised_at: string; decided_by: string | null; decided_at: string | null; decision_note: string | null }[];
  action_submissions: {
    n: number;
    evidence_note: string;
    remaining_note: string | null;
    submitted_by: string | null;
    submitted_via: string | null;
    submitted_at: string;
    file_ids: string[];
    outcome: string | null;
    decision_note: string | null;
    decided_by: string | null;
    decided_at: string | null;
  }[];
};
export const ACTION_COLUMNS =
  "id, finding_id, risk_id, title, owner_party, owner_id, due_date, status, evidence_note, submitted_by, submitted_at, validation_note, validated_by, validated_at, visible_to_vendor, submitted_via, evidence_comment, validation_checklist, remaining_note, parent_id, acceptance_id, screening_id, no_file_reason, vendor_brief, action_disputes(id, reason, status, raised_at, decided_by, decided_at, decision_note), action_submissions(n, evidence_note, remaining_note, submitted_by, submitted_via, submitted_at, file_ids, outcome, decision_note, decided_by, decided_at)";

export type ActionLink = { expires_at: string; last_used_at: string | null; created_at: string } | null;

type Ref = { id: string; label: string };
type Member = { user_id: string; display_name: string; is_active: boolean };

const fmt = (d: string | null) => (d ? dia(d) : "–");
const DONE = ["concluida", "cancelada"];

/**
 * One action: evidence, files with hash, validation (checklist) and the buttons the caller may use. Rules in
 * migrations 009 and 016. vendorId null = action of a risk without a vendor (106), shown on the risk sheet.
 */
export function ActionItem({
  vendorId,
  action: a,
  files,
  members,
  userId,
  isStaff,
  today,
  context,
  proposals = [],
  canDecide = false,
}: {
  vendorId: string | null;
  action: RemediationAction;
  files: EvidenceFile[];
  members: Member[];
  userId: string;
  isStaff: boolean;
  today: string;
  context?: string;
  /** 107 (R15): pedidos de outro prazo. canDecide = analista. */
  proposals?: ActionProposal[];
  canDecide?: boolean;
}) {
  const name = (uid: string | null) => members.find((m) => m.user_id === uid)?.display_name ?? null;
  const closed = DONE.includes(a.status);
  const isLate = !closed && a.due_date < today;
  const canWork = !closed && (isStaff || a.owner_id === userId);
  const canValidate = a.status === "aguardando_validacao" && isStaff && userId !== a.submitted_by && userId !== a.owner_id;
  const canReturn = a.status === "aguardando_validacao" && isStaff && userId !== a.submitted_by;
  const mine = files.filter((f) => f.action_id === a.id);
  const entregas = [...(a.action_submissions ?? [])].sort((x, y) => y.n - x.n);
  // A última entrega já aparece no corpo da ação; as devolvidas antes dela ficam na lista.
  const anteriores = entregas.filter((e) => (e.outcome === "devolvida" || e.outcome === "retirada") && !(e === entregas[0] && e.evidence_note === a.evidence_note));
  const retirada = a.status === "em_andamento" && entregas[0]?.outcome === "retirada" ? entregas[0] : null;
  const contestacoes = [...(a.action_disputes ?? [])].sort((x, y) => y.raised_at.localeCompare(x.raised_at));
  const semArquivoNovo = a.status === "aguardando_validacao" && mine.length > 0 && entregas[0]?.file_ids.length === 0;
  const condicao = Boolean(a.acceptance_id || a.screening_id); // o prazo é de quem escreveu a condição
  const volta: Volta = { vendorId, riskId: a.risk_id, anchor: "plano" };
  const prazos = proposals.filter((p) => p.kind === "prazo" && p.action_id === a.id);
  const prazoPendente = prazos.find((p) => p.status === "pendente");
  const ultimoPrazo = [...prazos].sort((x, y) => y.proposed_at.localeCompare(x.proposed_at)).find((p) => p.status !== "retirada");
  const mover = vendorId ? moveAction.bind(null, vendorId, a.id) : moveRiskAction.bind(null, a.risk_id!, a.id);

  return (
    <div id={`acao-${a.id}`} className={cn("scroll-mt-6 rounded-md border bg-background/40 p-3 text-sm", closed && "bg-muted/40")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="font-medium">{a.title}</span>
          {context && <span className="block text-xs text-muted-foreground">{context}</span>}
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>
              {ACTION_PARTY[a.owner_party]}
              {a.owner_id && ` · ${name(a.owner_id) ?? "–"}`}
            </span>
            <span className={cn("tabular-nums", isLate && "font-medium text-destructive")}>
              Prazo {fmt(a.due_date)}
              {isLate && " · vencida"}
            </span>
            {vendorId && <span className="inline-flex items-center gap-1">
              {a.visible_to_vendor ? <Eye className="size-3" aria-hidden="true" /> : <EyeOff className="size-3" aria-hidden="true" />}
              {a.visible_to_vendor ? "no portal" : "só interno"}
            </span>}
            {vendorId && isStaff && !closed && (
              <ActionForm action={setActionVisibility.bind(null, vendorId, a.id, !a.visible_to_vendor)} className="inline">
                <button type="submit" className="text-primary hover:underline">
                  {a.visible_to_vendor ? "ocultar do fornecedor" : "mostrar ao fornecedor"}
                </button>
              </ActionForm>
            )}
          </span>
        </div>
        <Badge variant={a.status === "concluida" ? "success" : a.status === "aguardando_validacao" ? "warning" : "outline"}>
          {ACTION_STATUS[a.status]}
        </Badge>
      </div>

      {a.vendor_brief && <p className="mt-2 break-words text-xs"><span className="font-medium">Pedido ao fornecedor:</span> {a.vendor_brief}</p>}
      {contestacoes.map((d) => (
        <div key={d.id} className="mt-2 space-y-2 rounded-md border p-2 text-xs">
          <p className="break-words">
            <span className={cn("font-medium", d.status === "pendente" && "text-warning-text")}>
              {d.status === "pendente" ? "O fornecedor contesta esta correção" : d.status === "aceita" ? "Contestação aceita" : d.status === "mantida" ? "Contestação recusada, correção mantida" : "Contestação encerrada sem resposta"}
            </span>{" "}
            ({fmt(d.raised_at)}): {d.reason}
          </p>
          {d.decision_note && <p className="break-words text-muted-foreground">Resposta de {name(d.decided_by) ?? "–"} em {fmt(d.decided_at)}: {d.decision_note}</p>}
          {d.status === "pendente" && vendorId && canDecide && (
            <ActionForm action={decideDispute.bind(null, vendorId, d.id)} className="space-y-2">
              <Label htmlFor={`ct-${d.id}`} className="text-xs">Resposta ao fornecedor</Label>
              <Textarea id={`ct-${d.id}`} name="note" required minLength={10} maxLength={900} rows={2} className="text-xs" aria-describedby={`ct-${d.id}-dica`} />
              <p id={`ct-${d.id}-dica`} className="text-muted-foreground">O fornecedor lê esta resposta. Aceitar tira a correção do plano, e o achado continua aberto.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" name="decision" value="manter" size="sm">Manter a correção</Button>
                <Button type="submit" name="decision" value="aceitar" size="sm" variant="outline">Aceitar a contestação</Button>
              </div>
            </ActionForm>
          )}
        </div>
      ))}
      {retirada && <p className="mt-2 text-xs font-medium text-warning-text">O fornecedor retirou o último envio em {fmt(retirada.decided_at)}. O texto abaixo não vale mais.</p>}
      {a.evidence_note && (
        <p className="mt-2 text-xs text-muted-foreground">
          Evidência ({a.submitted_via === "portal" ? "fornecedor, pelo portal" : name(a.submitted_by) ?? "–"}, {fmt(a.submitted_at)}): {a.evidence_note}
        </p>
      )}
      {a.remaining_note && (
        <p className="mt-1 break-words text-xs">
          <span className="font-medium">Entrega parcial.</span> O que falta: {a.remaining_note}
        </p>
      )}
      {a.evidence_comment && <p className="mt-1 text-xs text-muted-foreground">Observação do fornecedor: {a.evidence_comment}</p>}
      {mine.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {mine.map((f) => (
            <li key={f.id} className="text-xs">
              <a href={`/evidencia/${f.id}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                <FileDown className="size-3" aria-hidden="true" /> {f.file_name}
              </a>
              <span className="ml-1.5 text-muted-foreground" title={`SHA-256 ${f.sha256}`}>
                {formatBytes(f.size_bytes)} · {fmt(f.created_at)} · SHA-256 {f.sha256.slice(0, 12)}…
              </span>
            </li>
          ))}
        </ul>
      )}
      {a.status === "aguardando_validacao" && mine.length === 0 && (
        <p className="mt-1 text-xs font-medium text-warning-text">Sem arquivo: só o texto acima. Para validar assim, é preciso escrever o motivo.</p>
      )}
      {semArquivoNovo && <p className="mt-1 text-xs font-medium text-warning-text">Nenhum arquivo novo nesta entrega. Os arquivos acima são de um envio anterior.</p>}
      {a.no_file_reason && <p className="mt-1 break-words text-xs text-muted-foreground">Validada sem arquivo. Motivo: {a.no_file_reason}</p>}
      {anteriores.length > 0 && (
        <details className="mt-1 text-xs">
          <summary className="cursor-pointer text-primary">Envios anteriores ({anteriores.length})</summary>
          <ul className="mt-1 space-y-2 border-l-2 pl-3">
            {anteriores.map((e) => (
              <li key={e.n} className="break-words">
                <p className="text-muted-foreground">
                  Envio {e.n}, {e.submitted_via === "portal" ? "fornecedor, pelo portal" : name(e.submitted_by) ?? "–"}, {fmt(e.submitted_at)} · {e.file_ids.length === 0 ? "sem arquivo" : e.file_ids.length === 1 ? "1 arquivo" : `${e.file_ids.length} arquivos`}
                </p>
                <p>{e.evidence_note}</p>
                {e.outcome === "retirada" && <p className="text-muted-foreground">Retirado pelo fornecedor em {fmt(e.decided_at)}.</p>}
                {e.decision_note && <p className="text-muted-foreground">Devolvido por {name(e.decided_by) ?? "–"} em {fmt(e.decided_at)}: {e.decision_note}</p>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {a.validation_note && (
        <p className="mt-1 text-xs text-muted-foreground">
          {a.status === "concluida" ? "Parecer" : a.status === "cancelada" ? "Motivo do cancelamento" : "Última devolução"}: {a.validation_note}
          {a.status === "concluida" && a.validation_checklist && (a.validation_checklist.partial
            ? " · validada só a parte entregue: evidência confere e arquivos legíveis; o que falta virou outra ação"
            : " · checklist: evidência confere, arquivos legíveis, cobre o escopo")}
        </p>
      )}
      {a.validated_by && (
        <p className="mt-1 text-xs text-muted-foreground">Validada por {name(a.validated_by) ?? "–"} em {fmt(a.validated_at)}</p>
      )}

      <div className="mt-2 flex flex-wrap items-start gap-x-4 gap-y-1 text-xs">
        {canWork && a.status === "aberta" && (
          <ActionForm action={mover}>
            <input type="hidden" name="status" value="em_andamento" />
            <Button type="submit" size="sm" variant="outline">Iniciar</Button>
          </ActionForm>
        )}
        {canWork && (a.status === "aberta" || a.status === "em_andamento") && (
          <details>
            <summary className="cursor-pointer text-primary">Enviar evidência</summary>
            <ActionEvidenceForm
              vendorId={vendorId}
              riskId={a.risk_id}
              actionId={a.id}
              canAttach={!a.visible_to_vendor}
              alreadySent={mine.length}
            />
          </details>
        )}
        {!closed && a.status !== "aguardando_validacao" && a.owner_id === userId && !condicao && !prazoPendente && (
          <PedirPrazo volta={volta} actionId={a.id} hoje={today} />
        )}
        {canValidate && !a.remaining_note && (
          <details open>
            <summary className="cursor-pointer font-medium text-primary">Validar</summary>
            <ActionForm action={mover} className="mt-1 w-72 space-y-1.5 rounded-md border p-2">
              <input type="hidden" name="status" value="concluida" />
              <p className="font-medium">Checklist de validação</p>
              <label className="flex min-h-6 items-start gap-1.5">
                <input type="checkbox" name="chk_matches" required className="mt-0.5" /> A evidência corresponde à ação
              </label>
              <label className="flex min-h-6 items-start gap-1.5">
                <input type="checkbox" name="chk_readable" required className="mt-0.5" /> Abri os arquivos e estão legíveis (ou a descrição basta)
              </label>
              <label className="flex min-h-6 items-start gap-1.5">
                <input type="checkbox" name="chk_scope" required className="mt-0.5" /> A evidência cobre tudo o que a ação pede
              </label>
              <Textarea name="validation_note" required minLength={10} maxLength={1000} rows={2} placeholder="Parecer (o que foi verificado)" aria-label="Parecer da validação" className="text-xs" />
              {mine.length === 0 && <MotivoSemArquivo id={`nf-${a.id}`} />}
              <Button type="submit" size="sm" className="w-full">Confirmar validação</Button>
            </ActionForm>
          </details>
        )}
        {canValidate && (
          <details open={Boolean(a.remaining_note)}>
            <summary className="cursor-pointer font-medium text-primary">{a.remaining_note ? "Validar a parte entregue" : "Aceitar só uma parte"}</summary>
            <ActionForm action={validatePartial.bind(null, vendorId, a.risk_id, a.id)} className="mt-1 w-72 max-w-full space-y-1.5 rounded-md border p-2">
              <p className="font-medium">Checklist da parte entregue</p>
              <label className="flex min-h-6 items-start gap-1.5">
                <input type="checkbox" name="chk_matches" required className="mt-0.5" /> A evidência corresponde à ação
              </label>
              <label className="flex min-h-6 items-start gap-1.5">
                <input type="checkbox" name="chk_readable" required className="mt-0.5" /> Abri os arquivos e estão legíveis (ou a descrição basta)
              </label>
              <label className="flex min-h-6 items-start gap-1.5">
                <input type="checkbox" name="chk_scope" required className="mt-0.5" /> A evidência cobre tudo o que foi declarado como entregue
              </label>
              <Textarea name="validation_note" required minLength={10} maxLength={1000} rows={2} placeholder="Parecer da parte entregue" aria-label="Parecer da parte entregue" className="text-xs" />
              {mine.length === 0 && <MotivoSemArquivo id={`nfp-${a.id}`} />}
              <Label htmlFor={`rest-${a.id}`} className="text-xs">O que falta (vira outra ação)</Label>
              <Textarea id={`rest-${a.id}`} name="rest" required minLength={10} maxLength={180} rows={2} defaultValue={a.remaining_note ?? ""} className="text-xs" />
              {condicao ? (
                <p className="text-muted-foreground">O que falta mantém o prazo da condição: {fmt(a.due_date)}.</p>
              ) : (
                <>
                  <Label htmlFor={`rest-due-${a.id}`} className="text-xs">Prazo do que falta (vazio = {fmt(a.due_date)})</Label>
                  <Input id={`rest-due-${a.id}`} name="rest_due" type="date" min={today} className="h-9 text-xs" />
                </>
              )}
              <Button type="submit" size="sm" className="w-full">Validar a parte e abrir o resto</Button>
            </ActionForm>
          </details>
        )}
        {canReturn && (
          <details>
            <summary className="cursor-pointer text-primary">Devolver</summary>
            <ActionForm action={mover} className="mt-1 w-64 space-y-1">
              <input type="hidden" name="status" value="em_andamento" />
              <Input name="validation_note" required minLength={10} maxLength={1000} placeholder="Motivo da devolução" aria-label="Motivo da devolução" className="h-8 text-xs" />
              <Button type="submit" size="sm" variant="outline">Devolver</Button>
            </ActionForm>
          </details>
        )}
        {a.status === "aguardando_validacao" && isStaff && !canValidate && (
          <span className="text-muted-foreground">Outra pessoa valida (segregação).</span>
        )}
        {isStaff && !closed && (
          <details>
            <summary className="cursor-pointer text-muted-foreground">Cancelar</summary>
            <ActionForm action={mover} className="mt-1 w-64 space-y-1">
              <input type="hidden" name="status" value="cancelada" />
              <Input name="validation_note" required minLength={10} maxLength={1000} placeholder="Motivo do cancelamento" aria-label="Motivo do cancelamento" className="h-8 text-xs" />
              <Button type="submit" size="sm" variant="outline">Cancelar ação</Button>
            </ActionForm>
          </details>
        )}
      </div>
      {prazoPendente ? (
        <div className="mt-2">
          <PropostaItem p={prazoPendente} volta={volta} nome={name} userId={userId} canDecide={canDecide} />
        </div>
      ) : (
        ultimoPrazo?.status === "recusada" && !closed && (
          <p className="mt-2 break-words text-xs text-muted-foreground">
            Prazo de {fmt(ultimoPrazo.due_date)} recusado em {fmt(ultimoPrazo.decided_at)}: {ultimoPrazo.decision_note}
          </p>
        )
      )}
    </div>
  );
}

/** R8: sem arquivo, quem valida escreve por que a descrição basta. O banco confere. */
function MotivoSemArquivo({ id }: { id: string }) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs">Por que aceitar sem arquivo</Label>
      <Textarea id={id} name="no_file_reason" required minLength={10} maxLength={500} rows={2} placeholder="Ex.: conferi a configuração na tela do fornecedor" className="text-xs" />
    </div>
  );
}

/** New action already tied to one finding or risk (target "f:<id>" or "r:<id>"), or with a picker when targets is given. */
export function NewActionForm({
  vendorId,
  target,
  targets,
  members,
  idPrefix,
  briefRequired = false,
}: {
  vendorId: string;
  target?: string;
  targets?: Ref[];
  members: Member[];
  idPrefix: string;
  /** 109 (item 78): achado manual ou risco não tem pergunta para mostrar no portal. */
  briefRequired?: boolean;
}) {
  return (
    <ActionForm action={addAction.bind(null, vendorId)} className="grid gap-2 rounded-md border border-dashed p-3 sm:grid-cols-2 lg:grid-cols-4">
      {target && <input type="hidden" name="target" value={target} />}
      <div className="space-y-1 lg:col-span-2">
        <Label htmlFor={`${idPrefix}-title`} className="text-xs">Nova ação</Label>
        <Input id={`${idPrefix}-title`} name="title" required minLength={3} maxLength={200} placeholder="Ex.: ativar MFA para administradores" className="h-9" />
        {targets && (
          <>
            <label htmlFor={`${idPrefix}-target`} className="sr-only">Para</label>
            <Select id={`${idPrefix}-target`} name="target" required defaultValue="" className="h-9">
              <option value="" disabled>Para qual risco</option>
              {targets.map((r) => (
                <option key={r.id} value={`r:${r.id}`}>{r.label.slice(0, 60)}</option>
              ))}
            </Select>
          </>
        )}
        <Label htmlFor={`${idPrefix}-brief`} className="text-xs">O que o fornecedor precisa fazer</Label>
        <Textarea id={`${idPrefix}-brief`} name="vendor_brief" minLength={10} maxLength={1000} rows={2} className="text-xs" aria-describedby={`${idPrefix}-brief-dica`} />
        <p id={`${idPrefix}-brief-dica`} className="text-xs text-muted-foreground">
          {briefRequired ? "Obrigatório quando a correção é do fornecedor." : "Opcional: o portal já mostra a pergunta e a resposta."} Aparece no portal; não escreva nada interno.
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-party`} className="text-xs">Responsável</Label>
        <Select id={`${idPrefix}-party`} name="owner_party" defaultValue="fornecedor" className="h-9">
          <option value="fornecedor">Fornecedor</option>
          <option value="interno">Interno</option>
        </Select>
        <label htmlFor={`${idPrefix}-owner`} className="sr-only">Pessoa interna</label>
        <Select id={`${idPrefix}-owner`} name="owner_id" defaultValue="" className="h-9">
          <option value="">Pessoa interna (se interno)</option>
          {members.filter((m) => m.is_active).map((m) => (
            <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
          ))}
        </Select>
      </div>
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-due`} className="text-xs">Prazo (vazio = SLA)</Label>
        <Input id={`${idPrefix}-due`} name="due_date" type="date" className="h-9" />
        <Button type="submit" variant="outline" size="sm" className="w-full">Criar ação</Button>
      </div>
    </ActionForm>
  );
}

/** 106: plan of a risk without a vendor. Only internal actions; the vendor portal has no part in it. */
export function RiskPlan({
  riskId,
  actions,
  members,
  userId,
  isStaff,
  today,
  canAdd,
  ownerName,
  files,
  proposals,
  canDecide,
}: {
  riskId: string;
  actions: RemediationAction[];
  members: Member[];
  userId: string;
  isStaff: boolean;
  today: string;
  canAdd: boolean;
  ownerName: string;
  files: EvidenceFile[];
  proposals: ActionProposal[];
  canDecide: boolean;
}) {
  const ordered = [...actions].sort(
    (a, b) => Number(DONE.includes(a.status)) - Number(DONE.includes(b.status)) || a.due_date.localeCompare(b.due_date),
  );
  return (
    <Card id="plano" className="scroll-mt-6 space-y-3 p-5">
      <h2 className="text-lg font-semibold">Plano de ação</h2>
      <p className="text-sm text-muted-foreground">
        O que a equipe vai fazer para tratar este risco. Condição do parecer do Encarregado ou do aceite entra aqui sozinha. Quem envia a evidência ou é dono da ação não valida.
      </p>
      {ordered.map((a) => (
        <ActionItem key={a.id} vendorId={null} action={a} files={files} members={members} userId={userId} isStaff={isStaff} today={today} proposals={proposals} canDecide={canDecide} />
      ))}
      {ordered.length === 0 && <p className="text-sm">Nenhuma ação ainda.</p>}
      {canAdd && (
        <ActionForm action={addRiskAction.bind(null, riskId)} className="grid gap-3 rounded-md border border-dashed p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="risk-act-title">Nova ação</Label>
            <Input id="risk-act-title" name="title" required minLength={3} maxLength={200} placeholder="Ex.: escrever o RIPD da operação" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="risk-act-owner">Responsável</Label>
            <Select id="risk-act-owner" name="owner_id" defaultValue="">
              <option value="">{`Dono do risco (${ownerName})`}</option>
              {members.filter((m) => m.is_active).map((m) => (
                <option key={m.user_id} value={m.user_id}>{m.display_name}</option>
              ))}
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="risk-act-due">Prazo</Label>
            <Input id="risk-act-due" name="due_date" type="date" min={today} aria-describedby="risk-act-due-ajuda" />
            <p id="risk-act-due-ajuda" className="text-xs text-muted-foreground">Em branco, vale o prazo do risco.</p>
          </div>
          <div className="sm:col-span-2 lg:col-span-4">
            <Button type="submit" variant="outline">Criar ação</Button>
          </div>
        </ActionForm>
      )}
    </Card>
  );
}

/**
 * Plano de ação: vendor portal link, the queue of evidence waiting for validation (links to each finding),
 * and actions tied to risks. Actions of findings live inside each finding (FindingsSection).
 */
export function ActionsSection({
  vendorId,
  actions,
  files,
  findings,
  risks,
  members,
  userId,
  isStaff,
  today,
  link,
  freshLink,
  proposals,
  canDecide,
}: {
  vendorId: string;
  actions: RemediationAction[];
  files: EvidenceFile[];
  findings: Ref[];
  /** Risco encerrado só dá nome às ações antigas dele; não recebe ação nova (097). */
  risks: (Ref & { closed?: boolean })[];
  members: Member[];
  userId: string;
  isStaff: boolean;
  today: string;
  link: ActionLink;
  freshLink?: string;
  proposals: ActionProposal[];
  canDecide: boolean;
}) {
  const vendorPending = actions.some((a) => a.visible_to_vendor && (a.status === "aberta" || a.status === "em_andamento"));
  const waiting = actions.filter((a) => a.status === "aguardando_validacao");
  const late = actions.filter((a) => !DONE.includes(a.status) && a.due_date < today).length;
  const riskActions = actions
    .filter((a) => a.risk_id && !a.finding_id)
    .sort((a, b) => Number(DONE.includes(a.status)) - Number(DONE.includes(b.status)) || a.due_date.localeCompare(b.due_date));
  const where = (a: RemediationAction) =>
    a.finding_id
      ? { href: `#achado-${a.finding_id}`, label: findings.find((f) => f.id === a.finding_id)?.label ?? "Achado" }
      : { href: `#acao-${a.id}`, label: risks.find((r) => r.id === a.risk_id)?.label ?? "Risco" };

  return (
    <section id="plano" aria-labelledby="plano-title" className="scroll-mt-6">
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="plano-title" className="font-semibold">Plano de ação</h2>
          <p className="text-sm text-muted-foreground">
            {waiting.length} aguardando validação
            {late > 0 && <span className="font-medium text-destructive"> · {late} vencidas</span>}
          </p>
        </div>
        <p className="text-sm text-muted-foreground">
          As ações de cada achado ficam dentro do achado, acima. Aqui ficam a fila de validação, o acesso do fornecedor e as ações
          ligadas direto a um risco. Quem envia a evidência ou é dono da ação não valida.
        </p>

        {waiting.length > 0 && (
          <div className="rounded-lg border border-amber-500/40 p-3 text-sm">
            <p className="font-medium">Aguardando validação ({waiting.length})</p>
            <ul className="mt-1 space-y-0.5">
              {waiting.map((a) => {
                const w = where(a);
                return (
                  <li key={a.id} className="text-xs">
                    <a href={w.href} className="text-primary hover:underline">{a.title}</a>
                    <span className="text-muted-foreground"> · {w.label} · enviada em {fmt(a.submitted_at)}{a.remaining_note ? " · parcial" : ""}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {isStaff && (
          <div className="space-y-2 rounded-lg border p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <span className="font-medium">Convite do plano: </span>
                {link
                  ? `ativo até ${fmt(link.expires_at)} · ${link.last_used_at ? `último acesso ${fmt(link.last_used_at)}` : "ainda não aberto"}`
                  : "nenhum ativo"}
              </p>
              <div className="flex gap-2">
                {vendorPending && (
                  <ActionForm action={sendActionLink.bind(null, vendorId)}>
                    <Button type="submit" size="sm" variant="outline">{link ? "Gerar novo link" : "Gerar link do plano"}</Button>
                  </ActionForm>
                )}
                {link && (
                  <ActionForm action={revokeActionLink.bind(null, vendorId)}>
                    <Button type="submit" size="sm" variant="outline">Revogar</Button>
                  </ActionForm>
                )}
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              O link é só um convite: leva ao login do portal com código no e-mail, então o contato precisa estar
              cadastrado (contatos, abaixo). Válido por 30 dias; um convite novo invalida o anterior.
            </p>
            {freshLink && (
              <div className="space-y-1 border-t pt-2">
                <Label htmlFor="plano-link" className="text-xs">Link (aparece só agora; o sistema guarda só o hash)</Label>
                <Input id="plano-link" readOnly value={freshLink} className="font-mono text-xs" />
                <Textarea
                  readOnly
                  rows={5}
                  aria-label="Modelo de mensagem"
                  className="text-xs"
                  value={`Olá,\n\nSegue o plano de ação da avaliação de segurança. Para cada item, envie a evidência da correção até o prazo indicado.\n\nLink do convite (pede login com um código enviado para o seu e-mail; válido por 30 dias): ${freshLink}\n\nDúvidas: responda este e-mail.`}
                />
              </div>
            )}
          </div>
        )}

        <div className="space-y-2">
          <h3 className="text-sm font-medium">Ações ligadas a riscos</h3>
          {riskActions.map((a) => (
            <ActionItem
              key={a.id}
              vendorId={vendorId}
              action={a}
              files={files}
              members={members}
              userId={userId}
              isStaff={isStaff}
              today={today}
              context={risks.find((r) => r.id === a.risk_id)?.label}
              proposals={proposals}
              canDecide={canDecide}
            />
          ))}
          {riskActions.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma. Ações de achados ficam dentro de cada achado.</p>}
          {isStaff && risks.some((r) => !r.closed) && <NewActionForm vendorId={vendorId} briefRequired targets={risks.filter((r) => !r.closed)} members={members} idPrefix="act-risk" />}
        </div>
      </Card>
    </section>
  );
}
