import { useState } from "react";
import { Archive, ArchiveRestore, Plus, Trash2, X } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { AREAS, PROJECT_COLORS, areasOf, type Area, type Project } from "../lib/types";
import "./dialog.css";

const PRESETS = [...PROJECT_COLORS, "#103758", "#e8743b", "#6b7280", "#14b8a6", "#c026d3", "#84a216"];
const HEX = /^#[0-9a-f]{6}$/i;

/** Escolha de cor: cores prontas e qualquer outra, pelo seletor ou pelo código hexadecimal. */
function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const [hex, setHex] = useState(value);
  const set = (c: string) => { setHex(c); onChange(c); };
  return (
    <div className="cp">
      <div className="cp-sw">
        {PRESETS.map((c) => (
          <button key={c} className={value.toLowerCase() === c ? "on" : ""} style={{ background: c }} onClick={() => set(c)} aria-label={`Cor ${c}`} />
        ))}
      </div>
      <div className="cp-any">
        <label className="cp-native" style={{ background: value }} title="Escolher qualquer cor">
          <input type="color" value={HEX.test(value) ? value : "#2563b0"} onChange={(e) => set(e.target.value)} />
        </label>
        <input
          className="cp-hex"
          value={hex}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => { const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`; setHex(v); if (HEX.test(v)) onChange(v.toLowerCase()); }}
          onBlur={() => setHex(value)}
          aria-label="Código da cor"
        />
        <span className="muted">Qualquer cor: use o quadrado ou digite o código.</span>
      </div>
    </div>
  );
}

export function ProjectsDialog({ onClose }: { onClose: () => void }) {
  const { area, me, projects, tasks, createProject, updateProject, deleteProject } = useWorkspace();
  const permitidas = areasOf(me);
  const [name, setName] = useState("");
  const [gerencia, setGerencia] = useState<Area>(area);
  const [aberto, setAberto] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    const used = projects.map((p) => p.color.toLowerCase());
    await createProject(n, PRESETS.find((c) => !used.includes(c)) ?? PRESETS[projects.length % PRESETS.length]!, gerencia);
    setName("");
  };

  const ativos = projects.filter((p) => !p.archived);
  const arquivados = projects.filter((p) => p.archived);
  const nAtiv = (p: Project) => tasks.filter((t) => t.project_id === p.id).length;
  const short = (a: Area) => AREAS.find((x) => x.key === a)?.short ?? a;

  const linha = (p: Project) => (
    <div key={p.id} className={`pj${p.archived ? " arch" : ""}`}>
      <div className="pj-main">
        <button className={`pj-dot${aberto === p.id ? " on" : ""}`} style={{ background: p.color }} onClick={() => setAberto(aberto === p.id ? null : p.id)} aria-label="Mudar a cor" title="Mudar a cor" />
        <input className="pj-name" defaultValue={p.name} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && updateProject(p.id, { name: e.target.value.trim() })} aria-label="Nome do projeto" />
        {permitidas.length > 1 && (
          <select value={p.area} onChange={(e) => void updateProject(p.id, { area: e.target.value as Area })} aria-label="Gerência do projeto" title="Gerência do projeto">
            {permitidas.map((a) => <option key={a} value={a}>{short(a)}</option>)}
          </select>
        )}
        <span className="muted pj-n">{nAtiv(p)} {nAtiv(p) === 1 ? "atividade" : "atividades"}</span>
        <button className="tool" title={p.archived ? "Reativar" : "Arquivar"} onClick={() => updateProject(p.id, { archived: !p.archived })}>
          {p.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
        </button>
        <button className="tool danger" title="Excluir" onClick={() => setExcluindo(excluindo === p.id ? null : p.id)}><Trash2 size={15} /></button>
      </div>
      {aberto === p.id && <ColorPicker value={p.color} onChange={(c) => void updateProject(p.id, { color: c })} />}
      {excluindo === p.id && (
        <div className="pj-del">
          <span>Excluir <b>{p.name}</b>? As {nAtiv(p)} atividades ficam sem projeto e o orçamento e os lançamentos dele são apagados. Não dá para desfazer.</span>
          <button className="tool" onClick={() => setExcluindo(null)}>Cancelar</button>
          <button className="btn-danger" onClick={() => { setExcluindo(null); void deleteProject(p.id); }}>Excluir projeto</button>
        </div>
      )}
    </div>
  );

  return (
    <>
      <div className="dlg-scrim" onClick={onClose} />
      <div className="dlg dlg-wide" role="dialog" aria-label="Projetos">
        <div className="dlg-head">
          <h2>Projetos</h2>
          <button className="tool" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="dlg-body">
          <p className="muted set-note">Os projetos servem de filtro nas atividades e de base para as finanças. Clique na bolinha para mudar a cor; use o seletor de gerência para mover um projeto (as atividades e as finanças vão junto).</p>

          <div className="prj-add">
            <input placeholder="Nome do novo projeto…" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} />
            {permitidas.length > 1 && (
              <select value={gerencia} onChange={(e) => setGerencia(e.target.value as Area)} aria-label="Gerência">
                {permitidas.map((a) => <option key={a} value={a}>{short(a)}</option>)}
              </select>
            )}
            <button className="btn-new" onClick={() => void add()}><Plus size={14} /> Adicionar</button>
          </div>

          <div className="set-sec">{AREAS.find((a) => a.key === area)?.short} · {ativos.length} {ativos.length === 1 ? "projeto" : "projetos"}</div>
          {ativos.length === 0 && <p className="muted set-note">Nenhum projeto nesta gerência ainda.</p>}
          {ativos.map(linha)}

          {arquivados.length > 0 && (
            <>
              <div className="set-sec">Arquivados · somem das opções, mas as atividades antigas continuam ligadas a eles</div>
              {arquivados.map(linha)}
            </>
          )}
        </div>
      </div>
    </>
  );
}
