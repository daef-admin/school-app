"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import {
  ACCESOS, Campos, CONTRATOS, Datos, datosDe, ESTUDIOS, Evidencias, Experiencia, Lineas, NoCargo, opciones, PERSONALES, Pestanas, SI_NO, Texto, useEnvio,
} from "@/components/Piezas";
import { explicar, type MisClases } from "@/lib/asistencia";
import { copiarFoto } from "@/lib/fotos";
import {
  abrirFormulario, contratar, cuando, diaDe, diaYHora, guardarNota, moverSolicitud, partesDe, verEntrevistadores, limpiarAbandonados, verFormularios, verificar, verSolicitud, verSolicitudes,
  type DetalleSolicitud, type Entrevistador, type Etapa, type Evento, type Formulario, type Solicitud, type Valores,
} from "@/lib/personal";

// Lo que le toca hacer a la administración, dicho con todas sus letras.
const FALTA: Record<string, string> = { new: "Falta revisarla", interview: "Falta ponerle fecha a la entrevista", decision: "Falta tu decisión" };
const GRUPOS: { valor: string; texto: string; etapas: Etapa[] }[] = [
  { valor: "nuevas", texto: "Nuevas", etapas: ["new"] },
  { valor: "proceso", texto: "En proceso", etapas: ["interview", "review", "decision", "hiring"] },
  { valor: "espera", texto: "En espera", etapas: ["waiting"] },
  { valor: "contratadas", texto: "Contratadas", etapas: ["hired"] },
  { valor: "cerradas", texto: "No seleccionadas", etapas: ["declined"] },
];
const NOMBRES: Record<Etapa, string> = { new: "Nueva", interview: "Primera entrevista", review: "Segunda entrevista", decision: "Falta tu decisión", hiring: "Falta crear el empleado", hired: "Contratada", waiting: "En espera", declined: "No seleccionada" };
const PASOS: { etapa: Etapa; texto: string }[] = [{ etapa: "new", texto: "Solicitud" }, { etapa: "interview", texto: "Primera entrevista" }, { etapa: "review", texto: "Segunda entrevista" }, { etapa: "decision", texto: "Decisión" }, { etapa: "hiring", texto: "Empleado" }];
const PARTES = [{ valor: "datos", texto: "Datos personales" }, { valor: "estudios", texto: "Preparación" }, { valor: "antes", texto: "Experiencia" }, { valor: "docs", texto: "Evidencias" }, { valor: "historial", texto: "Historial" }];
const EVENTOS: Record<string, string> = {
  received: "Solicitud recibida", started: "Empezó el proceso", interview_scheduled: "Cita para la primera entrevista", interviewed: "Primera entrevista", note_saved: "Nota de la primera entrevista", referred: "Referida a",
  review_scheduled: "Cita para la segunda entrevista", recommended: "Segunda entrevista: recomienda contratar", not_recommended: "Segunda entrevista: no recomienda contratar",
  accepted: "Se le comunicó que fue aceptada", waiting: "Se le comunicó que queda en espera", declined: "Se le comunicó que no fue seleccionada", resumed: "Se retomó la solicitud", hired: "Empleado creado",
};
const historia = (e: Evento) => {
  const detalle = e.detail && e.kind.endsWith("_scheduled") ? diaYHora(cuando(e.detail.slice(0, 10), e.detail.slice(11, 16))) : e.detail;
  return { a: [EVENTOS[e.kind] ?? e.kind, detalle].filter(Boolean).join(e.kind === "referred" ? " " : ": "), b: `${e.by}, ${diaYHora(e.at)}` };
};

type Respuesta = "accept" | "wait" | "decline";
const TITULOS: Record<Respuesta, string> = { accept: "Comunicar que fue aceptada", wait: "Comunicar que queda en espera", decline: "Comunicar que no fue seleccionada" };
const CARTAS: Record<Respuesta, (n: string) => string> = {
  accept: (n) => `Hola, ${n}: ¡felicidades! Nos alegra decirte que Liahona Academy quiere contar contigo. Nos gustaría reunirnos para ver los detalles del puesto y del contrato de trabajo. ¿Qué día te queda bien?`,
  wait: (n) => `Hola, ${n}: gracias por el tiempo que nos dedicaste. En este momento no podemos ofrecerte un puesto. Si estás de acuerdo, conservaremos tu solicitud para tomarte en cuenta más adelante. ¿Te parece bien?`,
  decline: (n) => `Hola, ${n}: gracias por tu interés en Liahona Academy y por el tiempo que nos dedicaste. Lo sentimos mucho, pero esta vez no podremos ofrecerte un puesto. Te deseamos mucho éxito.`,
};
const LISTO: Record<string, string> = { start: "Solicitud en proceso. Ahora llama a la persona y ponle fecha a la primera entrevista.", schedule: "Cita guardada.", refer: "Referida. Tiene un aviso en su cuenta.",
  reassign: "Se la pasaste a otra persona del equipo.", accept: "Respuesta registrada.", wait: "Respuesta registrada.", decline: "Respuesta registrada.", resume: "La solicitud está abierta otra vez." };

type Props = { datos: MisClases; cambio: () => void; irEmpleados: () => void; atender?: string; setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean };

export default function Solicitudes({ datos, cambio, irEmpleados, atender, setSinGuardar, puedeSalir }: Props) {
  const [lista, setLista] = useState<Solicitud[] | null>(null);
  const [equipo, setEquipo] = useState<Entrevistador[]>([]);
  const [formularios, setFormularios] = useState<Formulario[]>([]);
  const [errorCarga, setErrorCarga] = useState("");
  const [grupo, setGrupo] = useState("atender");
  const [sol, setSol] = useState<DetalleSolicitud | null>(null);
  const [parte, setParte] = useState("datos");
  const [respuesta, setRespuesta] = useState<Respuesta | null>(null);
  const [v, setV] = useState<Valores>({});
  const [repetido, setRepetido] = useState("");
  const [mensaje, setMensaje] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try {
      const [l, e, f] = await Promise.all([verSolicitudes(), verEntrevistadores(), verFormularios()]);
      setLista(l); setEquipo(e); setFormularios(f);
    } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); limpiarAbandonados().catch(() => undefined); }, [cargar]);

  // "conservar" es lo que ya estaba escrito y todavía no se guarda: no se debe perder al guardar otra cosa.
  function mostrar(s: DetalleSolicitud, conservar?: Valores) {
    const cita = partesDe(s.interview_at);
    setSol(s);
    setRespuesta(null); setRepetido(""); setSinGuardar(!!conservar);
    setV({ fecha: cita.fecha, hora: cita.hora, note: s.interview_note ?? "", reviewer: s.reviewer_id ?? equipo[0]?.profile_id ?? "", method: "WhatsApp", reason: "", carta: "",
      job: s.position, school_id: s.school_id, contract_type: "Indefinido", started_on: datos.today, teaches: "si", access: "none", work_email: "", ...conservar });
  }
  const abrir = (id: string) => void enviar(async () => { setMensaje(""); mostrar(await verSolicitud(id)); setParte("datos"); });
  // Quien llega por un aviso va directo a la solicitud. Si hay varias, a la lista de lo que falta.
  const llego = useRef(false);
  useEffect(() => {
    if (!lista || llego.current) return;
    llego.current = true;
    const suyas = lista.filter((s) => (atender === "todo" ? s.pending : atender && s.pending === atender));
    if (suyas.length === 1) abrir(suyas[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista]);
  const poner = (clave: string, valor: string) => { setV((x) => ({ ...x, [clave]: valor })); setError(""); setRepetido(""); setSinGuardar(true); };
  const despues = async (id: string, texto: string, conservar?: Valores) => { mostrar(await verSolicitud(id), conservar); setMensaje(texto); await cargar(); cambio(); };
  const mover = (paso: string, extra: Valores = {}) => void enviar(async () => {
    if (!sol) return;
    setMensaje("");
    await moverSolicitud(sol.id, paso, extra);
    await despues(sol.id, LISTO[paso], paso === "schedule" && v.note !== (sol.interview_note ?? "") ? { note: v.note } : undefined);
  });
  const anotar = () => void enviar(async () => {
    if (!sol) return;
    setMensaje("");
    await guardarNota(sol.id, v.note);
    const cita = partesDe(sol.interview_at);
    await despues(sol.id, "Nota guardada.", v.fecha !== cita.fecha || v.hora !== cita.hora ? { fecha: v.fecha, hora: v.hora } : undefined);
  });
  const responder = (r: Respuesta) => { if (!sol) return; setRespuesta(r); setMensaje(""); setError(""); setV((x) => ({ ...x, carta: CARTAS[r](sol.full_name.split(" ")[0]), reason: "" })); };
  const crear = () => void enviar(async () => {
    if (!sol) return;
    setMensaje("");
    const r = await contratar(sol.id, v, repetido !== "");
    if (r.same_name) return setRepetido(r.same_name.map((p) => `${p.name} (${p.code})`).join(", "));
    let aviso = "";
    if (sol.photo_path && r.id) {
      try { await copiarFoto(sol.photo_path, { tipo: "staff", id: r.id, escuela: v.school_id, nombre: sol.full_name, foto: null }); }
      catch { aviso = " Su foto no pasó: ponla desde su ficha."; }
    }
    await despues(sol.id, `Se creó el empleado ${r.code}: ${sol.full_name}.${aviso}`);
  });
  async function copiar(texto: string, listo = "Mensaje copiado.") {
    try { await navigator.clipboard.writeText(texto); setMensaje(listo); } catch { setError("No se pudo copiar. Selecciona el texto y cópialo."); }
  }
  const selector = (id: string, texto: string, valor: string, cambiar: (x: string) => void) => (
    <div className="columna"><label htmlFor={id}>{texto}</label>
      <select id={id} className="pill campo" value={valor} onChange={(e) => cambiar(e.target.value)}>
        {!equipo.length && <option value="">Todavía no hay entrevistadores</option>}
        {equipo.map((p) => <option key={p.profile_id} value={p.profile_id}>{p.name}</option>)}
      </select></div>
  );
  const otras = <><button className="pill alto" onClick={() => responder("wait")}>Dejar en espera</button><button className="pill alto" onClick={() => responder("decline")}>No seleccionar</button></>;

  if (sol) {
    const base = sol.stage === "waiting" || sol.stage === "declined" ? sol.stage_before : sol.stage;
    const n = sol.stage === "hired" ? PASOS.length : PASOS.findIndex((p) => p.etapa === base);
    const recordatorio = `Hola, ${sol.reviewer}: te referí a una persona para una segunda entrevista. Entra a tu cuenta de Liahona Academy para verla: ${typeof window === "undefined" ? "" : window.location.origin}`;
    return (
      <>
        <button className="pill" onClick={() => { if (puedeSalir()) { setSinGuardar(false); setSol(null); setMensaje(""); setError(""); } }}>Volver a las solicitudes</button>
        {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
        <section className="tarjeta">
          <div className="cabeza"><Foto nombre={sol.full_name} foto={sol.photo_path} clase="foto grande" />
            <div className="cabeza-texto"><h2>{sol.full_name}</h2><p>{sol.position}, {sol.school}</p><p className="codigo">{[sol.phone, sol.email].filter(Boolean).join(" · ")}</p></div></div>
          <ol className="pasos" aria-label="Etapas">
            {PASOS.map((p, i) => <li key={p.etapa} className={i < n ? "ya" : i === n ? "ahora" : ""} aria-current={i === n ? "step" : undefined}><span className="bola">{i < n ? "✓" : i + 1}</span>{p.texto}</li>)}
          </ol>
          <div className="turno">
            {respuesta ? (
              <>
                <h3>{TITULOS[respuesta]}</h3>
                {respuesta === "decline" && <Texto id="razones" titulo="Tus razones, solo para la administración" ayuda="Por qué no continúa" valor={v.reason} cambiar={(x) => poner("reason", x)} />}
                <Texto id="carta" titulo="Mensaje para la persona. Cámbialo si quieres" valor={v.carta} cambiar={(x) => poner("carta", x)} />
                <div className="fila-pills arriba"><button className="pill" onClick={() => void copiar(v.carta)}>Copiar mensaje</button></div>
                <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "method", texto: "¿Cómo se lo comunicaste?", opciones: opciones(["WhatsApp", "Correo", "Llamada", "En persona"]) }]} /></div>
                <div className="fila-pills arriba">
                  <button className="pill save" onClick={() => mover(respuesta, { method: v.method, reason: v.reason })}>Ya se lo comuniqué</button>
                  <button className="pill alto" onClick={() => { setRespuesta(null); setError(""); }}>Volver</button>
                </div>
              </>
            ) : sol.stage === "new" ? (
              <>
                <h3>¿Te interesa este perfil?</h3><p>Lee la solicitud y sus evidencias, aquí debajo. Si te interesa, empieza el proceso y llama a la persona.</p>
                <div className="fila-pills arriba"><button className="pill save" onClick={() => mover("start")}>Procesar solicitud</button>{otras}</div>
              </>
            ) : sol.stage === "interview" ? (
              <>
                <h3>Primera entrevista</h3>
                <p>{sol.interview_at ? `Cita: ${diaYHora(sol.interview_at)}` : "La hace la administración de la escuela."}</p>
                <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "fecha", texto: "Fecha", tipo: "date" }, { clave: "hora", texto: "Hora", tipo: "time" }]} /></div>
                <div className="fila-pills arriba"><button className="pill" disabled={!v.fecha || !v.hora} onClick={() => mover("schedule", { at: cuando(v.fecha, v.hora) })}>Guardar cita</button></div>
                <Texto id="impresion" titulo="¿Cómo te fue?" ayuda="Lo leerá quien haga la segunda entrevista" valor={v.note} cambiar={(x) => poner("note", x)} />
                <div className="fila-pills arriba"><button className="pill" disabled={!v.note?.trim()} onClick={anotar}>Guardar nota</button></div>
                <div className="rejilla arriba">{selector("quien", "Si le ves potencial, ¿a quién la refieres?", v.reviewer, (x) => poner("reviewer", x))}</div>
                <div className="fila-pills arriba"><button className="pill save" disabled={!equipo.length} onClick={() => mover("refer", { note: v.note, reviewer: v.reviewer })}>Referir a segunda entrevista</button>{otras}</div>
              </>
            ) : sol.stage === "review" ? (
              <>
                <h3>Esperando la opinión de {sol.reviewer ?? "DAEF"}</h3>
                <p>Al entrar a su cuenta verá un aviso con esta persona, tus comentarios y sus evidencias. Tú recibirás otro cuando dé su opinión.</p>
                <p className="recado">{recordatorio}</p>
                <div className="fila-pills arriba"><button className="pill" onClick={() => void copiar(recordatorio)}>Copiar recordatorio</button></div>
                <div className="rejilla arriba">{selector("otro", "¿No puede? Pásala a otra persona", sol.reviewer_id ?? "", (x) => mover("reassign", { reviewer: x }))}</div>
              </>
            ) : sol.stage === "decision" ? (
              <>
                <h3>{sol.reviewer} {sol.recommends ? "recomienda contratar" : "no recomienda contratar"}</h3>
                {sol.liked && <p>Le gustó: {sol.liked}</p>}{sol.to_improve && <p>Habría que trabajar: {sol.to_improve}</p>}
                <div className="fila-pills arriba"><button className="pill save" onClick={() => responder("accept")}>Contratar</button>{otras}</div>
              </>
            ) : sol.stage === "hiring" ? (
              <>
                <h3>Crear empleado</h3><p>Sus datos y sus evidencias pasan solos desde la solicitud. Completa solo esto:</p>
                <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "job", texto: "Puesto que ocupará" },
                  { clave: "school_id", texto: "Escuela", opciones: datos.admin_schools.map((s) => ({ valor: s.id, texto: s.name })) }, { clave: "contract_type", texto: "Tipo de contrato", opciones: CONTRATOS },
                  { clave: "started_on", texto: "Fecha de ingreso", tipo: "date" }, { clave: "teaches", texto: "¿Da clases?", opciones: SI_NO }, { clave: "access", texto: "Acceso a la aplicación", opciones: ACCESOS },
                  { clave: "work_email", texto: "Correo institucional", tipo: "email" }]} /></div>
                <p>El salario se escribe en el contrato laboral, no en esta ficha.</p>
                {repetido && <p role="alert" className="alerta">Ya existe {repetido}. Si es otra persona, créala de todos modos.</p>}
                <div className="fila-pills arriba"><button className="pill save" onClick={crear}>{repetido ? "Sí, es otra persona" : "Crear empleado"}</button>{otras}</div>
              </>
            ) : sol.stage === "hired" ? (
              <><h3>Ya es parte del equipo</h3><p>Se creó como empleado con el código {sol.staff_code}. Lo que sigue es su contrato laboral.</p>
                <div className="fila-pills arriba"><button className="pill" onClick={irEmpleados}>Ir a Empleados</button></div></>
            ) : (
              <><h3>{NOMBRES[sol.stage]}</h3><p>{sol.stage === "waiting" ? "Se conserva para una vacante futura. Puedes retomar el proceso donde quedó." : "La solicitud quedó cerrada, con su historial."}</p>
                <div className="fila-pills arriba"><button className="pill" onClick={() => mover("resume")}>{sol.stage === "waiting" ? "Retomar solicitud" : "Volver a abrir"}</button></div></>
            )}
            {error && <p role="alert" className="alerta">{error}</p>}
          </div>
          <div className="arriba"><Pestanas nombre="Partes de la solicitud" lista={PARTES} actual={parte} elegir={setParte} /></div>
          {parte === "datos" && <Datos datos={datosDe(PERSONALES, sol)} />}
          {parte === "estudios" && <Datos datos={datosDe(ESTUDIOS, sol)} />}
          {parte === "antes" && <Experiencia jobs={sol.jobs} refs={sol.refs} />}
          {parte === "docs" && <Evidencias documentos={sol.documents} marcar={(d) => void enviar(async () => { await verificar(d.id, !d.verified); await despues(sol.id, "Evidencia actualizada."); })} />}
          {parte === "historial" && <Lineas vacio="Sin historial." lineas={sol.events.map(historia)} />}
        </section>
        {enviando && <Guardando />}
      </>
    );
  }

  const porAtender = (lista ?? []).filter((s) => s.pending).sort((a, b) => Number(b.pending === atender) - Number(a.pending === atender));
  const visibles = grupo === "atender" ? porAtender : (lista ?? []).filter((s) => GRUPOS.find((g) => g.valor === grupo)!.etapas.includes(s.stage));
  return (
    <>
      <Pestanas nombre="Mostrar" actual={grupo} elegir={setGrupo} avisa={porAtender.length ? "atender" : undefined} lista={[{ valor: "atender", texto: `Por atender${porAtender.length ? ` · ${porAtender.length}` : ""}` }, ...GRUPOS.map((g) => {
        const c = (lista ?? []).filter((s) => g.etapas.includes(s.stage)).length;
        return { valor: g.valor, texto: g.texto + (c ? ` · ${c}` : "") };
      })]} />
      {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
      {error && <p role="alert" className="alerta">{error}</p>}
      {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
      {!lista && !errorCarga && <p role="status" className="cargando">Cargando las solicitudes…</p>}
      {lista && (
        <section className="tarjeta lista" aria-label="Lista de solicitudes">
          {visibles.map((s) => (
            <div key={s.id} className="row">
              <div className="persona"><Foto nombre={s.name} foto={s.photo} /><div><div className="nombre">{s.name}</div><div className="codigo">Recibida el {diaDe(s.created_at)}</div></div></div>
              <div className="periodo"><div className="cargo">{s.position}</div><div className="codigo">{s.school} · {s.stage === "review" && s.reviewer ? `Espera la opinión de ${s.reviewer}` : NOMBRES[s.stage]}</div>{s.pending && <b className="sin-fotos">{FALTA[s.pending]}</b>}</div>
              <button className="pill ver" aria-label={`Ver solicitud de ${s.name}`} onClick={() => abrir(s.id)}>Ver solicitud</button>
            </div>
          ))}
          {!visibles.length && <p className="vacio centro">{grupo === "atender" ? "No tienes nada pendiente aquí." : "No hay solicitudes aquí."}</p>}
        </section>
      )}
      {lista && formularios.map((f) => (
        <section key={f.id} className="tarjeta cabeza" aria-label={`Formulario público de ${f.name}`}>
          <div className="cabeza-texto"><h3>Formulario público de {f.name}: {f.open ? "abierto" : "cerrado"}</h3>
            <p>{f.open ? "Cualquiera con el enlace puede enviar su solicitud." : "Quien abra el enlace verá que no estamos recibiendo solicitudes."}</p></div>
          <div className="fila-pills">
            <button className="pill" onClick={() => { setError(""); void copiar(`${window.location.origin}/empleo`, "Enlace copiado."); }}>Copiar enlace</button>
            <button className={`pill${f.open ? "" : " nav"}`} onClick={() => void enviar(async () => { setMensaje(""); await abrirFormulario(f.id, !f.open); setFormularios(await verFormularios()); setMensaje(f.open ? "El formulario quedó cerrado." : "El formulario quedó abierto."); })}>{f.open ? "Cerrar formulario" : "Abrir formulario"}</button>
          </div>
        </section>
      ))}
      {enviando && <p role="status" className="cargando">Un momento…</p>}
    </>
  );
}
