import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

// next/font downloads the files at build time and serves them from our own domain:
// no request to Google from the visitor's browser (no IP leak, no CSP change).
// Identidade Centerline: IBM Plex Sans e Plex Mono (licença OFL).
const sans = IBM_Plex_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-plex-sans", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Centerline · GRC", template: "%s · Centerline" },
  description: "Centerline · GRC: risco e privacidade no centro, com terceiros (TPRM) e indicadores na mesma linha. Projeto de portfólio com dados sintéticos.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
