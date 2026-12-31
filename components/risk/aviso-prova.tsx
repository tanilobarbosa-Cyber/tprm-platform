import Link from "next/link";
import { Alert } from "@/components/ui/alert";

export type ProvaRepetida = { risk_id: string; file_name: string; other_risk_id: string | null; other_title: string | null };

/**
 * A mesma prova (mesmo conteúdo de arquivo) em dois riscos (item 38, migração 103). Só avisa: às vezes um
 * documento prova as duas coisas, e quem valida é que sabe. O título do outro risco só vem para quem o vê.
 */
export function AvisoProvaRepetida({ provas }: { provas: ProvaRepetida[] }) {
  if (provas.length === 0) return null;
  return (
    <Alert variant="warning">
      <p className="font-medium">A mesma prova foi usada em mais de um risco. Confira se ela serve para os dois.</p>
      <ul className="mt-1 space-y-1">
        {provas.map((p) => (
          <li key={`${p.risk_id}-${p.other_risk_id ?? "x"}-${p.file_name}`} className="break-words">
            {p.file_name}: também em{" "}
            {p.other_risk_id ? (
              <Link href={`/painel/riscos/${p.other_risk_id}`} className="font-medium underline underline-offset-2">{p.other_title}</Link>
            ) : (
              "um risco fora do seu acesso"
            )}
          </li>
        ))}
      </ul>
    </Alert>
  );
}
