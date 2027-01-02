"use client";

import { useState } from "react";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { Campos, opciones, Pestanas, Texto, useEnvio } from "@/components/Piezas";
import { fechaLarga } from "@/lib/asistencia";
import { nombreMes, pesos, sumarMeses } from "@/lib/cobros";
import { materia, NIVELES, RAZONES, REGRESOS, retirarDeLaAcademia, type Expediente, type Salida } from "@/lib/expediente";
import type { Valores } from "@/lib/personal";

const AVISO = ["El estudiante", "La madre", "El padre", "El tutor", "Nadie avisó"];

// La única forma de salir de la academia, desde el expediente o desde Cobros.
export default function Retiro({ x, falta, volver, listo, irCobros }: { x: Expediente; falta?: string; volver: () => void; listo: (s: Salida) => void; irCobros?: () => void }) {
  const este = `${x.today.slice(0, 7)}-01`;
  const base = x.since && x.since > este ? x.since : este;
  const faltas = x.conduct.filter((f) => !f.voided_at && f.level !== "leve");
  const [tipo, setTipo] = useState(falta ? "disciplina" : "familia");
  const [v, setV] = useState<Valores>({ left_on: x.today, last_month: base, told_by: "", reason: "", notes: "", conduct_id: falta ?? faltas[0]?.id ?? "", may_return: "autorizacion" });
  const { enviando, error, setError, enviar } = useEnvio();
  const poner = (k: string, y: string) => { setV((z) => ({ ...z, [k]: y })); setError(""); };
  const nombre = x.name.split(" ")[0];
  const debe = x.money.due + x.money.old;
  const disciplina = tipo === "disciplina";

  const meses: { valor: string; texto: string }[] = [];
  if (x.since) {
    for (let m = base; m >= x.since; m = sumarMeses(m, -1)) meses.push({ valor: m, texto: nombreMes(m) });
    meses.push({ valor: sumarMeses(x.since, -1), texto: "Nunca empezó: no debe nada" });
  }
  const registrar = () => {
    if (!disciplina && !v.reason) return setError("Escoge el motivo.");
    if (!v.told_by && !disciplina) return setError("Escoge quién avisó.");
    if (!window.confirm(`¿Registrar que ${x.name} deja la academia?`)) return;
    const { conduct_id, may_return, ...resto } = v;
    void enviar(async () => listo(await retirarDeLaAcademia(x.id, { ...resto, kind: tipo, ...(disciplina ? { conduct_id, may_return } : {}) })));
  };

  return (
    <>
      <button className="pill" onClick={volver}>Volver</button>
      <section className="tarjeta">
        <div className="cabeza">
          <Foto nombre={x.name} foto={x.photo} clase="foto grande" />
          <div className="cabeza-texto"><h2>{nombre} deja la academia</h2><p>{[x.name, x.classes.map(materia).join(" y ")].filter(Boolean).join(" · ")}</p><p className="codigo">{x.code} · {x.school}</p></div>
        </div>
        <div className="turno">
          <h3>La salida</h3>
          <div className="arriba"><Pestanas nombre="Quién lo decidió" actual={tipo} elegir={(t) => { setTipo(t); setError(""); }} lista={[{ valor: "familia", texto: "La familia o el estudiante lo decidió" }, { valor: "disciplina", texto: "Desvinculación por conducta" }]} /></div>
          {disciplina && !faltas.length ? <p className="recado">Para esto hace falta una falta grave o gravísima registrada, con la versión del estudiante. Regístrala primero en <b>Conducta</b>, en su expediente.</p> : (
            <>
              <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "left_on", texto: "Fecha de salida", tipo: "date" }, { clave: "last_month", texto: "Último mes que debe pagar", opciones: meses },
                disciplina ? { clave: "may_return", texto: "Si pide regresar", opciones: [...REGRESOS].reverse() } : { clave: "told_by", texto: "¿Quién avisó?", opciones: [{ valor: "", texto: "Escoge" }, ...opciones(AVISO)] }]} /></div>
              <div className="arriba"><Campos valores={v} cambiar={poner} campos={[disciplina
                ? { clave: "conduct_id", texto: "Falta que la causó", opciones: faltas.map((f) => ({ valor: f.id, texto: `${NIVELES[f.level].texto}: ${f.rule}, ${fechaLarga(f.happened_on)}` })) }
                : { clave: "reason", texto: "Motivo", opciones: [{ valor: "", texto: "Escoge" }, ...RAZONES.map((r) => ({ valor: r, texto: r === "Otros" ? "Otros (explica abajo)" : r }))] }]} /></div>
              <Texto id="obs-retiro" titulo="Observaciones, solo para la administración" valor={v.notes} cambiar={(y) => poner("notes", y)} />
            </>
          )}
        </div>
        {debe > 0 && (
          <div className="turno">
            <h3>Tiene pendiente {pesos(debe)}</h3>
            <p>Lo mejor es que salde antes de irse. Si no, queda guardado en su cuenta. Esto solo lo ve la administración y no sale en la constancia.</p>
            {irCobros && <div className="fila-pills arriba"><button className="pill" onClick={irCobros}>Cobrarle ahora</button></div>}
          </div>
        )}
        <div className="turno">
          <h3>Al registrar la salida</h3>
          <div className="tres-cosas">
            <div><b>Queda inactivo</b>Sale de sus clases y libera el cupo.</div>
            <div><b>No se le cobra más</b>Deja de sumar meses después del último que escogiste.</div>
            <div><b>Nada se borra</b>Conserva su código y su historial.</div>
          </div>
        </div>
        {error && <p role="alert" className="alerta">{error}</p>}
        <div className="botones derecha"><button className="pill alto" onClick={volver}>Cancelar</button><button className="pill alto baja" disabled={disciplina && !faltas.length} onClick={registrar}>Registrar salida y ver constancia</button></div>
      </section>
      {enviando && <Guardando />}
    </>
  );
}
