import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addVendorContact, deactivateVendorContact } from "@/app/painel/fornecedores/contacts-actions";
import { diaHora } from "@/lib/datas";
import { ActionForm } from "@/components/ui/action-form";

export type VendorContact = {
  id: string;
  name: string;
  email: string;
  active: boolean;
  user_id: string | null;
  last_login_at: string | null;
  deactivated_at: string | null;
};

const fmt = (d: string | null) => (d ? diaHora(d) : "–");

/** People of the vendor who can sign in to the portal (code by e-mail). */
export function ContactsCard({ vendorId, contacts, canEdit, isDemo }: { vendorId: string; contacts: VendorContact[]; canEdit: boolean; isDemo: boolean }) {
  return (
    <Card id="contatos" className="scroll-mt-6 p-5">
      <h2 className="font-semibold">Acesso ao portal do fornecedor</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Cada contato entra em <span className="font-mono">/fornecedor/entrar</span> com um código enviado ao e-mail e vê só os
        questionários e ações desta empresa. Desativar corta o acesso na hora.
        {isDemo && " Fornecedor de demonstração: só e-mails @example.com."}
      </p>
      <ul className="mt-3 divide-y text-sm">
        {contacts.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className={c.active ? "" : "opacity-60"}>
              <p className="font-medium">{c.name} <span className="font-normal text-muted-foreground">· {c.email}</span></p>
              <p className="text-xs text-muted-foreground">
                {c.active
                  ? c.user_id
                    ? `Último acesso ${fmt(c.last_login_at)}`
                    : "Ainda não entrou"
                  : `Desativado em ${fmt(c.deactivated_at)}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={c.active ? "success" : "outline"}>{c.active ? "Ativo" : "Desativado"}</Badge>
              {canEdit && c.active && (
                <ActionForm action={deactivateVendorContact.bind(null, vendorId, c.id)}>
                  <Button type="submit" size="sm" variant="outline">Desativar</Button>
                </ActionForm>
              )}
            </div>
          </li>
        ))}
        {contacts.length === 0 && <li className="py-4 text-center text-muted-foreground">Nenhum contato com acesso.</li>}
      </ul>
      {canEdit && (
        <ActionForm action={addVendorContact.bind(null, vendorId)} className="mt-4 grid gap-3 border-t pt-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div className="space-y-1">
            <Label htmlFor="contact-name" className="text-xs">Nome</Label>
            <Input id="contact-name" name="name" required minLength={2} maxLength={120} placeholder="Nome fictício" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="contact-email" className="text-xs">E-mail</Label>
            <Input id="contact-email" name="email" type="email" required maxLength={200} placeholder={isDemo ? "contato@example.com" : "contato@fornecedor.com"} />
          </div>
          <Button type="submit" variant="outline">Dar acesso</Button>
        </ActionForm>
      )}
    </Card>
  );
}
