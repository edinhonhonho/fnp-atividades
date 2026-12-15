import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { DAY, fmtShort, toISO, toT, todayT } from "../lib/dates";
import { useWorkspace } from "../lib/store";
import { PROJECT_COLORS, STATUSES, type Profile, type Status } from "../lib/types";

// ---------------------------------------------------------------- Avatar
const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0]!.toUpperCase()).join("") || "?";
const hue = (id: string) => {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};
export const displayName = (p?: Profile | null) => p?.full_name || p?.email?.split("@")[0] || "Sem responsável";
export const firstName = (p?: Profile | null) => displayName(p).split(" ")[0];

export function Avatar({ p, size = 22 }: { p?: Profile | null; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (!p) return <span className="av" style={{ width: size, height: size, background: "#e6e9ed", border: "1px dashed #c4cbd4" }} />;
  if (p.avatar_url && !broken)
    return <img className="av" src={p.avatar_url} alt="" width={size} height={size} referrerPolicy="no-referrer" onError={() => setBroken(true)} />;
  return (
    <span className="av" style={{ width: size, height: size, fontSize: size * 0.42, background: `hsl(${hue(p.id)} 38% 46%)` }}>
      {initials(displayName(p))}
    </span>
  );
}

export function PersonLabel({ id, size = 22, short }: { id: string | null; size?: number; short?: boolean }) {
  const { profileById } = useWorkspace();
  const p = id ? profileById.get(id) : null;
  return (
    <span className="person">
      <Avatar p={p} size={size} />
      <span className={p ? "" : "muted"}>{short ? firstName(p) : displayName(p)}</span>
    </span>
  );
}

/** Largura da coluna Responsável para o maior número de pessoas (fotos sobrepostas, até 4 + "+n"). */
export const whoColWidth = (maxPessoas: number) => {
  const n = Math.min(Math.max(maxPessoas, 1), 5);
  return 12 + 28 + (n - 1) * 21; // padding do botão (6+6) + fotos sobrepostas
};

/** Fotos dos responsáveis, sobrepostas (sem nomes). */
export function PeopleStack({ ids, size = 24, max = 4 }: { ids: string[]; size?: number; max?: number }) {
  const { profileById } = useWorkspace();
  const nomes = ids.map((id) => displayName(profileById.get(id))).join(", ");
  if (!ids.length) return <span className="muted ph">Vazio</span>;
  return (
    <span className="pstack" title={nomes}>
      {ids.slice(0, max).map((id) => <Avatar key={id} p={profileById.get(id)} size={size} />)}
      {ids.length > max && <span className="av more-n" style={{ width: size, height: size }}>+{ids.length - max}</span>}
    </span>
  );
}

/** Seleção de vários responsáveis (o popover continua aberto). */
export function PeopleMenu({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const { profiles, me } = useWorkspace();
  const [q, setQ] = useState("");
  const list = profiles
    .filter((p) => p.active && (displayName(p) + " " + p.email).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.id === me?.id ? -1 : b.id === me?.id ? 1 : displayName(a).localeCompare(displayName(b), "pt-BR")));
  const alterna = (id: string) => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  return (
    <>
      <input className="q" autoFocus placeholder="Buscar pessoa…" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.map((p) => (
        <button key={p.id} className="opt" onClick={() => alterna(p.id)}>
          <Avatar p={p} />
          <span>{displayName(p)}{p.id === me?.id && <span className="muted"> (você)</span>}</span>
          {ids.includes(p.id) && <Check className="ck" />}
        </button>
      ))}
      {!list.length && <div className="pop-label">Ninguém encontrado. A pessoa precisa entrar uma vez com a conta da FNP.</div>}
      {ids.length > 0 && (<><hr /><button className="opt muted" onClick={() => onChange([])}><X size={15} /> Sem responsável</button></>)}
    </>
  );
}

// ---------------------------------------------------------------- Tags
const soft = (hex: string, a = 0.14) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
export function ProjectTag({ id }: { id: string | null }) {
  const { projectById } = useWorkspace();
  const p = id ? projectById.get(id) : null;
  if (!p) return <span className="muted" style={{ fontSize: 13 }}>Sem projeto</span>;
  return (
    <span className="tag" style={{ background: soft(p.color), color: "#1f2933" }}>
      <span className="dot" style={{ background: p.color }} />
      {p.name}
    </span>
  );
}
export function StatusPill({ s }: { s: Status }) {
  const st = STATUSES.find((x) => x.key === s) ?? STATUSES[0];
  return (
    <span className="pill" style={{ background: st.bg, color: st.fg }}>
      <i style={{ background: st.color }} />
      {st.label}
    </span>
  );
}

// ---------------------------------------------------------------- Popover
export function Popover({ anchor, onClose, children, width }: { anchor: HTMLElement | null; onClose: () => void; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!anchor || !ref.current) return;
    const r = anchor.getBoundingClientRect();
    const h = ref.current.offsetHeight, w = ref.current.offsetWidth;
    let top = r.bottom + 4;
    if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 4);
    const left = Math.min(r.left, innerWidth - w - 8);
    setPos({ left, top });
  }, [anchor]);
  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", down);
      document.removeEventListener("keydown", key);
    };
  }, [anchor, onClose]);
  return createPortal(
    <div ref={ref} className="pop" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, width }} onClick={(e) => e.stopPropagation()}>
      {children}
    </div>,
    document.body,
  );
}

/** Abre um popover ancorado no próprio botão. */
export function usePop() {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return { anchor, open: (e: { currentTarget: HTMLElement }) => setAnchor(e.currentTarget), close: () => setAnchor(null) };
}

// ---------------------------------------------------------------- Pickers
export function StatusMenu({ value, onPick }: { value: Status; onPick: (s: Status) => void }) {
  return (
    <>
      {STATUSES.map((s) => (
        <button key={s.key} className="opt" onClick={() => onPick(s.key)}>
          <StatusPill s={s.key} />
          {value === s.key && <Check className="ck" />}
        </button>
      ))}
    </>
  );
}

export function ProjectMenu({ value, onPick }: { value: string | null; onPick: (id: string | null) => void }) {
  const { projects, createProject } = useWorkspace();
  const [q, setQ] = useState("");
  const list = projects.filter((p) => !p.archived && p.name.toLowerCase().includes(q.toLowerCase()));
  const exact = projects.some((p) => p.name.toLowerCase() === q.trim().toLowerCase());
  return (
    <>
      <input className="q" autoFocus placeholder="Buscar ou criar projeto…" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.map((p) => (
        <button key={p.id} className="opt" onClick={() => onPick(p.id)}>
          <ProjectTag id={p.id} />
          {value === p.id && <Check className="ck" />}
        </button>
      ))}
      {q.trim() && !exact && (
        <button
          className="opt"
          onClick={async () => {
            const used = projects.map((p) => p.color);
            const color = PROJECT_COLORS.find((c) => !used.includes(c)) ?? PROJECT_COLORS[projects.length % PROJECT_COLORS.length];
            await createProject(q.trim(), color);
            setQ("");
          }}
        >
          <Plus size={15} /> Criar “{q.trim()}”
        </button>
      )}
      <hr />
      <button className="opt muted" onClick={() => onPick(null)}>
        <X size={15} /> Sem projeto
      </button>
    </>
  );
}

export function PersonMenu({ value, onPick }: { value: string | null; onPick: (id: string | null) => void }) {
  const { profiles, me } = useWorkspace();
  const [q, setQ] = useState("");
  const list = profiles
    .filter((p) => (displayName(p) + " " + p.email).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => (a.id === me?.id ? -1 : b.id === me?.id ? 1 : displayName(a).localeCompare(displayName(b))));
  return (
    <>
      <input className="q" autoFocus placeholder="Buscar pessoa…" value={q} onChange={(e) => setQ(e.target.value)} />
      {list.map((p) => (
        <button key={p.id} className="opt" onClick={() => onPick(p.id)}>
          <Avatar p={p} />
          <span>{displayName(p)}{p.id === me?.id && <span className="muted"> (você)</span>}</span>
          {value === p.id && <Check className="ck" />}
        </button>
      ))}
      {!list.length && <div className="pop-label">Ninguém encontrado. A pessoa precisa entrar uma vez com a conta da FNP.</div>}
      <hr />
      <button className="opt muted" onClick={() => onPick(null)}>
        <X size={15} /> Sem responsável
      </button>
    </>
  );
}

const fmtBR = (iso: string | null) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
/** Aceita 5/12, 05/12/26, 05/12/2026, 5-12-2026 ... e devolve 'YYYY-MM-DD' (ou null se inválida). */
function parseBR(txt: string): string | null {
  const m = txt.trim().match(/^(\d{1,2})[/.\-](\d{1,2})(?:[/.\-](\d{2}|\d{4}))?$/);
  if (!m) return null;
  const d = +m[1]!, mo = +m[2]!;
  let y = m[3] ? +m[3] : new Date().getFullYear();
  if (m[3] && m[3].length === 2) y += 2000;
  const t = Date.UTC(y, mo - 1, d);
  const c = new Date(t);
  return c.getUTCFullYear() === y && c.getUTCMonth() === mo - 1 && c.getUTCDate() === d ? toISO(t) : null;
}

export function DateMenu({ value, onPick }: { value: string | null; onPick: (d: string | null) => void }) {
  const hoje = toISO(todayT());
  const ini = new Date(toT(value) ?? todayT());
  const [view, setView] = useState({ y: ini.getUTCFullYear(), m: ini.getUTCMonth() });
  const [text, setText] = useState(fmtBR(value));
  const [bad, setBad] = useState(false);
  const go = (delta: number) => setView((v) => { const d = new Date(Date.UTC(v.y, v.m + delta, 1)); return { y: d.getUTCFullYear(), m: d.getUTCMonth() }; });
  const first = Date.UTC(view.y, view.m, 1);
  const start = first - new Date(first).getUTCDay() * DAY;
  const cells = Array.from({ length: 42 }, (_, i) => start + i * DAY);
  const mes = new Date(first).toLocaleDateString("pt-BR", { month: "long", timeZone: "UTC" });
  const title = `${mes[0]!.toUpperCase()}${mes.slice(1)} ${view.y}`;
  const typing = (v: string) => {
    setText(v);
    setBad(false);
    const iso = v.trim().length >= 8 ? parseBR(v) : null;
    if (iso) { const d = new Date(toT(iso)!); setView({ y: d.getUTCFullYear(), m: d.getUTCMonth() }); }
  };
  return (
    <div className="datepick">
      <input
        className={`q${bad ? " bad" : ""}`}
        autoFocus
        inputMode="numeric"
        placeholder="dd/mm/aaaa"
        value={text}
        onChange={(e) => typing(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          const iso = parseBR(text);
          if (iso) onPick(iso); else if (!text.trim()) onPick(null); else setBad(true);
        }}
      />
      <div className="dp-head">
        <button onClick={() => go(-1)} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
        <b>{title}</b>
        <button onClick={() => go(1)} aria-label="Próximo mês"><ChevronRight size={16} /></button>
      </div>
      <div className="dp-grid">
        {["D", "S", "T", "Q", "Q", "S", "S"].map((w, i) => <span key={i} className="dp-w">{w}</span>)}
        {cells.map((t) => {
          const iso = toISO(t);
          const out = new Date(t).getUTCMonth() !== view.m;
          return (
            <button key={t} className={`dp-d${out ? " out" : ""}${iso === hoje ? " today" : ""}${iso === value ? " sel" : ""}`} onClick={() => onPick(iso)}>
              {new Date(t).getUTCDate()}
            </button>
          );
        })}
      </div>
      <div className="dp-foot">
        <button className="opt" onClick={() => onPick(hoje)}>Hoje</button>
        <button className="opt muted" onClick={() => onPick(null)}><X size={15} /> Limpar</button>
      </div>
    </div>
  );
}

/** Mesmo seletor de data das células da tabela: abre o calendário ao clicar. */
export function FilterDay({ label, value, onPick }: { label: string; value: string | null; onPick: (d: string | null) => void }) {
  const pop = usePop();
  return (
    <>
      <button className={`fchip${value ? " on" : ""}`} onClick={pop.open}>
        <span className="fl">{label}</span> {value ? fmtShort(value) : <span className="muted">Vazio</span>}
      </button>
      {pop.anchor && (
        <Popover anchor={pop.anchor} onClose={pop.close} width={272}>
          <DateMenu value={value} onPick={(d) => { onPick(d); pop.close(); }} />
        </Popover>
      )}
    </>
  );
}
