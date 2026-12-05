import Link from "next/link";

export default function Home() {
  return (
    <main style={{ maxWidth: 640, margin: "4rem auto", padding: "0 1rem" }}>
      <h1>TPRM Platform</h1>
      <p>Gestão de risco de terceiros com ISO 27001 Anexo A e LGPD.</p>
      <p>
        <Link href="/login">Entrar</Link>
      </p>
      <p>
        <small>Projeto de portfólio. Usa apenas dados sintéticos.</small>
      </p>
    </main>
  );
}
