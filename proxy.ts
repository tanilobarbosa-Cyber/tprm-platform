import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { supabaseEnv } from "./lib/supabase/env";

// Refreshes the Supabase session cookie on every request and blocks the
// protected area for anyone not signed in. MFA (aal2) is checked again
// on the page itself and, for data, by RLS in the database.
export async function proxy(request: NextRequest) {
  try {
    return await handle(request);
  } catch (err) {
    // Shows up in Vercel > Project > Logs. Never includes secret values.
    console.error("[proxy]", err instanceof Error ? err.message : "unknown error");
    return new NextResponse(
      "Erro de configuração do servidor. Veja Vercel > Logs, mensagem [proxy].",
      { status: 500, headers: { "content-type": "text/plain; charset=utf-8" } },
    );
  }
}

async function handle(request: NextRequest) {
  let response = NextResponse.next({ request });
  const { url, key } = supabaseEnv();

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options),
        );
      },
    },
  });

  // getClaims() validates the JWT; do not trust getSession() on the server.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const path = request.nextUrl.pathname;
  const needsLogin =
    path.startsWith("/painel") || path.startsWith("/mfa") || (path.startsWith("/fornecedor") && !path.startsWith("/fornecedor/entrar"));
  if (needsLogin && !signedIn) {
    const to = request.nextUrl.clone();
    to.pathname = path.startsWith("/fornecedor") ? "/fornecedor/entrar" : "/login";
    to.search = "";
    return NextResponse.redirect(to);
  }

  return response;
}

export const config = {
  matcher: ["/painel/:path*", "/mfa/:path*", "/login", "/fornecedor/:path*", "/fornecedor"],
};
