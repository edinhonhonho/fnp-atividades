import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface Opt { value: string; label: string; hint?: string; dot?: string }

/** Seletor próprio (no lugar do <select> do navegador): menu com marca na opção atual e dica opcional. */
export function Select({ value, options, onChange, placeholder, disabled, className = "", align = "left" }: {
  value: string; options: Opt[]; onChange: (v: string) => void; placeholder?: string; disabled?: boolean; className?: string; align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; w: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const cur = options.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const r = btn.current!.getBoundingClientRect();
    const w = Math.max(r.width, 220);
    const left = align === "right" ? Math.max(8, r.right - w) : Math.min(r.left, innerWidth - w - 8);
    const alto = options.length * 46 + 12;
    const top = r.bottom + 6 + alto > innerHeight ? Math.max(8, r.top - alto - 6) : r.bottom + 6;
    setPos({ left, top, w });
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    addEventListener("keydown", k, true);
    return () => removeEventListener("keydown", k, true);
  }, [open, align, options.length]);

  return (
    <>
      <button ref={btn} type="button" disabled={disabled} className={`sel${open ? " open" : ""} ${className}`} onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        {cur?.dot && <i className="sel-dot" style={{ background: cur.dot }} />}
        <span className="sel-v">{cur?.label ?? placeholder ?? "Selecionar"}</span>
        <ChevronDown size={14} />
      </button>
      {open && pos && createPortal(
        <>
          <div className="sel-scrim" onClick={() => setOpen(false)} />
          <div className="sel-menu" role="listbox" style={{ left: pos.left, top: pos.top, width: pos.w }}>
            {options.map((o) => (
              <button key={o.value} role="option" aria-selected={o.value === value} className={o.value === value ? "on" : ""} onClick={() => { setOpen(false); if (o.value !== value) onChange(o.value); }}>
                {o.dot && <i className="sel-dot" style={{ background: o.dot }} />}
                <span className="sel-t"><b>{o.label}</b>{o.hint && <small>{o.hint}</small>}</span>
                {o.value === value && <Check size={15} />}
              </button>
            ))}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
