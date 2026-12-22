#!/usr/bin/env python3
"""Gera a pasta de PDFs sintéticos da carga supabase/seed/demo_ciclo_curto.sql.

Uso: python3 scripts/demo/gerar-evidencias-ciclo-curto.py [pasta_saida]
Saída: <pasta_saida>/q/<avaliação>/<posição>/<arquivo>.pdf, com os mesmos ids que a carga
calcula (md5 do nome do fornecedor e da posição). Arraste a pasta "q" para a raiz do bucket
"evidencias" no Supabase. Só dado sintético: o PDF é o mesmo em todos os caminhos e diz que
é documento de demonstração. Gera posições de 1 a MAX_POS para cada fornecedor da lista,
porque a composição do questionário depende do ambiente; a carga usa só as que precisa.
"""
import hashlib, os, sys, uuid

# Fornecedores fictícios que as cargas deixam "Ativo" ou "Em contratação" (demo_seed.sql).
VENDORS = [
    "Aurora Facilities Ltda", "Delta Pagamentos S.A.", "Eta Telecom S.A.", "Fi Cobrança Ltda",
    "Gama Logística Ltda", "Mi Consultoria S.A.", "Ni Assinaturas Ltda", "Pi Benefícios Ltda",
    "Psi Impressão Ltda", "Qui Saúde Ocupacional S.A.", "Xi Data Center S.A.", "Zeta Backup Ltda",
    "Épsilon Analytics Ltda", "Ômega Arquivos S.A.", "Ômicron ERP Conectores Ltda",
]
MAX_POS = 40


def md5_uuid(text: str) -> str:
    return str(uuid.UUID(hashlib.md5(text.encode("utf-8")).hexdigest()))


def pdf_bytes() -> bytes:
    lines = [
        (18, "Evidência sintética de demonstração"),
        (12, "Documento genérico usado pela carga de demonstração do TPRM."),
        (12, "Empresa fictícia. Nenhum dado real."),
        (12, ""),
        (12, "DOCUMENTO SINTÉTICO PARA DEMONSTRAÇÃO. NÃO É UM DOCUMENTO REAL."),
    ]
    y, parts = 770, []
    for size, text in lines:
        parts.append(f"BT /F1 {size} Tf 60 {y} Td ({text}) Tj ET")
        y -= 40 if size == 18 else 22
    stream = "\n".join(parts).encode("cp1252")
    objs = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    ]
    out, offs = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offs.append(len(out))
        out += b"%d 0 obj\n" % i + o + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n" + b"".join(b"%010d 00000 n \n" % o for o in offs)
    out += b"trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % xref
    return out


def main() -> None:
    root = sys.argv[1] if len(sys.argv) > 1 else "evidencias-ciclo-curto"
    data = pdf_bytes()
    n = 0
    for name in VENDORS:
        a = md5_uuid("tprm-demo-ciclo-curto:" + name)
        for pos in range(1, MAX_POS + 1):
            d = os.path.join(root, "q", a, str(pos))
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, md5_uuid(f"tprm-demo-evid:{a}:{pos}") + ".pdf"), "wb") as fh:
                fh.write(data)
            n += 1
    print(f"{n} arquivos em {root}/q  sha256={hashlib.sha256(data).hexdigest()}  bytes={len(data)}")


if __name__ == "__main__":
    main()
