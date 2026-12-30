"use client";

import { useCallback, useEffect, useState } from "react";
import Asistencia from "@/components/Asistencia";
import Calendario from "@/components/Calendario";
import Reportes, { type Inicio } from "@/components/Reportes";
import { explicar, iniciales, misClases, type MisClases } from "@/lib/asistencia";
import { supabase } from "@/lib/supabase";

// Las pantallas que ya existen tienen título; las demás salen en gris hasta que las construyamos.
const PANTALLAS: Record<string, { titulo: string; texto: string }> = {
  Asistencia: { titulo: "Toma de Asistencia", texto: "Registra quién asistió hoy a tu clase" },
  Reportes: { titulo: "Reportes", texto: "Consulta, imprime o guarda la asistencia" },
  Calendario: { titulo: "Calendario Escolar", texto: "Vacaciones y días feriados" },
};
const MENU = ["Inicio", "Mis clases", "Asistencia", "Mis estudiantes", "Progreso curricular", "Reportes", "Calendario"];

export default function Sistema() {
  const [datos, setDatos] = useState<MisClases | null>(null);
  const [error, setError] = useState("");
  const [pantalla, setPantalla] = useState("Asistencia");
  const [inicio, setInicio] = useState<Inicio | null>(null);
  const [sinGuardar, setSinGuardar] = useState(false);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const d = await misClases();
      if (!d.classes.length && d.admin_schools.length) setPantalla("Calendario");
      setDatos(d);
    } catch (e) {
      setError(explicar(e));
    }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    if (!sinGuardar) return;
    const frenar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", frenar);
    return () => window.removeEventListener("beforeunload", frenar);
  }, [sinGuardar]);

  const puedeSalir = () => !sinGuardar || window.confirm("Tienes cambios sin guardar. ¿Quieres salir y perderlos?");
  const maestro = datos?.staff;

  return (
    <>
      <header className="head">
        <div className="bar">
          <img className="logo" src="/logo.png" alt="Liahona Academy" />
          <div className="head-texto">
            <h1 className="title">{PANTALLAS[pantalla].titulo}</h1>
            <p className="sub">{PANTALLAS[pantalla].texto}</p>
            {maestro && <p className="subm">{maestro.name}</p>}
          </div>
          {maestro && (
            <div className="who">
              <div className="logo foto-maestro" aria-hidden="true">{iniciales(maestro.name)}</div>
              <div className="whotext"><div className="who-nombre">{maestro.name}</div><div className="who-codigo">{maestro.code}</div></div>
            </div>
          )}
        </div>
      </header>

      <nav className="menu" aria-label="Menú">
        {MENU.map((m) => (
          <button key={m} className={`pill${m === pantalla ? " nav" : ""}`} aria-current={m === pantalla ? "page" : undefined}
            disabled={!PANTALLAS[m]} title={PANTALLAS[m] ? undefined : "Próximamente"}
            onClick={() => { if (m !== pantalla && puedeSalir()) { setSinGuardar(false); setInicio(null); setPantalla(m); } }}>{m}</button>
        ))}
        <button className="pill salir" onClick={() => { if (puedeSalir()) void supabase?.auth.signOut(); }}>Salir</button>
      </nav>

      <main className="wrap">
        {error && (
          <div role="alert" className="aviso">
            <div className="aviso-titulo">No se pudo cargar</div>
            <div>{error}</div>
            <button className="pill" onClick={() => void cargar()}>Intentar de nuevo</button>
          </div>
        )}
        {!datos && !error && <p role="status" className="cargando">Cargando…</p>}
        {datos && pantalla === "Asistencia" && <Asistencia datos={datos} sinGuardar={sinGuardar} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir}
          verReporte={(clase, fecha) => { setInicio({ clase, fecha }); setPantalla("Reportes"); }} />}
        {datos && pantalla === "Reportes" && <Reportes datos={datos} inicio={inicio} />}
        {datos && pantalla === "Calendario" && <Calendario datos={datos} setSinGuardar={setSinGuardar} />}
      </main>
    </>
  );
}
