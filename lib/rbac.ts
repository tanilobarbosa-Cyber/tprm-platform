/**
 * RBAC na interface: espelho das regras do banco (docs/rbac.md).
 *
 * O banco é a fonte da verdade (RLS e funções security definer). Estas listas só servem para
 * a tela não mostrar o que o banco recusaria; esconder não é controle. Toda mudança aqui
 * acompanha uma migração e uma linha na matriz de docs/rbac.md.
 *
 * Passo 5 do I2b: as checagens de papel espalhadas nas telas vêm para cá aos poucos.
 */

/** Migração 038: quem lê nome e e-mail dos contatos do portal (`can_read_vendor_contacts()`). */
export const VENDOR_CONTACT_READERS = ["admin", "analyst", "dpo"] as const;

export const canReadVendorContacts = (role: string | null | undefined) =>
  !!role && (VENDOR_CONTACT_READERS as readonly string[]).includes(role);
