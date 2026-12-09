export const DAY = 86_400_000;

/** 'YYYY-MM-DD' -> ms UTC (meia-noite) */
export const toT = (s: string | null | undefined): number | null =>
  s ? Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) : null;

export const toISO = (t: number) => new Date(t).toISOString().slice(0, 10);

export const todayT = () => {
  const n = new Date();
  return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
};

export const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** 12 dez */
export const fmtShort = (s: string | null | undefined) => {
  const t = toT(s);
  if (t == null) return "";
  const d = new Date(t);
  const sameYear = d.getUTCFullYear() === new Date().getFullYear();
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${sameYear ? "" : ` ${String(d.getUTCFullYear()).slice(2)}`}`;
};

export const fmtFull = (s: string | null | undefined) => {
  const t = toT(s);
  if (t == null) return "";
  return new Date(t).toLocaleDateString("pt-BR", { timeZone: "UTC" });
};

export const isWeekend = (t: number) => {
  const w = new Date(t).getUTCDay();
  return w === 0 || w === 6;
};

export const businessDays = (a: number, b: number) => {
  let n = 0;
  for (let t = a; t <= b; t += DAY) if (!isWeekend(t)) n++;
  return n;
};

export const isLate = (due: string | null, status: string) => {
  const t = toT(due);
  return t != null && t < todayT() && status !== "done";
};

export const fmtHours = (h: number) =>
  `${(Math.round(h * 10) / 10).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;
