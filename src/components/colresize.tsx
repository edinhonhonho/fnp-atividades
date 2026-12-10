import { useCallback, useState } from "react";

/** Larguras de coluna ajustáveis e lembradas no navegador. */
export function useColWidths(storageKey: string, defaults: Record<string, number>) {
  const [w, setW] = useState<Record<string, number>>(() => {
    try { return { ...defaults, ...(JSON.parse(localStorage.getItem(storageKey) || "{}") as Record<string, number>) }; } catch { return defaults; }
  });
  const set = useCallback((k: string, n: number) => {
    setW((c) => {
      const nx = { ...c, [k]: Math.max(60, Math.round(n)) };
      try { localStorage.setItem(storageKey, JSON.stringify(nx)); } catch { /* ignora */ }
      return nx;
    });
  }, [storageKey]);
  const reset = useCallback(() => { setW(defaults); try { localStorage.removeItem(storageKey); } catch { /* ignora */ } }, [storageKey, defaults]);
  return { w, set, reset };
}

export type ColWidths = ReturnType<typeof useColWidths>;

/** Alça no canto direito do cabeçalho; arraste para mudar a largura (duplo clique restaura). */
export function ColResize({ k, cw }: { k: string; cw: ColWidths }) {
  return (
    <span
      className="rz"
      title="Arraste para ajustar a largura"
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => { e.stopPropagation(); cw.reset(); }}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const x0 = e.clientX, w0 = cw.w[k] ?? 120;
        const move = (ev: PointerEvent) => cw.set(k, w0 + ev.clientX - x0);
        const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); document.body.style.cursor = ""; };
        document.body.style.cursor = "col-resize";
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      }}
    />
  );
}
