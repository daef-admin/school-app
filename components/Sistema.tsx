"use client";

import { useCallback, useEffect, useState } from "react";
import Admisiones from "@/components/Admisiones";
import Asistencia from "@/components/Asistencia";
import Calendario from "@/components/Calendario";
import Clases from "@/components/Clases";
import Cobros from "@/components/Cobros";
import Empleados from "@/components/Empleados";
import Entrevistas from "@/components/Entrevistas";
import Expedientes from "@/components/Expedientes";
import Foto from "@/components/Foto";
import MisEstudiantes from "@/components/MisEstudiantes";
import Progreso from "@/components/Progreso";
import { AvisoDorado } from "@/components/Piezas";
import Reportes, { type Inicio } from "@/components/Reportes";
import Solicitudes from "@/components/Solicitudes";
import { explicar, misClases, type MisClases } from "@/lib/asistencia";
import { olvidarFotos } from "@/lib/fotos";
import { verAvisos, type Avisos } from "@/lib/personal";
import { supabase } from "@/lib/supabase";

// Las pantallas que ya existen tienen título; las demás salen en gris hasta que las construyamos.
const PANTALLAS: Record<string, { titulo: string; texto: string }> = {
  Asistencia: { titulo: "Toma de Asistencia", texto: "Registra quién asistió hoy a tu clase" },
  Reportes: { titulo: "Reportes", texto: "Consulta, imprime o guarda la asistencia" },
  Empleados: { titulo: "Gestión de Personal", texto: "Maestros y equipo administrativo" },
  Solicitudes: { titulo: "Solicitudes", texto: "Empleo: revisa, entrevista y decide" },
  Admisiones: { titulo: "Admisiones", texto: "Estudiantes: revisa, recibe e inscribe" },
  Expedientes: { titulo: "Expedientes", texto: "Todo sobre un estudiante, en un solo lugar" },
  "Mis estudiantes": { titulo: "Mis Estudiantes", texto: "Cómo va cada uno en tu clase" },
  Cobros: { titulo: "Cobros", texto: "Pagos, recibos y cuadre de caja" },
  "Progreso curricular": { titulo: "Progreso Curricular", texto: "Por dónde va cada clase en su nivel" },
  Clases: { titulo: "Clases", texto: "Salones, maestros y estudiantes" },
  Entrevistas: { titulo: "Entrevistas", texto: "Las personas que te refirieron" },
  Calendario: { titulo: "Calendario Escolar", texto: "Vacaciones y días feriados" },
};
const MENU_MAESTRO = ["Inicio", "Mis clases", "Asistencia", "Mis estudiantes", "Progreso curricular", "Reportes", "Calendario"];
const MENU_ADMIN = ["Inicio", "Empleados", "Solicitudes", "Admisiones", "Expedientes", "Cobros", "Clases", "Asistencia", "Progreso curricular", "Reportes", "Calendario"];

export default function Sistema() {
  const [datos, setDatos] = useState<MisClases | null>(null);
  const [avisos, setAvisos] = useState<Avisos | null>(null);
  const [entrevistador, setEntrevistador] = useState("");
  const [error, setError] = useState("");
  const [pantalla, setPantalla] = useState("Asistencia");
  const [inicio, setInicio] = useState<Inicio | null>(null);
  const [aCobrar, setACobrar] = useState<string | null>(null);
  const [sinGuardar, setSinGuardar] = useState(false);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const [d, a] = await Promise.all([misClases(), verAvisos()]);
      if (d.admin_schools.length) setPantalla("Empleados");
      else if (a.is_reviewer && !d.staff) setPantalla("Entrevistas");
      if (a.is_reviewer && !d.staff && supabase) {
        const { data } = await supabase.auth.getUser();
        const yo = await supabase.from("reviewers").select("name").eq("profile_id", data.user?.id ?? "").maybeSingle();
        setEntrevistador((yo.data as { name: string } | null)?.name ?? "");
      }
      setAvisos(a);
      setDatos(d);
    } catch (e) {
      setError(explicar(e));
    }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  // Al salir de la cuenta no queda ninguna foto en la memoria del navegador.
  useEffect(() => olvidarFotos, []);
  useEffect(() => {
    if (!sinGuardar) return;
    const frenar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", frenar);
    return () => window.removeEventListener("beforeunload", frenar);
  }, [sinGuardar]);

  const puedeSalir = () => !sinGuardar || window.confirm("Tienes cambios sin guardar. ¿Quieres salir y perderlos?");
  // Los avisos no detienen la pantalla: si fallan, se quedan los de antes.
  const refrescarAvisos = useCallback(() => { verAvisos().then(setAvisos).catch(() => undefined); }, []);
  // Al cambiar una clase, Asistencia y Reportes reciben la lista nueva; al cambiar una foto, el encabezado.
  const refrescarClases = useCallback(() => { misClases().then(setDatos).catch(() => undefined); }, []);
  const ir = (p: string) => { setSinGuardar(false); setInicio(null); setACobrar(null); setPantalla(p); };
  const persona = datos?.staff ?? (entrevistador ? { name: entrevistador, code: "DAEF" } : null);
  const esAdmin = !!datos?.admin_schools.length;
  const menu = [...(esAdmin ? MENU_ADMIN : datos?.staff || !avisos?.is_reviewer ? MENU_MAESTRO : []), ...(avisos?.is_reviewer ? ["Entrevistas"] : [])];
  const admisiones = avisos?.admissions_new ?? 0;
  const pendientes = avisos?.reviews_pending ?? 0;

  return (
    <>
      <header className="head">
        <div className="bar">
          <img className="logo" src="/logo.png" alt="Liahona Academy" />
          <div className="head-texto">
            <h1 className="title">{PANTALLAS[pantalla].titulo}</h1>
            <p className="sub">{PANTALLAS[pantalla].texto}</p>
            {persona && <p className="subm">{persona.name}</p>}
          </div>
          {persona && (
            <div className="who">
              <Foto nombre={persona.name} foto={datos?.staff?.photo} clase="logo foto-maestro" />
              <div className="whotext"><div className="who-nombre">{persona.name}</div><div className="who-codigo">{persona.code}</div></div>
            </div>
          )}
        </div>
      </header>

      <nav className="menu" aria-label="Menú">
        {menu.map((m) => (
          <button key={m} className={`pill${m === pantalla ? " nav" : ""}`} aria-current={m === pantalla ? "page" : undefined}
            disabled={!PANTALLAS[m]} title={PANTALLAS[m] ? undefined : "Próximamente"}
            onClick={() => { if (m !== pantalla && puedeSalir()) ir(m); }}>{m}</button>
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
        {datos && pendientes > 0 && pantalla !== "Entrevistas" && (
          <AvisoDorado boton="Ver entrevistas" ir={() => { if (puedeSalir()) ir("Entrevistas"); }} largo={`Tienes ${pendientes} ${pendientes === 1 ? "entrevista pendiente" : "entrevistas pendientes"}`} corto={`Tienes ${pendientes} ${pendientes === 1 ? "entrevista" : "entrevistas"}`} />
        )}
        {datos && admisiones > 0 && ["Empleados", "Clases"].includes(pantalla) && (
          <AvisoDorado boton="Ver admisiones" ir={() => { if (puedeSalir()) ir("Admisiones"); }} largo={`Tienes ${admisiones} ${admisiones === 1 ? "solicitud de admisión nueva" : "solicitudes de admisión nuevas"}`} corto={`Tienes ${admisiones} ${admisiones === 1 ? "admisión nueva" : "admisiones nuevas"}`} />
        )}
        {datos && pantalla === "Admisiones" && <Admisiones cambio={refrescarAvisos} irClases={() => ir("Clases")} irCobros={(id) => { ir("Cobros"); setACobrar(id); }} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Empleados" && <Empleados datos={datos} avisos={avisos} cambio={refrescarClases} irSolicitudes={() => ir("Solicitudes")} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Solicitudes" && <Solicitudes datos={datos} cambio={refrescarAvisos} irEmpleados={() => ir("Empleados")} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Expedientes" && <Expedientes irCobros={(id) => { ir("Cobros"); setACobrar(id); }} irReportes={() => ir("Reportes")} cambio={refrescarClases} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Progreso curricular" && <Progreso esAdmin={esAdmin} clases={datos.classes} />}
        {datos && pantalla === "Mis estudiantes" && <MisEstudiantes setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Cobros" && <Cobros estudiante={aCobrar} />}
        {datos && pantalla === "Clases" && <Clases cambio={refrescarClases} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Entrevistas" && <Entrevistas cambio={refrescarAvisos} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Calendario" && <Calendario datos={datos} setSinGuardar={setSinGuardar} />}
      </main>
    </>
  );
}
