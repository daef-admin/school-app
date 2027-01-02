"use client";

import { useRef, useState } from "react";
import { explicar, fechaLarga } from "@/lib/asistencia";
import { abrirArchivo } from "@/lib/fotos";
import type { Documento, Persona, Referencia, Trabajo, Valores } from "@/lib/personal";

// Piezas que comparten Empleados, Solicitudes y Entrevistas.

export type Opcion = { valor: string; texto: string };
export type Campo = { clave: string; texto: string; tipo?: string; opciones?: Opcion[]; bloqueado?: boolean; largo?: number; id?: string };
export const opciones = (xs: string[]): Opcion[] => xs.map((x) => ({ valor: x, texto: x || "Sin registrar" }));

export const CONTRATOS = opciones(["Indefinido", "Temporal", "Por horas", "Voluntario"]);
export const SI_NO: Opcion[] = [{ valor: "si", texto: "Sí" }, { valor: "no", texto: "No" }];
export const ACCESOS: Opcion[] = [{ valor: "none", texto: "Sin cuenta" }, { valor: "teacher", texto: "Maestro" }, { valor: "school_admin", texto: "Administración" }];
export const PERSONALES: Campo[] = [
  { clave: "national_id", texto: "Cédula" },
  { clave: "birth_date", texto: "Fecha de nacimiento", tipo: "date" },
  { clave: "marital_status", texto: "Estado civil", opciones: opciones(["", "Soltero/a", "Casado/a", "Unión libre", "Divorciado/a", "Viudo/a"]) },
  { clave: "phone", texto: "Teléfono o WhatsApp", tipo: "tel" },
  { clave: "address", texto: "Dirección", largo: 300 },
  { clave: "emergency_contact", texto: "Contacto de emergencia" },
];
export const ESTUDIOS: Campo[] = [
  { clave: "degree", texto: "Título académico" },
  { clave: "institution", texto: "Institución" },
  { clave: "graduation_year", texto: "Año de graduación" },
  { clave: "languages", texto: "Idiomas" },
  { clave: "certifications", texto: "Certificaciones", largo: 500 },
];

export function Campos({ campos, valores, cambiar }: { campos: Campo[]; valores: Valores; cambiar: (clave: string, valor: string) => void }) {
  return (
    <div className="rejilla">
      {campos.map((c) => (
        <div key={c.clave} className="columna">
          <label htmlFor={`c-${c.id ?? c.clave}`}>{c.texto}</label>
          {c.opciones ? (
            <select id={`c-${c.id ?? c.clave}`} className="pill campo" disabled={c.bloqueado} value={valores[c.clave] ?? ""} onChange={(e) => cambiar(c.clave, e.target.value)}>
              {c.opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
            </select>
          ) : (
            <input id={`c-${c.id ?? c.clave}`} type={c.tipo ?? "text"} className="pill campo" maxLength={c.tipo === "date" ? undefined : c.largo ?? 200}
              value={valores[c.clave] ?? ""} onChange={(e) => cambiar(c.clave, e.target.value)} />
          )}
        </div>
      ))}
    </div>
  );
}

export function Texto({ id, titulo, valor, cambiar, ayuda }: { id: string; titulo: string; valor: string; cambiar: (v: string) => void; ayuda?: string }) {
  return (
    <div className="columna arriba">
      <label htmlFor={id}>{titulo}</label>
      <textarea id={id} className="texto" maxLength={2000} placeholder={ayuda} value={valor} onChange={(e) => cambiar(e.target.value)} />
    </div>
  );
}

export function Datos({ datos }: { datos: [string, string | null | undefined][] }) {
  return (
    <dl className="rejilla datos">
      {datos.map(([titulo, valor]) => <div key={titulo}><dt>{titulo}</dt><dd>{valor || "Sin registrar"}</dd></div>)}
    </dl>
  );
}

export const datosDe = (campos: Campo[], p: Partial<Persona>): [string, string | null][] =>
  campos.map((c) => {
    const v = (p as Record<string, unknown>)[c.clave];
    return [c.texto, typeof v === "string" ? (c.tipo === "date" ? fechaLarga(v) : v) : null];
  });

export function Lineas({ lineas, vacio }: { lineas: { a: string; b: string }[]; vacio: string }) {
  if (!lineas.length) return <p className="vacio">{vacio}</p>;
  return <div>{lineas.map((l, i) => <div key={i} className="row"><div className="linea-texto"><div className="nombre">{l.a}</div><div className="detalle">{l.b}</div></div></div>)}</div>;
}

export function Experiencia({ jobs, refs }: { jobs: Trabajo[]; refs: Referencia[] }) {
  const junta = (xs: (string | undefined)[]) => xs.filter(Boolean).join(", ");
  return (
    <div className="arriba">
      <h3>Trabajos anteriores</h3>
      <Lineas vacio="Sin registrar." lineas={jobs.map((j) => ({ a: j.company ?? "", b: [junta([j.role, j.period]), j.duties].filter(Boolean).join(". ") }))} />
      <h3 className="arriba">Referencias</h3>
      <Lineas vacio="Sin registrar." lineas={refs.map((r) => ({ a: r.name ?? "", b: junta([r.relation, r.phone]) }))} />
    </div>
  );
}

export const TIPOS: Record<string, string> = { cv: "Currículum", degree: "Título académico", work: "Evidencia de trabajo", training: "Actualización formativa", other: "Otro documento" };
export function Evidencias({ documentos, marcar }: { documentos: Documento[]; marcar?: (d: Documento) => void }) {
  const [error, setError] = useState("");
  if (!documentos.length) return <p className="vacio">Todavía no hay evidencias.</p>;
  return (
    <div>
      {documentos.map((d) => (
        <div key={d.id} className="row">
          <div className="periodo"><div className="nombre">{TIPOS[d.kind] ?? d.kind}</div><div className="detalle linea-texto">{d.name}</div></div>
          <button className="pill" aria-label={`Abrir ${d.name}`} onClick={() => { setError(""); abrirArchivo(d.path).catch(() => setError("No se pudo abrir ese archivo. Vuelve a intentarlo.")); }}>Abrir</button>
          {marcar && <button className={`pill${d.verified ? " nav" : ""}`} aria-pressed={d.verified} onClick={() => marcar(d)}>{d.verified ? "Verificado" : "Marcar verificado"}</button>}
        </div>
      ))}
      {error && <p role="alert" className="alerta">{error}</p>}
    </div>
  );
}

export function Pestanas({ lista, actual, elegir, nombre, avisa }: { lista: Opcion[]; actual: string; elegir: (v: string) => void; nombre: string; avisa?: string }) {
  return (
    <div className="fila-pills" role="group" aria-label={nombre}>
      {lista.map((p) => <button key={p.valor} type="button" className={`pill${p.valor === actual ? " nav" : ""}${p.valor === avisa ? " con-pendiente" : ""}`} aria-pressed={p.valor === actual} onClick={() => elegir(p.valor)}>{p.texto}</button>)}
    </div>
  );
}

// El aviso dorado: una sola línea y su botón, en una pastilla.
export function AvisoDorado({ corto, largo, boton, ir }: { corto: string; largo: string; boton: string; ir: () => void }) {
  return (
    <div className="dorado">
      <span className="solo-ancho">{largo}</span><span className="solo-celular">{corto}</span>
      <button className="pill" onClick={ir}><span className="solo-ancho">{boton}</span><span className="solo-celular" aria-label={boton}>Ver</span></button>
    </div>
  );
}

export function NoCargo({ error, repetir }: { error: string; repetir: () => void }) {
  return <div role="alert" className="aviso"><div className="aviso-titulo">No se pudo cargar</div><div>{error}</div><button className="pill" onClick={repetir}>Intentar de nuevo</button></div>;
}

// Guarda una cosa a la vez y explica lo que falló.
export function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const ocupado = useRef(false);
  async function enviar(accion: () => Promise<void>) {
    if (ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    setError("");
    try { await accion(); } catch (e) { setError(explicar(e)); }
    ocupado.current = false;
    setEnviando(false);
  }
  return { enviando, error, setError, enviar };
}
