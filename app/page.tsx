"use client";

import { useEffect, useState } from "react";
import Ingreso from "@/components/Ingreso";
import Sistema from "@/components/Sistema";
import { supabase } from "@/lib/supabase";

export default function Pagina() {
  // null: todavía no sabemos si hay alguien identificado
  const [usuario, setUsuario] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_evento, sesion) => setUsuario(sesion?.user.id ?? ""));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabase) return <main className="aviso-centro">Falta conectar la base de datos. Revisa las variables en Vercel.</main>;
  if (usuario === null) return <main className="aviso-centro" role="status">Abriendo…</main>;
  return usuario ? <Sistema key={usuario} /> : <Ingreso />;
}
