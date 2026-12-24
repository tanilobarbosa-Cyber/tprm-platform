/** Regras de tela dos Visitantes da demo (UX-17h5, página 38 do desenho). O banco manda: migrações 027, 028 e 094. */

export type Visitor = {
  email: string;
  display_name: string;
  status: "ativo" | "encerrado" | "convite_aberto" | "convite_vencido";
  access_expires_at: string | null;
  last_access: string | null;
  invited_at: string;
};

export type AbaVisitantes = "acesso" | "convites" | "encerrados";

export function abaDosVisitantes(v: string | undefined): AbaVisitantes {
  return v === "convites" || v === "encerrados" ? v : "acesso";
}

/** Convite vencido fica junto dos abertos: é lá que se convida de novo. */
export function separarVisitantes(todos: Visitor[]) {
  return {
    acesso: todos.filter((v) => v.status === "ativo"),
    convites: todos.filter((v) => v.status === "convite_aberto" || v.status === "convite_vencido"),
    encerrados: todos.filter((v) => v.status === "encerrado"),
  };
}

/**
 * Mensagem que o administrador copia e manda (a plataforma não envia e-mail de convite).
 * Não leva segredo: só o endereço público de entrada e o e-mail da própria pessoa.
 */
export function textoConvite(c: { nome: string; email: string; dias: number; valeAte: string; origem: string }): string {
  return [
    `Olá, ${c.nome}!`,
    "",
    "Você pode conhecer a Centerline, meu projeto de portfólio em GRC (riscos, terceiros e privacidade).",
    "",
    `Entre em ${c.origem}/visitante/entrar com este e-mail (${c.email}) e o código que vai chegar. No primeiro acesso, você cadastra um app autenticador.`,
    "",
    `O convite vale até ${c.valeAte}. Depois do primeiro acesso, você tem ${c.dias} ${c.dias === 1 ? "dia" : "dias"} para ver tudo, sem alterar nada.`,
    "",
    "Todos os dados são sintéticos. Sugestão de roteiro: abra o fornecedor Épsilon e siga da avaliação até a carta de aceite.",
    "",
    "Tanilo Barbosa",
  ].join("\n");
}
