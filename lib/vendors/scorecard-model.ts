/**
 * Modelo do scorecard (fatia 2.1 do ROADMAP): leitura e conferência do modelo vigente.
 *
 * O cálculo de verdade fica no banco (`scorecard_compute`, migração 018). Aqui só se monta a visão
 * da tela "Configurações › Modelo do scorecard" e se conferem as regras que o modelo precisa
 * cumprir, para a tela avisar se alguém mexeu nas tabelas por fora (hoje os pesos só mudam pelo
 * SQL Editor; desde a 065, fatia 2.2, cada decisão grava a versão e o hash do modelo).
 */

export type ScoreDomain = { id: string; weight: number; dimension: string; updated_at?: string | null };
export type ScoreBand = { id: string; min_score: number; updated_at?: string | null };
export type ScoreVerdict = ScoreBand & { label: string; rank: number; requires_plan: boolean };
export type ModelControl = { code: string; title: string; domain: string; weight: number; active: boolean };

export type DomainRow = ScoreDomain & {
  /** Controles ativos da biblioteca neste domínio. */
  controls: ModelControl[];
  /** Fração do peso total (0 a 1). */
  share: number;
};

export type ModelCheck = { ok: boolean; text: string };

/** Ordem da tela: maior peso primeiro, depois o nome do domínio. */
export function domainRows(domains: ScoreDomain[], controls: ModelControl[]): DomainRow[] {
  const total = domains.reduce((s, d) => s + d.weight, 0);
  return [...domains]
    .sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id))
    .map((d) => ({
      ...d,
      controls: controls.filter((c) => c.active && c.domain === d.id).sort((a, b) => b.weight - a.weight || a.code.localeCompare(b.code)),
      share: total > 0 ? d.weight / total : 0,
    }));
}

/** Quantos controles ativos têm cada peso de criticidade (1 a 5). */
export function weightDistribution(controls: ModelControl[]): Record<1 | 2 | 3 | 4 | 5, number> {
  const out = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 } as Record<1 | 2 | 3 | 4 | 5, number>;
  for (const c of controls) if (c.active && c.weight >= 1 && c.weight <= 5) out[c.weight as 1 | 2 | 3 | 4 | 5] += 1;
  return out;
}

/**
 * Regras que o modelo precisa cumprir (as mesmas do banco e da proposta, seção 5):
 * pesos por domínio somam 100; faixas de conceito A > B > C > D > E com E = 0;
 * faixas de veredito em ordem com "vetado" = 0; todo domínio com controle ativo tem peso.
 */
export function modelChecks(domains: ScoreDomain[], grades: ScoreBand[], verdicts: ScoreVerdict[], controls: ModelControl[]): ModelCheck[] {
  const total = domains.reduce((s, d) => s + d.weight, 0);
  const gradeOrder = ["A", "B", "C", "D", "E"].map((id) => grades.find((g) => g.id === id)?.min_score);
  const gradesOk = gradeOrder.every((v) => typeof v === "number") && gradeOrder.every((v, i, a) => i === 0 || (a[i - 1] as number) > (v as number)) && gradeOrder[4] === 0;
  const byRank = [...verdicts].sort((a, b) => a.rank - b.rank);
  const verdictsOk = byRank.length > 0 && byRank.every((v, i, a) => i === 0 || a[i - 1].min_score > v.min_score) && byRank[byRank.length - 1]?.id === "vetado" && byRank[byRank.length - 1]?.min_score === 0;
  const weightless = [...new Set(controls.filter((c) => c.active).map((c) => c.domain))].filter(
    (d) => !domains.some((x) => x.id === d && x.weight > 0),
  );
  // 069 (2.4b): régua única, a letra começa na mesma nota do veredito.
  const g = (id: string) => grades.find((x) => x.id === id)?.min_score;
  const v = (id: string) => verdicts.find((x) => x.id === id)?.min_score;
  const alignedOk = g("A") === v("aprovado") && g("B") === v("condicional_b") && g("C") === v("condicional_a");
  return [
    { ok: total === 100, text: total === 100 ? "Pesos por assunto somam 100." : `Pesos por assunto somam ${total}, não 100.` },
    { ok: gradesOk, text: gradesOk ? "Faixas de conceito em ordem (A > B > C > D > E = 0)." : "Faixas de conceito fora de ordem." },
    { ok: verdictsOk, text: verdictsOk ? "Faixas de veredito em ordem, com vetado = 0." : "Faixas de veredito fora de ordem." },
    {
      ok: weightless.length === 0,
      text: weightless.length === 0 ? "Todo assunto com controle ativo tem peso." : `Assunto com controle ativo e sem peso: ${weightless.join(", ")}.`,
    },
    {
      ok: alignedOk,
      text: alignedOk
        ? "Régua única: conceitos A, B e C começam na nota de aprovado, condicional B e condicional A."
        : `Régua única pendente: conceito A ${g("A")}, B ${g("B")}, C ${g("C")}; vereditos ${v("aprovado")}, ${v("condicional_b")}, ${v("condicional_a")}. A próxima versão precisa alinhar.`,
    },
  ];
}

/** Faixa de nota de cada conceito ou veredito, para mostrar "86 a 100". */
export function bandRanges<T extends ScoreBand>(bands: T[]): (T & { max: number })[] {
  const sorted = [...bands].sort((a, b) => b.min_score - a.min_score);
  return sorted.map((b, i) => ({ ...b, max: i === 0 ? 100 : sorted[i - 1].min_score - 1 }));
}

/** Data da última mudança em qualquer tabela do modelo (ou null). */
export function lastChange(...lists: { updated_at?: string | null }[][]): string | null {
  const all = lists.flat().map((x) => x.updated_at).filter((d): d is string => !!d).sort();
  return all.length ? all[all.length - 1] : null;
}

/**
 * Fatia 2.2 (migração 065): versão e hash do modelo gravados em cada decisão.
 * Monta a linha que a tela mostra sobre o modelo de uma decisão, sem rodeios para o auditor:
 * sem versão = decisão anterior ao versionamento; hash que não confere = modelo mexido fora do fluxo.
 */
export type DecisionModel = { model_version?: string | null; config_sha256?: string | null; model_hash_ok?: boolean | null };

export function shortHash(sha: string | null | undefined): string {
  return sha ? sha.slice(0, 12) : "–";
}

export function decisionModelLine(d: DecisionModel): { tone: "muted" | "warning"; text: string } {
  if (!d.model_version) {
    return { tone: "muted", text: "Modelo: anterior ao versionamento do modelo (decisão tomada antes da migração 065)." };
  }
  if (d.model_hash_ok === false) {
    return {
      tone: "warning",
      text: `Modelo ${d.model_version}, mas o modelo usado (hash ${shortHash(d.config_sha256)}) não confere com a versão registrada: alguém mexeu nos pesos direto no banco.`,
    };
  }
  return { tone: "muted", text: `Modelo ${d.model_version} · hash ${shortHash(d.config_sha256)}, conferido com a versão registrada.` };
}

/** UX-17h3 (página 34): abas da tela e as barras de peso. */
export type AbaModelo = "em-uso" | "propostas" | "versoes";
export function abaDoModelo(q: string | undefined): AbaModelo {
  return q === "propostas" || q === "versoes" ? q : "em-uso";
}

/** Os assuntos de maior peso ficam à vista; os outros abrem num clique, com a soma deles. */
export function pesosPrincipais<T extends { weight: number }>(rows: T[], n = 9): { principais: T[]; outros: T[]; somaOutros: number } {
  const outros = rows.slice(n);
  return { principais: rows.slice(0, n), outros, somaOutros: outros.reduce((s, d) => s + d.weight, 0) };
}

/** "Usada em 15 decisões." A contagem já vem no escopo de quem vê; null = o banco não respondeu. */
export function textoUso(n: number | null): string {
  if (n === null) return "";
  if (n === 0) return "Nenhuma decisão usou esta versão ainda.";
  return n === 1 ? "Usada em 1 decisão." : `Usada em ${n} decisões.`;
}
