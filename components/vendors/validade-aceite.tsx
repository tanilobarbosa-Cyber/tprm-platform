"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { dia } from "@/lib/datas";
import { passaDoPrazo } from "@/lib/riscos/aceites";

/** "Válido até" do pedido de aceite, com aviso quando passa do prazo de tratamento do risco (101, item 75). Só avisa. */
export function ValidadeAceite({ id, prazo }: { id: string; prazo: string | null }) {
  const [ate, setAte] = useState("");
  return (
    <>
      <Label htmlFor={id} className="text-xs">Válido até</Label>
      <Input id={id} name="valid_until" type="date" required aria-describedby={`${id}-dica`} onChange={(e) => setAte(e.target.value)} />
      <p id={`${id}-dica`} role="status" className={passaDoPrazo(ate, prazo) ? "text-xs font-medium text-warning-text" : "text-xs text-muted-foreground"}>
        {!prazo
          ? "Este risco está sem prazo de tratamento."
          : passaDoPrazo(ate, prazo)
            ? `Passa do prazo de tratamento (${dia(prazo)}). O tratamento continua devido nessa data: explique na justificativa por que o aceite vai além.`
            : `Prazo de tratamento do risco: ${dia(prazo)}.`}
      </p>
    </>
  );
}
