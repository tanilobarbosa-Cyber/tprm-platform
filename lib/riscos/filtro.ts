// Busca e filtros do Registro de riscos (item 105) e o número fixo do risco (itens 39 e 92, migração 111).
// Regras puras, usadas igual na tela e no CSV e testadas em tests/riscos-filtro.test.mjs.
import { semAcento } from "../texto.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Âncora da linha do risco na ficha do fornecedor: #risco-012. */
export const ancoraRisco = (code: string) => code.toLowerCase();
/** Só o número, sem zeros à esquerda, para caber na matriz: 12. */
export const numeroRisco = (code: string) => code.replace(/^RISCO-0*/, "");

export type RiscoFiltravel = {
  code: string;
  title: string;
  category: string;
  vendor_name: string | null;
  source_ref: string | null;
  vendor_area_id: string | null;
  risk_owner_id: string | null;
};

export type FiltroRiscos = { q: string; dono: string; area: string; assunto: string };

/** Lê os filtros do endereço. O que não for reconhecido é ignorado, nunca vira erro nem lista vazia. */
export function filtroDaUrl(sp: Record<string, string | undefined>, assuntos: readonly string[]): FiltroRiscos {
  const idOuSem = (v?: string) => (v === "sem" || (v && UUID.test(v)) ? v : "");
  return {
    q: (sp.q ?? "").trim().slice(0, 100),
    dono: idOuSem(sp.dono),
    area: idOuSem(sp.area),
    assunto: sp.assunto && assuntos.includes(sp.assunto) ? sp.assunto : "",
  };
}

export const temFiltro = (f: FiltroRiscos) => !!(f.q || f.dono || f.area || f.assunto);

/** Os filtros ligados, prontos para um link. `extra` entra na frente (ex.: a aba do cartão). */
export function filtroNaUrl(f: FiltroRiscos, extra: Record<string, string> = {}): string {
  const p = new URLSearchParams(extra);
  for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Área do risco: a do fornecedor; sem fornecedor, a do dono do risco. */
export function areaDoRisco(r: RiscoFiltravel, areaDaPessoa: ReadonlyMap<string, string | null>): string | null {
  return r.vendor_area_id ?? (r.risk_owner_id ? (areaDaPessoa.get(r.risk_owner_id) ?? null) : null);
}

export function filtrarRiscos<T extends RiscoFiltravel>(lista: T[], f: FiltroRiscos, areaDaPessoa: ReadonlyMap<string, string | null>): T[] {
  const alvo = semAcento(f.q);
  // "RISCO-12", "risco 012" e "#12" acham o RISCO-012, e só ele.
  const numero = alvo.match(/^(?:risco[- ]?|#)0*(\d+)$/)?.[1];
  return lista.filter((r) => {
    if (numero ? numeroRisco(r.code) !== numero : alvo && ![r.code, r.title, r.vendor_name, r.source_ref].some((t) => t && semAcento(t).includes(alvo))) return false;
    if (f.dono && (f.dono === "sem" ? r.risk_owner_id : r.risk_owner_id !== f.dono)) return false;
    if (f.assunto && r.category !== f.assunto) return false;
    if (f.area) {
      const a = areaDoRisco(r, areaDaPessoa);
      if (f.area === "sem" ? a : a !== f.area) return false;
    }
    return true;
  });
}
