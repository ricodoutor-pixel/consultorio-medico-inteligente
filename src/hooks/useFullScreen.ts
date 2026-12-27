import { useEffect, useState, type RefObject } from "react";

/** Mostra um pedaço da página em tela cheia. Sair pelo Esc também conta, e sem `active` ele sai sozinho. */
export function useFullScreen(element: RefObject<HTMLElement>, active: boolean) {
  const [full, setFull] = useState(false);
  useEffect(() => {
    const follow = () => setFull(element.current !== null && document.fullscreenElement === element.current);
    document.addEventListener("fullscreenchange", follow);
    return () => document.removeEventListener("fullscreenchange", follow);
  }, [element]);
  useEffect(() => { if (full && !active) void document.exitFullscreen().catch(() => {}); }, [full, active]);

  return {
    full,
    /** Nulo onde o navegador não oferece tela cheia. */
    toggle: document.fullscreenEnabled
      ? () => void (full ? document.exitFullscreen() : element.current?.requestFullscreen())?.catch(() => {})
      : null,
  };
}
