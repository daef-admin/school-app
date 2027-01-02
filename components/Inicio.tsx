"use client";

import type { Avisos } from "@/lib/personal";

export type Grupo = { nombre: string; texto: string; foto: string; pantallas: string[] };

// Lo que dice cada pastilla, en pocas palabras para que quepa al lado de la foto.
const CORTO: Record<string, string> = {
  Expedientes: "Todo sobre cada estudiante", Admisiones: "Revisa, recibe e inscribe",
  Clases: "Salones y maestros", Asistencia: "Quién vino hoy", "Progreso curricular": "Lecciones y evaluaciones", Reportes: "Consulta e imprime", "Mis estudiantes": "Cómo va cada uno",
  Empleados: "Maestros y personal", Solicitudes: "Entrevista y decide", Entrevistas: "Las que te refirieron",
  Cobros: "Pagos, recibos y caja", Calendario: "Vacaciones y feriados",
};

// La entrada: los grupos del menú con todo lo que tienen adentro, y lo que está esperando.
export default function Inicio({ nombre, grupos, avisos, ir, atender }: { nombre: string; grupos: Grupo[]; avisos: Avisos | null; ir: (p: string) => void; atender: (p: string, que: string) => void }) {
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Santo_Domingo", hour: "numeric", hourCycle: "h23" }));
  const saludo = hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";
  const hay = new Set(grupos.flatMap((g) => g.pantallas));
  const espera = ([
    [avisos?.admissions_new ?? 0, "solicitud de admisión nueva", "solicitudes de admisión nuevas", "Admisiones", "new"],
    [avisos?.applications_new ?? 0, "solicitud de empleo nueva", "solicitudes de empleo nuevas", "Solicitudes", "new"],
    [avisos?.interviews_to_schedule ?? 0, "entrevista por coordinar", "entrevistas por coordinar", "Solicitudes", "interview"],
    [avisos?.opinions_ready ?? 0, "opinión lista: falta tu decisión", "opiniones listas: falta tu decisión", "Solicitudes", "decision"],
    [avisos?.reviews_pending ?? 0, "entrevista pendiente", "entrevistas pendientes", "Entrevistas", "todo"],
  ] as [number, string, string, string, string][]).filter(([n, , , p]) => n > 0 && hay.has(p));
  return (
    <>
      <h2 className="saludo">{saludo}{nombre ? `, ${nombre.split(" ")[0]}` : ""}</h2>
      {espera.length > 0 && <div className="esperan">{espera.map(([n, una, varias, p, que]) => <button key={una} type="button" className="espera" onClick={() => atender(p, que)}>{n} {n === 1 ? una : varias}</button>)}</div>}
      <div className="grupos">
        {grupos.map((g) => (
          <section key={g.nombre} className="tarjeta con-foto"><img className={`grupo-foto ${g.foto}`} src={`/inicio/${g.foto}.jpg`} alt="" /><div className="grupo-texto"><h3>{g.nombre}</h3><p className="detalle">{g.texto}</p>
            <div className="grupo-lista">{g.pantallas.map((p) => <button key={p} type="button" className="grupo-boton" onClick={() => ir(p)}><b>{p}</b><span>{CORTO[p]}</span></button>)}</div></div></section>
        ))}
      </div>
    </>
  );
}
