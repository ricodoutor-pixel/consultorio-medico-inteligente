import { useLayoutEffect } from "react";

/** Fundo branco enquanto a página estiver aberta (menu superior e barra inferior incluídos). */
export function useLightPage() {
  useLayoutEffect(() => {
    const c = document.documentElement.classList;
    const dark = c.contains("dark");
    c.add("tema-claro");
    c.remove("dark");
    return () => {
      c.remove("tema-claro");
      if (dark) c.add("dark");
    };
  }, []);
}
