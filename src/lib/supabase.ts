import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const ALLOWED_DOMAIN = ((import.meta.env.VITE_ALLOWED_DOMAIN as string | undefined) || "fnp.org.br").toLowerCase();

/** Sem variáveis de ambiente, o app roda em modo demonstração (dados locais, sem login). */
export const DEMO = !url || !key;

export const supabase: SupabaseClient | null = DEMO
  ? null
  : createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });

export const isAllowedEmail = (email?: string | null) =>
  !!email && email.toLowerCase().endsWith("@" + ALLOWED_DOMAIN);
