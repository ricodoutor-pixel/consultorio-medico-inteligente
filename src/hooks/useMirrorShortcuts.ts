import { useEffect, useRef } from "react";
import type { Command } from "@/hooks/useCommanding";

const PLACES: Record<string, "back" | "home" | undefined> = { Escape: "back", Home: "home" };
/** Onde a pessoa escreve ou responde nesta página, as teclas são da página. A caixa que repassa as letras ao celular não conta. */
const OWN_KEYS = "input, select, textarea:not([data-phone-keyboard]), [role=dialog], [role=alertdialog]";

/** Esc volta e Home vai ao início, no celular. Com uma pergunta na tela, Esc desiste dela. */
export function useMirrorShortcuts(active: boolean, full: boolean, command: Command, cancel?: () => void) {
  const latest = useRef({ command, cancel });
  useEffect(() => { latest.current = { command, cancel }; });

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const to = PLACES[event.key];
      if (!to || event.defaultPrevented || event.isComposing || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest(OWN_KEYS)) return;
      event.preventDefault();
      const { command, cancel } = latest.current;
      if (!cancel) void command({ do: "go", to });
      else if (to === "back") cancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [active]);

  // Em tela cheia, Esc sairia dela. O Chrome e o Edge deixam reservá-lo para a página: sair passa a ser segurar Esc, e o
  // próprio navegador avisa. Nos outros, o primeiro Esc sai da tela cheia.
  useEffect(() => {
    const { keyboard } = navigator as Navigator & { keyboard?: { lock(keys: string[]): Promise<void>; unlock(): void } };
    if (!active || !full || !keyboard) return;
    void keyboard.lock(["Escape"]).catch(() => {});
    return () => keyboard.unlock();
  }, [active, full]);
}
