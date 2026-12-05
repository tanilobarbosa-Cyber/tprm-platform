import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "TPRM Platform",
  description: "Third-party risk management platform (synthetic data only).",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", margin: 0 }}>{children}</body>
    </html>
  );
}
