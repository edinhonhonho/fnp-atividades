import { useEffect, useRef, useState } from "react";
import { Clock, X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import "./horas.css";

/** Aviso ao concluir uma atividade sem horas: permite informar o tempo gasto na hora. */
export function HorasPrompt() {
  const { horasPendente, dispensarHoras, updateTask } = useWorkspace();
  const [v, setV] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setV("");
    if (!horasPendente) return;
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === "Escape" && dispensarHoras();
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [horasPendente, dispensarHoras]);
  if (!horasPendente) return null;
  const n = Math.max(0, Math.round((parseFloat(v.replace(",", ".")) || 0) * 10) / 10);
  const salvar = (h: number) => {
    if (h > 0) void updateTask(horasPendente.id, { hours_spent: h });
    dispensarHoras();
  };
  return (
    <div className="hp" role="alertdialog" aria-label="Informar horas">
      <button className="hp-x" onClick={dispensarHoras} aria-label="Fechar"><X size={14} /></button>
      <div className="hp-h"><span className="hp-ic"><Clock size={20} /></span><div><b>Quanto tempo levou?</b><small>Atividade concluída sem horas registradas</small></div></div>
      <p className="hp-t">{horasPendente.title || "Sem título"}</p>
      <div className="hp-quick">
        {[[0.5, "30 min"], [1, "1 h"], [2, "2 h"], [3, "3 h"], [4, "4 h"]].map(([h, l]) => <button key={h} onClick={() => salvar(h as number)}>{l}</button>)}
      </div>
      <div className="hp-row">
        <label>
          <input ref={ref} inputMode="decimal" placeholder="Outro valor" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.,]/g, ""))} onKeyDown={(e) => e.key === "Enter" && salvar(n)} />
          <em>horas</em>
        </label>
        <button className="hp-save" disabled={!n} onClick={() => salvar(n)}>Registrar</button>
        <button className="hp-skip" onClick={dispensarHoras}>Agora não</button>
      </div>
    </div>
  );
}
