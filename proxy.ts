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

// Optional extra lock for the TESTING environment only (defense in depth, not a
// replacement for MFA and RLS). Turned on by HML_GATE_PASSWORD, a Sensitive
// variable that exists only in the testing Vercel project; the demo does not
// have it, so the demo is unaffected. Browser asks for a password (Basic Auth,
// any user name). Vercel Cron keeps its own bearer secret.
function gate(request: NextRequest): NextResponse | null {
  const secret = process.env.HML_GATE_PASSWORD;
  if (!secret) return null;
  if (request.nextUrl.pathname.startsWith("/api/cron/")) return null;
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Basic ")) {
    let given = "";
    try {
      given = atob(header.slice(6)).split(":").slice(1).join(":");
    } catch {
      given = "";
    }
    if (safeEqual(given, secret)) return null;
  }
  return new NextResponse("Ambiente de homologação: acesso restrito.", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="TPRM homologacao", charset="UTF-8"', "Cache-Control": "no-store" },
  });
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const SESSION_PATHS = ["/painel", "/mfa", "/login", "/fornecedor"];

async function handle(request: NextRequest) {
  const blocked = gate(request);
  if (blocked) return blocked;
  if (!SESSION_PATHS.some((p) => request.nextUrl.pathname.startsWith(p))) return NextResponse.next();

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
  // Every page (for the optional testing gate); the session refresh above still
  // runs only on SESSION_PATHS. Static files are skipped.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg).*)"],
};
