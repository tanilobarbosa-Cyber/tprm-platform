import type { Metadata } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "TPRM Platform", template: "%s · TPRM Platform" },
  description: "Plataforma de gestão de risco de terceiros em construção, com biblioteca multi-framework (ISO 27001, NIST CSF, CIS, LGPD e outros). Dados sintéticos.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
