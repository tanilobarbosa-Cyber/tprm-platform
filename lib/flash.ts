// Mensagem de erro de uma ação do servidor, sem passar pela URL (UX-1, item 6).
//
// Antes, a ação redirecionava para "?erro=<texto>" e a página mostrava o texto: qualquer
// pessoa podia montar um link com uma mensagem falsa ("ligue para..."), o golpe que a
// OWASP chama de content spoofing. Agora a ação grava o texto num cookie de vida curta
// (60 s, SameSite=Lax, só este site) e redireciona para a página limpa. O componente
// FlashError lê o cookie no navegador, mostra a mensagem uma vez e apaga o cookie.
// Outro site não consegue gravar esse cookie, então um link nunca mostra texto inventado.
// O cookie não é httpOnly porque o navegador precisa ler e apagar; ele só guarda a
// mensagem que o próprio servidor escreveu, nada de sessão ou dado sigiloso.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { FLASH_ERROR_COOKIE } from "./flash-cookie";

/** Grava a mensagem de erro e redireciona. Use sempre com await (ou return await). */
export async function redirectWithError(path: string, message: string): Promise<never> {
  (await cookies()).set(FLASH_ERROR_COOKIE, message.slice(0, 300), {
    sameSite: "lax",
    path: "/",
    maxAge: 60,
    secure: process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_TPRM_LOCAL_SUPABASE !== "1",
  });
  redirect(path);
}
