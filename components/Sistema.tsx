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
import Inicio, { type Grupo } from "@/components/Inicio";
import MisEstudiantes from "@/components/MisEstudiantes";
import Progreso from "@/components/Progreso";
import { AvisoDorado } from "@/components/Piezas";
import Reportes, { type Inicio as Desde } from "@/components/Reportes";
import Solicitudes from "@/components/Solicitudes";
import { temaDe } from "@/lib/handbook";
import { explicar, misClases, type MisClases } from "@/lib/asistencia";
import { olvidarFotos } from "@/lib/fotos";
import { verAvisos, type Avisos } from "@/lib/personal";
import { supabase } from "@/lib/supabase";

// Cada pantalla, con su título y de qué trata.
const PANTALLAS: Record<string, { titulo: string; texto: string }> = {
  Inicio: { titulo: "Liahona Academy", texto: "Todo lo que necesitas, en su lugar" },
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
// El menú de la administración va por grupos: arriba los grupos y debajo lo que tiene cada uno.
// Una pantalla nueva solo se añade a su grupo.
const GRUPOS: Grupo[] = [
  { nombre: "Estudiantes", texto: "De la solicitud a la meta", foto: "estudiantes", pantallas: ["Expedientes", "Admisiones"] },
  { nombre: "Pedagogía", texto: "La vida en el aula", foto: "pedagogia", pantallas: ["Clases", "Asistencia", "Progreso curricular", "Reportes"] },
  { nombre: "Recursos Humanos", texto: "Nuestro equipo", foto: "recursos-humanos", pantallas: ["Empleados", "Solicitudes"] },
  { nombre: "Administración", texto: "Finanzas y calendario", foto: "administracion", pantallas: ["Cobros", "Calendario"] },
];
// Un maestro tiene pocas pantallas: las ve todas en una sola barra.
const DE_MAESTRO: Grupo = { nombre: "Mi trabajo", texto: "Lo que usas en tus clases", foto: "pedagogia", pantallas: ["Asistencia", "Progreso curricular", "Mis estudiantes", "Reportes", "Calendario"] };

export default function Sistema() {
  const [datos, setDatos] = useState<MisClases | null>(null);
  const [avisos, setAvisos] = useState<Avisos | null>(null);
  const [entrevistador, setEntrevistador] = useState("");
  const [error, setError] = useState("");
  const [pantalla, setPantalla] = useState("Asistencia");
  const [inicio, setInicio] = useState<Desde | null>(null);
  const [aCobrar, setACobrar] = useState<string | null>(null);
  const [aviso, setAviso] = useState({ que: "", vez: 0 });   // por cuál aviso llegó; "vez" vuelve a abrir la pantalla aunque ya esté en ella
  const [sinGuardar, setSinGuardar] = useState(false);

  const cargar = useCallback(async () => {
    setError("");
    try {
      const [d, a] = await Promise.all([misClases(), verAvisos()]);
      if (d.admin_schools.length) setPantalla("Inicio");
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
  const ir = (p: string) => { setSinGuardar(false); setInicio(null); setACobrar(null); setAviso((x) => ({ ...x, que: "" })); setPantalla(p); };
  const persona = datos?.staff ?? (entrevistador ? { name: entrevistador, code: "DAEF" } : null);
  const esAdmin = !!datos?.admin_schools.length;
  const entrevistas = avisos?.is_reviewer ? ["Entrevistas"] : [];
  const grupos: Grupo[] = esAdmin ? GRUPOS.map((g) => (g.nombre === "Recursos Humanos" ? { ...g, pantallas: [...g.pantallas, ...entrevistas] } : g))
    : datos?.staff || !avisos?.is_reviewer ? [{ ...DE_MAESTRO, pantallas: [...DE_MAESTRO.pantallas, ...entrevistas] }] : [];
  const grupo = grupos.find((g) => g.pantallas.includes(pantalla));
  const cuantos: Record<string, number> = { Admisiones: avisos?.admissions_new ?? 0, Solicitudes: (avisos?.applications_new ?? 0) + (avisos?.interviews_to_schedule ?? 0) + (avisos?.opinions_ready ?? 0), Entrevistas: avisos?.reviews_pending ?? 0 };
  const pasar = (p: string) => { if (p !== pantalla && puedeSalir()) { ir(p); window.scrollTo(0, 0); } };
  // Un aviso amarillo lleva a lo que está pendiente, no solo a la pantalla.
  const atender = (p: string, que = "todo") => { if (puedeSalir()) { ir(p); setAviso((x) => ({ que, vez: x.vez + 1 })); window.scrollTo(0, 0); } };
  const tocar = (p: string) => (cuantos[p] ? atender(p) : pasar(p));
  const pastilla = (texto: string, activa: boolean, n: number, alTocar: () => void) => (
    <button key={texto} className={`pill${activa ? " nav" : ""}${n > 0 ? " con-pendiente" : ""}`} aria-current={activa ? "page" : undefined} onClick={alTocar}>{texto}{n > 0 && <span className="cuantos"><span className="solo-lector">, </span>{n}<span className="solo-lector"> por atender</span></span>}</button>
  );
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
        {grupos.length > 0 && pastilla("Inicio", pantalla === "Inicio", 0, () => pasar("Inicio"))}
        {esAdmin ? grupos.map((g) => pastilla(g.nombre, g === grupo, g.pantallas.reduce((s, p) => s + (cuantos[p] ?? 0), 0), () => { const con = g.pantallas.find((p) => cuantos[p]); if (con) atender(con); else if (g !== grupo) pasar(g.pantallas[0]); }))
          : (grupos[0]?.pantallas ?? entrevistas).map((p) => pastilla(p, p === pantalla, cuantos[p] ?? 0, () => tocar(p)))}
        <a className="pill ayuda" href={`/handbook#${temaDe(pantalla)}`} target="handbook">Handbook</a>
        <button className="pill salir" onClick={() => { if (puedeSalir()) void supabase?.auth.signOut(); }}>Salir</button>
      </nav>
      {esAdmin && grupo && <nav className="menu submenu" aria-label={grupo.nombre}>{grupo.pantallas.map((p) => pastilla(p, p === pantalla, cuantos[p] ?? 0, () => tocar(p)))}</nav>}

      <main className="wrap">
        {error && (
          <div role="alert" className="aviso">
            <div className="aviso-titulo">No se pudo cargar</div>
            <div>{error}</div>
            <button className="pill" onClick={() => void cargar()}>Intentar de nuevo</button>
          </div>
        )}
        {!datos && !error && <p role="status" className="cargando">Cargando…</p>}
        {datos && pantalla === "Inicio" && <Inicio nombre={persona?.name ?? ""} grupos={grupos} avisos={avisos} ir={pasar} atender={atender} />}
        {datos && pantalla === "Asistencia" && <Asistencia datos={datos} sinGuardar={sinGuardar} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir}
          verReporte={(clase, fecha) => { setInicio({ clase, fecha }); setPantalla("Reportes"); }} />}
        {datos && pantalla === "Reportes" && <Reportes datos={datos} inicio={inicio} />}
        {datos && pendientes > 0 && !["Entrevistas", "Inicio"].includes(pantalla) && (
          <AvisoDorado boton="Ver entrevistas" ir={() => atender("Entrevistas")} largo={`Tienes ${pendientes} ${pendientes === 1 ? "entrevista pendiente" : "entrevistas pendientes"}`} corto={`Tienes ${pendientes} ${pendientes === 1 ? "entrevista" : "entrevistas"}`} />
        )}
        {datos && admisiones > 0 && ["Empleados", "Clases"].includes(pantalla) && (
          <AvisoDorado boton="Ver admisiones" ir={() => atender("Admisiones")} largo={`Tienes ${admisiones} ${admisiones === 1 ? "solicitud de admisión nueva" : "solicitudes de admisión nuevas"}`} corto={`Tienes ${admisiones} ${admisiones === 1 ? "admisión nueva" : "admisiones nuevas"}`} />
        )}
        {datos && pantalla === "Admisiones" && <Admisiones key={aviso.vez} atender={aviso.que} cambio={refrescarAvisos} irClases={() => ir("Clases")} irCobros={(id) => { ir("Cobros"); setACobrar(id); }} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Empleados" && <Empleados datos={datos} avisos={avisos} cambio={refrescarClases} irSolicitudes={() => atender("Solicitudes", "new")} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Solicitudes" && <Solicitudes key={aviso.vez} atender={aviso.que} datos={datos} cambio={refrescarAvisos} irEmpleados={() => ir("Empleados")} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Expedientes" && <Expedientes irCobros={(id) => { ir("Cobros"); setACobrar(id); }} irReportes={() => ir("Reportes")} cambio={refrescarClases} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Progreso curricular" && <Progreso esAdmin={esAdmin} clases={datos.classes} />}
        {datos && pantalla === "Mis estudiantes" && <MisEstudiantes setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Cobros" && <Cobros estudiante={aCobrar} />}
        {datos && pantalla === "Clases" && <Clases cambio={refrescarClases} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Entrevistas" && <Entrevistas key={aviso.vez} atender={aviso.que} cambio={refrescarAvisos} setSinGuardar={setSinGuardar} puedeSalir={puedeSalir} />}
        {datos && pantalla === "Calendario" && <Calendario datos={datos} setSinGuardar={setSinGuardar} />}
      </main>
    </>
  );
}
