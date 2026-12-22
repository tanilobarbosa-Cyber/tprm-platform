import { notFound } from "next/navigation";

/** Endereço do painel que não existe cai no 404 do painel, com o menu (UX-5, item 28). */
export default function PainelResto() {
  notFound();
}
