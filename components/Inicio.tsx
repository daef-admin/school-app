"use client";

import type { Avisos } from "@/lib/personal";

export type Grupo = { nombre: string; texto: string; pantallas: string[] };

// La entrada: los grupos del menú con todo lo que tienen adentro, y lo que está esperando.
export default function Inicio({ nombre, grupos, pantallas, avisos, ir }: { nombre: string; grupos: Grupo[]; pantallas: Record<string, { texto: string }>; avisos: Avisos | null; ir: (p: string) => void }) {
  const hora = Number(new Date().toLocaleString("en-US", { timeZone: "America/Santo_Domingo", hour: "numeric", hourCycle: "h23" }));
  const saludo = hora < 12 ? "Buenos días" : hora < 19 ? "Buenas tardes" : "Buenas noches";
  const hay = new Set(grupos.flatMap((g) => g.pantallas));
  const espera = ([
    [avisos?.admissions_new ?? 0, "solicitud de admisión nueva", "solicitudes de admisión nuevas", "Admisiones"],
    [avisos?.applications_new ?? 0, "solicitud de empleo nueva", "solicitudes de empleo nuevas", "Solicitudes"],
    [avisos?.reviews_pending ?? 0, "entrevista pendiente", "entrevistas pendientes", "Entrevistas"],
  ] as [number, string, string, string][]).filter(([n, , , p]) => n > 0 && hay.has(p));
  return (
    <>
      <h2 className="saludo">{saludo}{nombre ? `, ${nombre.split(" ")[0]}` : ""}</h2>
      {espera.length > 0 && (
        <section className="tarjeta"><h3>Te están esperando</h3>
          {espera.map(([n, una, varias, p]) => <div key={p} className="row"><div className="crece nombre">{n} {n === 1 ? una : varias}</div><button className="pill nav" onClick={() => ir(p)}>Ver {p.toLowerCase()}</button></div>)}</section>
      )}
      <div className="grupos">
        {grupos.map((g) => (
          <section key={g.nombre} className="tarjeta"><h3>{g.nombre}</h3><p className="detalle">{g.texto}</p>
            <div className="grupo-lista">{g.pantallas.map((p) => <button key={p} type="button" className="grupo-boton" onClick={() => ir(p)}><b>{p}</b><span>{pantallas[p].texto}</span></button>)}</div></section>
        ))}
      </div>
    </>
  );
}
