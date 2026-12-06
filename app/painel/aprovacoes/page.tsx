import { redirect } from "next/navigation";

/** Risk acceptances moved into the risk module (migration 026). Old links keep working. */
export default function AprovacoesRedirect() {
  redirect("/painel/riscos/aceites");
}
