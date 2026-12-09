import type { Status, Task } from "./types";

export const AUTO_KEY = "f.autostatus";
export const autoStatusOn = () => { try { return localStorage.getItem(AUTO_KEY) !== "0"; } catch { return true; } };

/** Mapa pai -> filhas (ordenadas por posição). */
export function childrenMap(tasks: Task[]) {
  const m = new Map<string, Task[]>();
  for (const t of tasks) if (t.parent_id) m.set(t.parent_id, [...(m.get(t.parent_id) ?? []), t]);
  for (const l of m.values()) l.sort((a, b) => a.position - b.position);
  return m;
}

/** Atividades que aparecem na raiz: sem pai, ou cujo pai não está na lista (filtros). */
export function rootsOf(tasks: Task[]) {
  const ids = new Set(tasks.map((t) => t.id));
  return tasks.filter((t) => !t.parent_id || !ids.has(t.parent_id));
}

export interface FlatRow { t: Task; depth: number; kids: number }

/** Árvore achatada em ordem de exibição; `collapsed` esconde os descendentes. */
export function flatten(roots: Task[], kids: Map<string, Task[]>, collapsed: Set<string>): FlatRow[] {
  const out: FlatRow[] = [];
  const walk = (t: Task, depth: number) => {
    const k = kids.get(t.id) ?? [];
    out.push({ t, depth, kids: k.length });
    if (!collapsed.has(t.id)) for (const c of k) walk(c, depth + 1);
  };
  for (const r of roots) walk(r, 0);
  return out;
}

/** Folhas descendentes (as atividades "de verdade" que carregam horas). */
export function leavesUnder(id: string, kids: Map<string, Task[]>): Task[] {
  const k = kids.get(id);
  if (!k?.length) return [];
  return k.flatMap((c) => (kids.get(c.id)?.length ? leavesUnder(c.id, kids) : [c]));
}

const r1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Recalcula, de baixo para cima, horas (soma das filhas) e status (automático) dos ancestrais.
 * Devolve os ajustes por id; `list` já deve conter a alteração que os motivou.
 */
export function rollup(list: Task[], parentId: string | null, auto: boolean, hoje: string): Map<string, Partial<Task>> {
  const out = new Map<string, Partial<Task>>();
  let cur = list;
  let pid = parentId;
  while (pid) {
    const parent = cur.find((x) => x.id === pid);
    if (!parent) break;
    const kids = cur.filter((x) => x.parent_id === pid);
    if (kids.length) {
      const patch: Partial<Task> = {};
      const hours = r1(kids.reduce((s, k) => s + (+k.hours_spent || 0), 0));
      if (hours !== parent.hours_spent) patch.hours_spent = hours;
      if (auto) {
        let s: Status = parent.status;
        if (kids.every((k) => k.status === "done")) s = "done";
        else if (kids.some((k) => k.status !== "todo") && (s === "todo" || s === "done")) s = "doing";
        if (s !== parent.status) {
          patch.status = s;
          if ((s === "doing" || s === "done") && !parent.start_date) patch.start_date = hoje;
          if (s === "done" && !parent.end_date) patch.end_date = hoje;
        }
      }
      if (Object.keys(patch).length) {
        out.set(pid, { ...(out.get(pid) ?? {}), ...patch });
        cur = cur.map((x) => (x.id === pid ? { ...x, ...patch } : x));
      }
    }
    pid = parent.parent_id;
  }
  return out;
}
