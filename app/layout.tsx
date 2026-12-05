import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

// next/font downloads the files at build time and serves them from our own domain:
// no request to Google from the visitor's browser (no IP leak, no CSP change).
const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains-mono", display: "swap" });

export const metadata: Metadata = {
  title: { default: "TPRM Platform", template: "%s · TPRM Platform" },
  description: "Plataforma de gestão de risco de terceiros em construção, com biblioteca multi-framework (ISO 27001, NIST CSF, CIS, LGPD e outros). Dados sintéticos.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${mono.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
