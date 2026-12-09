import { useMemo, useState } from "react";
import { ALLOWED_DOMAIN, supabase } from "../lib/supabase";
import "./login.css";

/** Traços e arcos arredondados do MIV, espalhados de forma determinística (sempre o mesmo desenho). */
function usePadrao() {
  return useMemo(() => {
    let s = 7;
    const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
    const cores = ["#3f6fbf", "#3f6fbf", "#eeaf19", "#eeaf19", "#eeaf19", "#1c8846", "#ffffff2e"];
    const out: { d: string; c: string; t: string }[] = [];
    const passo = 92;
    for (let y = 50; y < 800; y += passo) {
      for (let x = 40; x < 1200; x += passo) {
        if (rnd() < 0.18) continue;
        const px = x + (rnd() - 0.5) * 30;
        const py = y + (rnd() - 0.5) * 30;
        const forma = rnd();
        const c = cores[Math.floor(rnd() * cores.length)];
        const len = 14 + rnd() * 26;
        let d: string;
        let rot = 0;
        if (forma < 0.4) d = `M ${-len} 0 L ${len} 0`;
        else if (forma < 0.78) d = `M 0 ${-len} L 0 ${len}`;
        else {
          d = "M -14 -6 A 14 14 0 0 0 14 -6";
          rot = [0, 90, 180, 270][Math.floor(rnd() * 4)];
        }
        out.push({ d, c, t: `translate(${px.toFixed(1)} ${py.toFixed(1)}) rotate(${rot})` });
      }
    }
    return out;
  }, []);
}

export function Login({ error }: { error?: string | null }) {
  const [busy, setBusy] = useState(false);
  const padrao = usePadrao();
  const signIn = async () => {
    setBusy(true);
    await supabase!.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin, queryParams: { hd: ALLOWED_DOMAIN, prompt: "select_account" } },
    });
  };
  return (
    <main className="entrada">
      <svg className="entrada-padrao" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {padrao.map((p, i) => (
          <path key={i} d={p.d} stroke={p.c} transform={p.t} />
        ))}
      </svg>
      <section className="entrada-caixa">
        <img className="entrada-logo" alt="Frente Nacional de Prefeitas e Prefeitos" src="/marca/fnp-logo.svg" />
        <h1>Controle de atividades</h1>
        <p className="lede">
          Tabela, quadro e linha do tempo das atividades da Gerência de Mobilidade Urbana, com a dedicação da equipe por projeto.
        </p>
        <div className="entrada-acoes">
          {error && <div className="login-err">{error}</div>}
          <button className="botao-google" onClick={signIn} disabled={busy}>
            <svg viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            {busy ? "Redirecionando…" : "Entrar com Google"}
          </button>
          <p className="ajuda">Só contas @{ALLOWED_DOMAIN}.</p>
        </div>
      </section>
    </main>
  );
}
