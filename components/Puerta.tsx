"use client";

import { useEffect, useState, type ReactNode } from "react";
import Ingreso from "@/components/Ingreso";
import { supabase } from "@/lib/supabase";

// Nadie pasa sin su cuenta. Lo de adentro empieza de nuevo cuando entra otra persona.
export default function Puerta({ adentro }: { adentro: (usuario: string) => ReactNode }) {
  // null: todavía no sabemos si hay alguien identificado
  const [usuario, setUsuario] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => setUsuario(sesion?.user.id ?? ""));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return <main className="aviso-centro">Falta conectar la base de datos. Revisa las variables en Vercel.</main>;
  if (usuario === null) return <main className="aviso-centro" role="status">Abriendo…</main>;
  return usuario ? adentro(usuario) : <Ingreso />;
}
