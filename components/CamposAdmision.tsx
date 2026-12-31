"use client";

import { Campos, opciones, Pestanas, type Opcion } from "@/components/Piezas";
import { edad, esMenor, MATERIAS, RELIGIONES, type FormaAdmision } from "@/lib/admision";
import { cuandoEs, type Tanda } from "@/lib/clases";
import type { Valores } from "@/lib/personal";

// Los mismos campos para la familia, en el formulario público, y para la administración, al corregir.
const VACIO: Opcion = { valor: "", texto: "Escoger" };
const lista = (xs: string[]): Opcion[] => [VACIO, ...opciones(xs)];
const ESCOLARIDAD = ["Primaria", "Secundaria o bachillerato", "Técnico o vocacional", "Universitario", "Profesional"];
const INTERNET = ["Sí, en la casa", "Solo datos móviles", "A veces", "No"];
const EQUIPOS = opciones(["Celular", "Tableta", "Laptop", "Computadora"]);
const PARENTESCO = ["Madre", "Padre", "Abuela", "Abuelo", "Tía", "Tío", "Hermana", "Hermano", "Tutor legal"];
const SINO = [{ valor: "si", texto: "Sí" }, { valor: "no", texto: "No" }];

function Varias({ titulo, lista: xs, marcadas, cambiar }: { titulo: string; lista: Opcion[]; marcadas: string[]; cambiar: (x: string[]) => void }) {
  return (
    <div className="grupo"><div className="etiqueta">{titulo}</div>
      <div className="fila-pills" role="group" aria-label={titulo}>
        {xs.map((o) => {
          const si = marcadas.includes(o.valor);
          return <button key={o.valor} type="button" className={`pill${si ? " nav" : ""}`} aria-pressed={si} onClick={() => cambiar(si ? marcadas.filter((m) => m !== o.valor) : [...marcadas, o.valor])}>{si ? "✓ " : ""}{o.texto}</button>;
        })}
      </div></div>
  );
}
function Una({ titulo, lista: xs, actual, elegir }: { titulo: string; lista: Opcion[]; actual: string; elegir: (x: string) => void }) {
  return <div className="grupo"><div className="etiqueta">{titulo}</div><Pestanas nombre={titulo} lista={xs} actual={actual} elegir={elegir} /></div>;
}

type Props = { parte: string; f: FormaAdmision; poner: (x: Partial<FormaAdmision>) => void; tandas: Tanda[]; congregaciones: string[]; publico?: boolean };
export default function CamposAdmision({ parte, f, poner, tandas, congregaciones, publico }: Props) {
  const anos = edad(f.birth_date), menor = esMenor(f.birth_date);
  const valores = f as unknown as Valores;
  const cambiar = (clave: string, valor: string) => poner({ [clave]: valor });

  if (parte === "estudiante") return (
    <>
      <Campos valores={valores} cambiar={cambiar} campos={[
        { clave: "name", texto: "Nombre completo *" }, { clave: "birth_date", texto: `Fecha de nacimiento *${anos === null ? "" : ` · ${anos} años`}`, tipo: "date" }, { clave: "gender", texto: "Sexo *", opciones: lista(["Femenino", "Masculino"]) },
        { clave: "phone", texto: menor ? "Teléfono, si tiene uno propio" : "Teléfono o WhatsApp *", tipo: "tel" }, { clave: "email", texto: "Correo", tipo: "email" }, { clave: "national_id", texto: "Cédula, si tiene" },
        { clave: "address", texto: "Dirección", largo: 300 }, { clave: "emergency_contact", texto: "Contacto de emergencia: nombre y teléfono" }]} />
      {publico && <Una titulo="¿Ya estudió antes en Liahona Academy?" lista={SINO} actual={f.returning_student ? "si" : "no"} elegir={(x) => poner({ returning_student: x === "si" })} />}
    </>
  );
  if (parte === "familia") return menor ? (
    <Campos valores={valores} cambiar={cambiar} campos={[{ clave: "guardian_name", texto: "Nombre completo *" }, { clave: "guardian_relation", texto: "Parentesco *", opciones: lista(PARENTESCO) },
      { clave: "guardian_phone", texto: "Teléfono o WhatsApp *", tipo: "tel" }, { clave: "guardian_id", texto: "Cédula *" }]} />
  ) : <p className="vacio">Es mayor de edad: no hace falta un tutor.</p>;
  if (parte === "estudios") return (
    <>
      <Varias titulo="¿Qué quiere estudiar? Puede escoger las dos *" lista={MATERIAS} marcadas={f.subjects} cambiar={(subjects) => poner({ subjects })} />
      <div className="grupo"><Campos valores={valores} cambiar={cambiar} campos={[
        ...(tandas.length ? [{ clave: "slot_id", texto: "Horario que prefiere", opciones: [{ valor: "", texto: "Cualquiera" }, ...tandas.map((t) => ({ valor: t.id, texto: cuandoEs(t) }))] }] : []),
        { clave: "schooling", texto: "Escolaridad", opciones: lista(ESCOLARIDAD) }, { clave: "internet", texto: "¿Tiene internet?", opciones: lista(INTERNET) }]} /></div>
      <Varias titulo="¿Qué equipos puede usar para estudiar?" lista={EQUIPOS} marcadas={f.devices} cambiar={(devices) => poner({ devices })} />
      <Una titulo="¿Tiene experiencia en lo que quiere estudiar?" lista={SINO} actual={f.experience ? "si" : "no"} elegir={(x) => poner({ experience: x === "si", wants_test: false })} />
      {f.experience && <Una titulo="¿Quiere un examen de nivel para no empezar desde el principio?" lista={SINO} actual={f.wants_test ? "si" : "no"} elegir={(x) => poner({ wants_test: x === "si" })} />}
    </>
  );
  return (
    <>
      <Campos valores={valores} cambiar={(k, x) => poner(k === "religion" ? { religion: x, congregation: "" } : { [k]: x })} campos={[{ clave: "religion", texto: "Religión del estudiante *", opciones: [VACIO, ...RELIGIONES] },
        ...(f.religion === "lds" && congregaciones.length ? [{ clave: "congregation", texto: "Congregación *", opciones: lista([...congregaciones, "Otra"]) }] : [])]} />
      {publico && <p className="arriba">Todas las personas son bienvenidas. Preguntamos esto solo para fines estadísticos. No influye en la admisión y solo lo ve la administración.</p>}
      <div className="turno">
        <h3>Fotos y videos en clase</h3>
        {publico && <p>A veces tomamos fotos y videos de las clases y actividades para ver cómo aprenden los estudiantes y mejorar. Son solo para uso educativo interno: no se publican en redes sociales ni fuera de la academia.</p>}
        <Una titulo={`¿${publico ? "Autorizas" : "Autoriza"} que el estudiante aparezca? *`} lista={SINO} actual={f.images_ok === null ? "" : f.images_ok ? "si" : "no"} elegir={(x) => poner({ images_ok: x === "si" })} />
        {f.images_ok === false && publico && <p className="recado">Respetamos su decisión, puede inscribirse igual. Sus maestros lo sabrán y avisaremos antes de tomar una foto o grabar, para que el estudiante pueda escoger quedar fuera de la cámara.</p>}
      </div>
    </>
  );
}
