import { Card } from "@/components/ui/card";

/** Shown to roles that do not read the ROPA (CISO, comitê). RLS returns nothing to them anyway. */
export function RopaNoAccess() {
  return (
    <Card className="p-5 text-sm">
      <p className="font-medium">Seu papel não lê o inventário de dados pessoais (ROPA).</p>
      <p className="mt-1 text-muted-foreground">
        O ROPA é um mapa de onde estão os dados pessoais, então o acesso é restrito: Encarregado e analista leem e editam,
        o admin só lê, e o dono de risco vê as operações da própria área. Os riscos de privacidade chegam ao CISO e ao comitê
        pelo registro de riscos.
      </p>
    </Card>
  );
}
