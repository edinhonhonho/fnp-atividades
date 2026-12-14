import { useState } from "react";
import { Archive, ArchiveRestore, FolderKanban, Plus, Trash2 } from "lucide-react";
import { useWorkspace } from "../lib/store";
import { AREAS, PROJECT_COLORS, areasOf, isGestor, type Area, type Project } from "../lib/types";
import { Select } from "./Select";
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

export function ProjectsPanel() {
  const { me, allProjects, createProject, updateProject, deleteProject } = useWorkspace();
  const permitidas = areasOf(me);
  const [name, setName] = useState("");
  const [gerencia, setGerencia] = useState<Area>(permitidas[0] ?? "mobilidade");
  const [aberto, setAberto] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  const opcoes = permitidas.map((a) => ({ value: a, label: AREAS.find((x) => x.key === a)!.short }));

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    const used = allProjects.map((p) => p.color.toLowerCase());
    await createProject(n, PRESETS.find((c) => !used.includes(c)) ?? PRESETS[allProjects.length % PRESETS.length]!, gerencia);
    setName("");
  };

  const linha = (p: Project) => (
    <div key={p.id} className={`pj${p.archived ? " arch" : ""}`}>
      <div className="pj-main">
        <button className={`pj-dot${aberto === p.id ? " on" : ""}`} style={{ background: p.color }} onClick={() => setAberto(aberto === p.id ? null : p.id)} aria-label="Mudar a cor" title="Mudar a cor" />
        <input className="pj-name" defaultValue={p.name} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && updateProject(p.id, { name: e.target.value.trim() })} aria-label="Nome do projeto" />
        {permitidas.length > 1 && <Select className="sm" value={p.area} options={opcoes} onChange={(v) => void updateProject(p.id, { area: v as Area })} align="right" />}
        <button className="tool" title={p.archived ? "Reativar" : "Arquivar"} onClick={() => updateProject(p.id, { archived: !p.archived })}>
          {p.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
        </button>
        {isGestor(me) && <button className="tool danger" title="Excluir" onClick={() => setExcluindo(excluindo === p.id ? null : p.id)}><Trash2 size={15} /></button>}
      </div>
      {aberto === p.id && <ColorPicker value={p.color} onChange={(c) => void updateProject(p.id, { color: c })} />}
      {excluindo === p.id && (
        <div className="pj-del">
          <span>Excluir <b>{p.name}</b>? As atividades ficam sem projeto e o orçamento e os lançamentos dele são apagados. Não dá para desfazer.</span>
          <button className="tool" onClick={() => setExcluindo(null)}>Cancelar</button>
          <button className="btn-danger" onClick={() => { setExcluindo(null); void deleteProject(p.id); }}>Excluir projeto</button>
        </div>
      )}
    </div>
  );

  const arquivados = allProjects.filter((p) => p.archived);
  return (
    <div className="pnl">
      <div className="prj-add">
        <input placeholder="Nome do novo projeto…" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void add()} />
        {permitidas.length > 1 && <Select value={gerencia} options={opcoes} onChange={(v) => setGerencia(v as Area)} align="right" />}
        <button className="btn-new" onClick={() => void add()}><Plus size={14} /> Adicionar</button>
      </div>

      {permitidas.map((a) => {
        const lista = allProjects.filter((p) => p.area === a && !p.archived);
        return (
          <section key={a} className="pnl-group">
            <h4>{AREAS.find((x) => x.key === a)!.label}</h4>
            {lista.length === 0
              ? <div className="pnl-vazio"><FolderKanban size={20} /><span>Nenhum projeto nesta gerência.</span></div>
              : lista.map(linha)}
          </section>
        );
      })}

      {arquivados.length > 0 && (
        <section className="pnl-group">
          <h4>Arquivados <span className="muted">somem das opções; as atividades antigas continuam ligadas a eles</span></h4>
          {arquivados.map(linha)}
        </section>
      )}
    </div>
  );
}
