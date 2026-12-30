"use client";

import { useState, type FormEvent } from "react";
import { supabase } from "@/lib/supabase";

export default function Ingreso() {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState("");
  const [entrando, setEntrando] = useState(false);

  async function entrar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!supabase || entrando) return;
    setEntrando(true);
    setError("");
    try {
      const { error: fallo } = await supabase.auth.signInWithPassword({ email: correo.trim(), password: clave });
      if (fallo) {
        setError(fallo.code === "invalid_credentials"
          ? "El correo o la contraseña no coinciden."
          : "No se pudo entrar. Revisa tu conexión y vuelve a intentarlo.");
      }
    } catch {
      setError("No se pudo entrar. Revisa tu conexión y vuelve a intentarlo.");
    }
    setEntrando(false);
  }

  return (
    <main className="ingreso">
      <form className="ingreso-caja" onSubmit={entrar}>
        <img src="/logo.png" alt="Liahona Academy" width={128} height={128} />
        <h1>Entra a tu cuenta</h1>
        <label htmlFor="correo">Correo</label>
        <input id="correo" className="pill campo" type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} />
        <label htmlFor="clave">Contraseña</label>
        <input id="clave" className="pill campo" type="password" autoComplete="current-password" required value={clave} onChange={(e) => setClave(e.target.value)} />
        {error && <p role="alert" className="alerta">{error}</p>}
        <button className="pill save" type="submit" disabled={entrando}>{entrando ? "Entrando…" : "Entrar"}</button>
      </form>
    </main>
  );
}
