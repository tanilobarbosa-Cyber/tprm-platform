"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { friendlyDbError, requireStaff } from "@/lib/vendors/session";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function go(vendorId: string, kind: "erro" | "ok", msg: string): never {
  redirect(`/painel/fornecedores/${vendorId}?${kind}=${encodeURIComponent(msg)}#contatos`);
}

/** Staff only (RLS): a vendor person allowed in the portal. Demo vendors only accept @example.com (database rule). */
export async function addVendorContact(vendorId: string, fd: FormData) {
  if (!UUID.test(vendorId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("vendor_contacts").insert({
    vendor_id: vendorId,
    name: String(fd.get("name") ?? "").trim().slice(0, 120),
    email: String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 200),
  });
  if (error) {
    console.error("[contacts] add", error.message);
    go(vendorId, "erro", friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  go(vendorId, "ok", "contato");
}

/** Cuts portal access on the next request. Cannot be undone (add the person again). */
export async function deactivateVendorContact(vendorId: string, contactId: string) {
  if (!UUID.test(vendorId) || !UUID.test(contactId)) redirect("/painel/fornecedores");
  const { supabase } = await requireStaff();
  const { error } = await supabase.from("vendor_contacts").update({ active: false }).eq("id", contactId).eq("vendor_id", vendorId);
  if (error) {
    console.error("[contacts] deactivate", error.message);
    go(vendorId, "erro", friendlyDbError(error.message));
  }
  revalidatePath(`/painel/fornecedores/${vendorId}`);
  go(vendorId, "ok", "contato_desativado");
}
