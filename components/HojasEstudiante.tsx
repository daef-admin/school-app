"use client";

import type { ReactNode } from "react";
import Foto from "@/components/Foto";
import { fechaLarga, horario } from "@/lib/asistencia";
import { cuandoEs } from "@/lib/clases";
import { nombreMes, pesos } from "@/lib/cobros";
import { materia, porciento, SE_IMPRIME, vino, type Expediente, type Salida } from "@/lib/expediente";
import { diaDe } from "@/lib/personal";

export function Papel({ titulo, debajo, archivo, volver, children }: { titulo: string; debajo: string; archivo: string; volver: () => void; children: ReactNode }) {
  function imprimir() {
    const antes = document.title;
    document.title = archivo;
    window.print();
    document.title = antes;
  }
  return (
    <>
      <div className="no-imprimir"><button className="pill" onClick={volver}>Volver</button><div className="botones izquierda"><button className="pill save" onClick={imprimir}>Imprimir o guardar PDF</button></div></div>
      <article className="hoja" aria-label={titulo}>
        <div className="hoja-banda"><img src="/logo.png" alt="Liahona Academy" /><div><h2>{titulo}</h2><p>{debajo}</p></div></div>
        <div className="hoja-cuerpo">{children}</div>
      </article>
    </>
  );
}
const unir = (xs: string[]) => xs.join("; ");

// Nunca dice montos, ni si se pueden perdonar. Una salida por disciplina lleva un texto neutral, sin contar la falta.
export function Constancia({ s, volver }: { s: Salida; volver: () => void }) {
  const nombre = s.student.split(" ")[0];
  const sinEmpezar = !!s.entered_on && s.entered_on > s.left_on;   // se inscribió, pero se fue antes de su primer día
  const firma = s.minor && s.guardian ? { nombre: s.guardian.name, que: [s.guardian.relationship, "responsable del estudiante"].filter(Boolean).join(", ") } : { nombre: s.student, que: "Estudiante" };
  return (
    <Papel titulo="Constancia de Retiro" debajo={`${s.school} · ${s.code}`} archivo={`Constancia ${s.code} ${s.student}`} volver={volver}>
      <dl className="ficha">
        <div><dt>Estudiante</dt><dd>{s.student}</dd></div><div><dt>Código</dt><dd>{s.student_code}</dd></div>
        {s.entered_on && !sinEmpezar && <div><dt>Entró</dt><dd>{fechaLarga(s.entered_on)}</dd></div>}<div><dt>Salió</dt><dd>{fechaLarga(s.left_on)}</dd></div>
      </dl>
      <p className="parrafo primero">Liahona Academy hace constar que {s.kind === "disciplina" && sinEmpezar ? `la inscripción de ${s.student} quedó sin efecto antes de comenzar las clases, con fecha del` : `${s.student} ${sinEmpezar ? "retiró su inscripción antes de comenzar las clases, con fecha del" : "deja de estudiar en la academia desde el"}`} {fechaLarga(s.left_on)}.</p>
      <table className="tabla-datos"><tbody>
        {s.classes.length > 0 && <tr><th scope="row">{sinEmpezar ? "Iba a tomar" : "Clases que tomaba"}</th><td>{unir(s.classes)}</td></tr>}
        {s.kind === "disciplina" ? <tr><th scope="row">Decisión</th><td>Tomada por la administración de la academia</td></tr> : (<>
          {SE_IMPRIME.includes(s.reason) && <tr><th scope="row">Motivo</th><td>{s.reason}</td></tr>}
          {s.told_by && s.told_by !== "Nadie avisó" && <tr><th scope="row">Avisó</th><td>{s.told_by}</td></tr>}</>)}
      </tbody></table>
      {s.kind === "disciplina" ? (<>
        <p className="parrafo primero">Conservamos su código, <b>{s.student_code}</b>, y su historial.{s.may_return !== "no" && " Cualquier solicitud futura de reingreso será evaluada por la administración de la academia."}</p>
        <p className="parrafo">Le deseamos lo mejor, y también a su familia.</p></>) : (<>
        <h3 className="despedida">Nos duele verte partir, {nombre}</h3>
        <p className="parrafo">{sinEmpezar ? "Gracias por confiar en nosotros y dar el primer paso. Nos habría encantado compartir las clases contigo." : "Gracias por el tiempo que compartiste con nosotros. Cada clase a la que viniste y cada cosa que aprendiste es tuya y te acompaña adonde vayas."}</p>
        <p className="parrafo">Si más adelante decides {sinEmpezar ? "volver a intentarlo" : "regresar"}, encontrarás las puertas abiertas. Conservamos tu código, <b>{s.student_code}</b>, y tu historial, para que puedas {sinEmpezar ? "comenzar" : "solicitar tu reingreso y continuar tu camino"}.</p>
        <p className="parrafo">Te deseamos lo mejor a ti y a tu familia.</p></>)}
      <div className="firmas"><div>{s.by}<span>Administración</span></div><div>{firma.nombre}<span>{firma.que}</span></div></div>
      <p className="hoja-pie">Registrado el {diaDe(s.at)} por {s.by}. Esta constancia confirma {s.kind === "disciplina" ? "la salida" : "el retiro"}; no es un recibo ni un estado de cuenta.</p>
    </Papel>
  );
}

// Para sentarse con la familia: lo que hace falta hablar, sin cédula, religión ni faltas.
export function HojaReunion({ x, volver }: { x: Expediente; volver: () => void }) {
  const suya = x.people[0];
  const debe = x.money.due + x.money.old;
  const notas = x.notes.filter((n) => n.teachers_see).slice(0, 3);
  const p = porciento(x.attendance);
  return (
    <Papel titulo="Hoja para Reunión" debajo={`${x.school} · ${fechaLarga(x.today)}`} archivo={`Reunión ${x.code} ${x.name}`} volver={volver}>
      <div className="quien-hoja"><Foto nombre={x.name} foto={x.photo} /><div><div className="nombre-hoja">{x.name}</div><div>{[x.code, x.age !== null && `${x.age} años`].filter(Boolean).join(", ")}{suya && `. Responsable: ${[suya.name, suya.relationship?.toLowerCase()].filter(Boolean).join(", ")}`}</div></div></div>
      <div className="dos-cifras">
        <div><b>Asistencia</b><div className="numero">{p === null ? "Sin datos" : `${p}%`}</div>{p !== null && <span>Vino a {vino(x.attendance)} de {x.attendance.total} {x.attendance.total === 1 ? "clase" : "clases"}.{x.attendance.unexcused > 0 && ` Faltó ${x.attendance.unexcused} ${x.attendance.unexcused === 1 ? "vez" : "veces"} sin excusa.`}</span>}</div>
        <div><b>Pagos</b><div className="numero">{debe > 0 ? pesos(debe) : "Al día"}</div><span>{debe > 0 ? (x.money.months_behind > 0 ? `Pendiente, con ${x.money.months_behind} ${x.money.months_behind === 1 ? "mes atrasado" : "meses atrasados"}.` : `Pendiente de ${nombreMes(`${x.today.slice(0, 7)}-01`)}.`) : "No tiene pagos pendientes."}</span></div>
      </div>
      {x.classes.length > 0 && <table><thead><tr><th scope="col">Clase</th><th scope="col">Maestro</th><th scope="col">Horario</th></tr></thead>
        <tbody>{x.classes.map((c) => <tr key={c.id}><td>{materia(c)}</td><td>{c.teacher}</td><td>{c.days && c.time && c.end_time ? cuandoEs({ days: c.days, time: c.time, end_time: c.end_time } as Parameters<typeof cuandoEs>[0]) : horario(c)}</td></tr>)}</tbody></table>}
      {notas.length > 0 && <><h3 className="titulo-hoja">Lo que dicen sus maestros</h3>{notas.map((n) => <p key={n.id} className="parrafo">{n.body} <span className="apunte">{n.by}, {diaDe(n.at)}</span></p>)}</>}
      <h3 className="titulo-hoja">Acuerdos de hoy</h3>
      <div className="renglones"><i /><i /><i /></div>
      <div className="firmas"><div>Administración<span>Liahona Academy</span></div><div>{suya?.name ?? x.name}<span>{suya ? suya.relationship ?? "Responsable" : "Estudiante"}</span></div></div>
    </Papel>
  );
}
