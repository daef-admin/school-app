"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import {
  cancelarDia, explicar, fechaLarga, guardarAsistencia, horario, verLista,
  type Clase, type Estado, type Estudiante, type Marca, type MisClases, type Periodo,
} from "@/lib/asistencia";

const ESTADOS: { valor: Estado; texto: string }[] = [
  { valor: "present", texto: "Presente" },
  { valor: "late", texto: "Tardanza" },
  { valor: "absent_excused", texto: "Aus. Justificada" },
  { valor: "absent_unexcused", texto: "Aus. Injustificada" },
];
// Provisionales, hasta el consejo con los maestros.
const MOTIVOS = ["Lluvia o inundación", "Feriado", "Maestro ausente", "Problema en el local", "Otro"];

const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const nombreClase = (c: Clase) => [c.level + (c.cefr ? ` (${c.cefr})` : ""), c.code, horario(c)].filter(Boolean).join(" · ");

type Props = { datos: MisClases; sinGuardar: boolean; setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean; verReporte: (clase: string, fecha: string) => void };

export default function Asistencia({ datos, sinGuardar, setSinGuardar, puedeSalir, verReporte }: Props) {
  const [claseId, setClaseId] = useState(datos.classes[0]?.id ?? "");
  const [fecha, setFecha] = useState(datos.today);
  const [lista, setLista] = useState<Estudiante[] | null>(null);
  const [yaGuardada, setYaGuardada] = useState(false);
  const [periodo, setPeriodo] = useState<Periodo | null>(null);
  const [recuperacion, setRecuperacion] = useState(false);
  const [errorCarga, setErrorCarga] = useState("");
  const [avisar, setAvisar] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [detalle, setDetalle] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState("");
  const [hecho, setHecho] = useState<"clase" | "cancelada" | null>(null);
  const pedido = useRef(0);
  const ocupado = useRef(false);

  const cargarLista = useCallback(async () => {
    if (!claseId || !fecha) return;
    const numero = ++pedido.current; // si se cambia de clase rápido, solo vale la última respuesta
    setLista(null);
    setErrorCarga("");
    setErrorGuardar("");
    setAvisar(false);
    setSinGuardar(false);
    try {
      const l = await verLista(claseId, fecha);
      if (numero !== pedido.current) return;
      setLista(l.students);
      setPeriodo(l.break);
      setRecuperacion(l.status !== null);
      setYaGuardada(l.status === "held");
      setCancelando(l.status === "cancelled");
      setMotivo(l.cancel_reason ?? "");
      setDetalle(l.cancel_notes ?? "");
    } catch (e) {
      if (numero === pedido.current) setErrorCarga(explicar(e));
    }
  }, [claseId, fecha, setSinGuardar]);

  useEffect(() => { void cargarLista(); }, [cargarLista]);
  const estudiantes = lista ?? [];
  const faltan = estudiantes.filter((e) => !e.status);
  const cuantos = (...s: Estado[]) => estudiantes.filter((e) => e.status && s.includes(e.status)).length;
  const resumen = [
    contar(cuantos("present"), "presente", "presentes"),
    contar(cuantos("late"), "tardanza", "tardanzas"),
    contar(cuantos("absent_excused", "absent_unexcused"), "ausente", "ausentes"),
  ];
  const repetidos = (nombre: string) => estudiantes.filter((e) => e.name === nombre).length > 1;

  function cambiar(id: string, cambio: Partial<Estudiante>) {
    setLista((l) => l && l.map((e) => (e.id === id ? { ...e, ...cambio } : e)));
    setSinGuardar(true);
  }
  function marcarTodos() {
    setLista((l) => l && l.map((e) => (e.status ? e : { ...e, status: "present" as const })));
    setSinGuardar(true);
  }

  async function enviar(accion: () => Promise<void>, resultado: "clase" | "cancelada") {
    if (ocupado.current) return; // un doble clic no guarda dos veces
    ocupado.current = true;
    setEnviando(true);
    setAvisar(false);
    setErrorGuardar("");
    try {
      await accion();
      setSinGuardar(false);
      setYaGuardada(resultado === "clase");
      setHecho(resultado);
    } catch (e) {
      setErrorGuardar(explicar(e));
    }
    ocupado.current = false;
    setEnviando(false);
  }
  function guardar() {
    if (faltan.length) return setAvisar(true);
    const marcas: Marca[] = estudiantes.map((e) => ({ student: e.id, status: e.status as Estado, notes: e.notes ?? "" }));
    void enviar(() => guardarAsistencia(claseId, fecha, marcas), "clase");
  }
  function guardarCancelacion() {
    if (!motivo) return setAvisar(true);
    void enviar(() => cancelarDia(claseId, fecha, motivo, detalle), "cancelada");
  }

  const clase = datos.classes.find((c) => c.id === claseId);
  const enVacaciones = periodo !== null && !recuperacion;

  return (
    <>
        {errorCarga && (
          <div role="alert" className="aviso">
            <div className="aviso-titulo">No se pudo cargar</div>
            <div>{errorCarga}</div>
            <button className="pill" onClick={() => void cargarLista()}>Intentar de nuevo</button>
          </div>
        )}
        {!datos.classes.length && (
          <section className="tarjeta vacia"><h2>Todavía no tienes clases asignadas</h2><p>Habla con la administración de tu escuela.</p></section>
        )}

        {hecho && clase && (
          <section className="tarjeta listo" role="status">
            <svg aria-hidden="true" width="84" height="84" viewBox="0 0 84 84">
              <circle cx="42" cy="42" r="42" fill="#0ead69" />
              <path d="M24 43l12 12 24-26" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <h2>{hecho === "cancelada" ? "Quedó registrado: no hubo clase" : "Asistencia guardada"}</h2>
            <p>{nombreClase(clase)} · {fechaLarga(fecha)}</p>
            <p className="fuerte">{hecho === "cancelada" ? `Motivo: ${motivo}` : resumen.join(" · ")}</p>
            <div className="botones">
              {hecho === "clase" && <button className="pill nav" onClick={() => verReporte(claseId, fecha)}>Ver reporte</button>}
              <button className="pill" onClick={() => setHecho(null)}>Corregir</button>
              {datos.classes.filter((c) => c.id !== claseId).map((c) => (
                <button key={c.id} className="pill" onClick={() => { setHecho(null); setClaseId(c.id); }}>Pasar lista a {c.level}</button>
              ))}
            </div>
          </section>
        )}

        {!hecho && clase && (
          <>
            <div className="controles">
              <div className="control ancho">
                <label htmlFor="clase">Clase</label>
                <select id="clase" className="pill campo" value={claseId} onChange={(e) => { if (puedeSalir()) setClaseId(e.target.value); }}>
                  {datos.classes.map((c) => <option key={c.id} value={c.id}>{nombreClase(c)}</option>)}
                </select>
              </div>
              <div className="control">
                <label htmlFor="fecha">Fecha</label>
                <input id="fecha" type="date" className="pill campo" value={fecha} max={datos.today}
                  onChange={(e) => { if (e.target.value && puedeSalir()) setFecha(e.target.value); }} />
              </div>
              {!cancelando && !enVacaciones && lista && lista.length > 0 && (
                <>
                  <button className="pill crece" onClick={marcarTodos}>Marcar todos Presentes</button>
                  <button className="pill crece" onClick={() => { setCancelando(true); setAvisar(false); setErrorGuardar(""); }}>Hoy no hubo clase</button>
                </>
              )}
            </div>
            <p className="datos-clase">
              <b>{clase.school}</b>{[clase.subject, clase.room, lista && contar(lista.length, "estudiante", "estudiantes")].filter(Boolean).map((t) => ` · ${t}`).join("")}
            </p>
            {!lista && !errorCarga && <p role="status" className="cargando">Cargando la lista…</p>}
            {lista && !lista.length && <section className="tarjeta vacia"><h2>Esta clase todavía no tiene estudiantes</h2></section>}

            {lista && lista.length > 0 && enVacaciones && (
              <section className="tarjeta vacia">
                <h2>{periodo.name}: no hay clases</h2>
                <p>{periodo.starts_on === periodo.ends_on ? fechaLarga(periodo.starts_on) : `Del ${fechaLarga(periodo.starts_on)} al ${fechaLarga(periodo.ends_on)}`}. No tienes que marcar nada.</p>
                <div className="botones"><button className="pill" onClick={() => setRecuperacion(true)}>Sí di clase este día, pasar lista</button></div>
              </section>
            )}

            {lista && lista.length > 0 && !enVacaciones && cancelando && (
              <section className="tarjeta" aria-label="No hubo clase">
                <h2>¿Por qué no hubo clase?</h2>
                <p>Este día no contará en el porcentaje de ningún estudiante.</p>
                <div className="motivos">
                  {MOTIVOS.map((m) => (
                    <button key={m} className={`pill${motivo === m ? " nav" : ""}`} aria-pressed={motivo === m}
                      onClick={() => { setMotivo(m); setAvisar(false); setSinGuardar(true); }}>{m}</button>
                  ))}
                </div>
                <input className="pill campo nota" aria-label="Detalle" placeholder="Detalle (opcional)" maxLength={300} value={detalle}
                  onChange={(e) => { setDetalle(e.target.value); setSinGuardar(true); }} />
                {avisar && !motivo && <p role="alert" className="alerta">Elige un motivo para poder guardar.</p>}
                {errorGuardar && <p role="alert" className="alerta">No se pudo guardar. Lo que escribiste sigue aquí. {errorGuardar}</p>}
                <div className="botones derecha">
                  <button className="pill alto" onClick={() => { setCancelando(false); setAvisar(false); setErrorGuardar(""); }}>Sí hubo clase, volver</button>
                  <button className="pill save" onClick={guardarCancelacion}>Guardar cancelación</button>
                </div>
              </section>
            )}

            {lista && lista.length > 0 && !enVacaciones && !cancelando && (
              <>
                {periodo && <p className="ya-guardada">Este día está dentro de {periodo.name}. Si guardas, contará como una clase dada.</p>}
                {yaGuardada && !sinGuardar && <p className="ya-guardada">La asistencia de este día ya está guardada. Puedes corregirla y guardar de nuevo.</p>}
                <section className="tarjeta lista" aria-label="Lista de estudiantes">
                  {lista.map((e) => (
                    <div key={e.id} className={`row${avisar && !e.status ? " miss" : ""}`}>
                      <div className="persona">
                        <Foto nombre={e.name} foto={e.photo} />
                        <div><div className="nombre">{e.name}</div><div className="codigo">{e.code}{e.no_images && <b className="sin-fotos">Sin fotos ni videos</b>}{e.paused && <b className="sin-fotos">En pausa: que pase por la administración</b>}</div></div>
                      </div>
                      <div className="opts" role="group" aria-label={`${e.name}, ${e.code}`}>
                        {ESTADOS.map((o, k) => (
                          <button key={o.valor} className={`pill${e.status === o.valor ? ` on${k}` : ""}`} aria-pressed={e.status === o.valor}
                            onClick={() => cambiar(e.id, { status: o.valor })}>{o.texto}</button>
                        ))}
                      </div>
                      {(e.status === "late" || e.status === "absent_excused") && (
                        <input className="pill campo nota" maxLength={300} value={e.notes ?? ""} onChange={(x) => cambiar(e.id, { notes: x.target.value })}
                          aria-label={`Motivo de ${e.name}`} placeholder={e.status === "late" ? "Motivo de la tardanza (opcional)" : "Motivo de la ausencia (opcional)"} />
                      )}
                    </div>
                  ))}
                </section>
                {avisar && faltan.length > 0 && (
                  <div role="alert" className="aviso">
                    <div className="aviso-titulo">{faltan.length === 1 ? "Falta marcar a un estudiante" : `Faltan ${faltan.length} estudiantes por marcar`}</div>
                    <div>{faltan.map((e) => (repetidos(e.name) ? `${e.name} (${e.code})` : e.name)).join(", ")}. La asistencia todavía no se ha guardado.</div>
                  </div>
                )}
                {errorGuardar && (
                  <div role="alert" className="aviso">
                    <div className="aviso-titulo">No se pudo guardar. Tus marcas siguen aquí.</div>
                    <div>{errorGuardar}</div>
                  </div>
                )}
                <div className="pie">
                  <p>{[...resumen, ...(faltan.length ? [`${faltan.length} sin marcar`] : [])].join(" · ")}</p>
                  <button className="pill save" onClick={guardar}>{errorGuardar ? "Intentar de nuevo" : "Guardar asistencia"}</button>
                </div>
              </>
            )}
          </>
        )}
      {enviando && <Guardando />}
    </>
  );
}
