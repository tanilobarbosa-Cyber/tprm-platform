"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/**
 * UX-5, item 30: caixa de tabela (`.rola-x`) que de fato rola para o lado entra no Tab, para rolar
 * com as setas (WCAG 2.1.1). Caixa que cabe inteira na tela fica fora do Tab, para não criar parada vazia.
 */
export function RolaXFoco() {
  const pathname = usePathname();
  useEffect(() => {
    const boxes = Array.from(document.querySelectorAll<HTMLElement>(".rola-x"));
    const sync = () => {
      for (const el of boxes) {
        if (el.scrollWidth > el.clientWidth + 1) {
          el.tabIndex = 0;
          if (!el.hasAttribute("aria-label")) {
            const title = el.querySelector("caption, h2, h3")?.textContent?.trim();
            el.setAttribute("aria-label", title ? `${title} (role para o lado)` : "Tabela (role para o lado)");
            el.setAttribute("role", "region");
          }
        } else {
          el.removeAttribute("tabindex");
        }
      }
    };
    sync();
    const ro = new ResizeObserver(sync);
    boxes.forEach((el) => ro.observe(el));
    return () => ro.disconnect();
  }, [pathname]);
  return null;
}
