import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";
import { ValidacaoPt } from "@/components/app/validacao-pt";

// next/font downloads the files at build time and serves them from our own domain:
// no request to Google from the visitor's browser (no IP leak, no CSP change).
// Identidade Centerline: IBM Plex Sans e Plex Mono (licença OFL).
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex-sans", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Centerline · GRC", template: "%s · Centerline" },
  description: "Centerline · GRC: risco e privacidade no centro, com terceiros (TPRM) e indicadores na mesma linha. Projeto de portfólio com dados sintéticos.",
};

// Tema (UX-15b, Minha conta > Aparência): roda antes de pintar a página para não piscar o tema errado.
// "tema" no localStorage = "claro", "escuro" ou "sistema" (segue o aparelho, inclusive se ele mudar com
// a página aberta). Sem valor, abre no claro (24/12/2026): é a primeira impressão de quem visita. Texto fixo, sem dado de fora: a CSP já permite script inline do próprio site.
const TEMA_SCRIPT = `(function(){try{var t=localStorage.getItem("tema");var m=window.matchMedia("(prefers-color-scheme: dark)");
function a(){var e=t==="escuro"||(t==="sistema"&&m.matches);document.documentElement.dataset.tema=e?"escuro":"claro"}
a();m.addEventListener("change",function(){t=localStorage.getItem("tema");a()})}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: TEMA_SCRIPT }} />
      </head>
      <body className="min-h-dvh font-sans">
        {children}
        {/* UX-17e: avisos de campo em português em todas as telas. */}
        <ValidacaoPt />
      </body>
    </html>
  );
}
