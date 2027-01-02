"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CambiarFoto from "@/components/CambiarFoto";
import CamposAdmision from "@/components/CamposAdmision";
import Foto, { BotonFoto } from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { Campos, Datos, Lineas, NoCargo, opciones, Pestanas, Texto, useEnvio } from "@/components/Piezas";
import {
  abrirAdmision, aprobarAdmision, buscarEstudiantes, corregirAdmision, edad, falta, formaDe, moverAdmision, nombresMaterias, RELIGIONES, repetida, verAdmision, verAdmisiones, verFormulariosAdmision,
  type Admision, type DetalleAdmision, type EtapaAdmision, type FormaAdmision, type Parecido,
} from "@/lib/admision";
import { explicar, fechaLarga } from "@/lib/asistencia";
import { cuandoEs } from "@/lib/clases";
import { cuando, diaDe, diaYHora, partesDe, type Evento, type Formulario, type Valores } from "@/lib/personal";

const GRUPOS: { valor: EtapaAdmision; texto: string }[] = [{ valor: "new", texto: "Nuevas" }, { valor: "visit", texto: "Por visitarnos" }, { valor: "waiting", texto: "En espera" }, { valor: "accepted", texto: "Inscritos" }, { valor: "declined", texto: "No admitidos" }];
const PASOS = ["Solicitud", "Visita", "Estudiante"];
const PARTES = [{ valor: "estudiante", texto: "Estudiante" }, { valor: "familia", texto: "Familia" }, { valor: "estudios", texto: "Estudios" }, { valor: "permisos", texto: "Permisos" }, { valor: "historial", texto: "Historial" }];
const EVENTOS: Record<string, string> = { received: "Solicitud recibida", invited: "Visita a la academia", tested: "Examen de nivel", note: "Nota", corrected: "Datos corregidos", waiting: "Se le comunicó que queda en espera",
  declined: "Se le comunicó que no fue admitido", resumed: "Se retomó la solicitud", accepted: "Estudiante creado", returned: "Reingreso con su mismo código" };
const historia = (e: Evento) => ({ a: [EVENTOS[e.kind] ?? e.kind, e.detail && e.kind === "invited" ? diaYHora(cuando(e.detail.slice(0, 10), e.detail.slice(11, 16))) : e.detail].filter(Boolean).join(": "), b: `${e.by}, ${diaYHora(e.at)}` });
const siNo = (x: boolean | null) => (x ? "Sí" : "No");

type Props = { atender?: string; cambio: () => void; irClases: () => void; irCobros: (id: string) => void; setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean };
export default function Admisiones({ atender, cambio, irClases, irCobros, setSinGuardar, puedeSalir }: Props) {
  const [lista, setLista] = useState<Admision[] | null>(null);
  const [formularios, setFormularios] = useState<Formulario[]>([]);
  const [errorCarga, setErrorCarga] = useState("");
  const [grupo, setGrupo] = useState<EtapaAdmision>("new");
  const [a, setA] = useState<DetalleAdmision | null>(null);
  const [parte, setParte] = useState("estudiante");
  const [v, setV] = useState<Valores>({});
  const [corrige, setCorrige] = useState<FormaAdmision | null>(null);
  const [respuesta, setRespuesta] = useState<"wait" | "decline" | null>(null);
  const [parecidos, setParecidos] = useState<Parecido[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [conFoto, setConFoto] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try { const [l, f] = await Promise.all([verAdmisiones(), verFormulariosAdmision()]); setLista(l); setFormularios(f); } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  function mostrar(d: DetalleAdmision) {
    const cita = partesDe(d.visit_at);
    setA(d); setCorrige(null); setRespuesta(null); setParecidos(null); setBuscando(false); setSinGuardar(false);
    setV({ buscar: "", fecha: cita.fecha, hora: cita.hora, result: d.test_result ?? "", note: "", method: "WhatsApp", reason: "" });
  }
  const abrir = (id: string) => void enviar(async () => { setMensaje(""); mostrar(await verAdmision(id)); setParte("estudiante"); });
  // Quien llega por un aviso va directo a la solicitud nueva. Si hay varias, a la lista.
  const llego = useRef(false);
  useEffect(() => {
    if (!lista || llego.current) return;
    llego.current = true;
    const nuevas = lista.filter((x) => x.stage === "new");
    if (atender && nuevas.length === 1) abrir(nuevas[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista]);
  const poner = (k: string, x: string) => { setV((y) => ({ ...y, [k]: x })); setError(""); };
  const despues = async (id: string, texto: string) => { mostrar(await verAdmision(id)); setMensaje(texto); await cargar(); cambio(); };
  const mover = (paso: string, datos: Record<string, string>, texto: string) => void enviar(async () => { if (!a) return; setMensaje(""); await moverAdmision(a.id, paso, datos); await despues(a.id, texto); });
  const aprobar = (estudiante: string | null, confirmar: boolean) => void enviar(async () => {
    if (!a) return;
    setMensaje("");
    const r = await aprobarAdmision(a.id, estudiante, confirmar);
    if (r.same) { setBuscando(false); return setParecidos(r.same); }
    await despues(a.id, estudiante ? `${a.full_name} está activo otra vez, con su código ${r.code}.` : `${a.full_name} ya es estudiante. Su código es ${r.code}.`);
  });
  const guardarCorreccion = () => {
    if (!a || !corrige) return;
    for (const p of PARTES.slice(0, 4)) { const q = falta(p.valor, corrige, a.congregations); if (q) { setParte(p.valor); return setError(`${p.texto}: ${q}`); } }
    void enviar(async () => { await corregirAdmision(a.id, corrige); await despues(a.id, "Datos corregidos."); });
  };
  async function copiar(texto: string, listo: string) { try { await navigator.clipboard.writeText(texto); setMensaje(listo); } catch { setError("No se pudo copiar. Selecciona el texto y cópialo."); } }

  if (a) {
    const abierta = a.stage === "new" || a.stage === "visit";
    const n = a.stage === "accepted" ? 3 : (a.stage_before ?? a.stage) === "visit" ? 1 : 0;
    const contacto = a.minor ? a.guardian_name! : a.full_name;
    const invitacion = `Hola, ${contacto.split(" ")[0]}: recibimos la solicitud ${a.minor ? `de ${a.full_name.split(" ")[0]} ` : ""}para estudiar en Liahona Academy. Nos gustaría que nos ${a.minor ? "visiten" : "visites"}${v.fecha && v.hora ? ` el ${diaYHora(cuando(v.fecha, v.hora))}` : ""} para completar la inscripción. Ese día se paga la cuota de inscripción y tomamos la foto de perfil.`;
    const tanda = a.slots.find((t) => t.id === a.slot_id);
    return (
      <>
        <button className="pill" onClick={() => { if (puedeSalir()) { setSinGuardar(false); setA(null); setMensaje(""); setError(""); } }}>Volver a las solicitudes</button>
        {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
        <section className="tarjeta">
          <div className="cabeza">
            {a.student_id ? <BotonFoto nombre={a.full_name} foto={a.photo} clase="foto grande" abrir={() => setConFoto(true)} /> : <Foto nombre={a.full_name} clase="foto grande" />}
            <div className="cabeza-texto"><h2>{a.full_name}</h2><p>{edad(a.birth_date)} años, {nombresMaterias(a.subjects)}</p><p className="codigo">{[a.student_code, a.school, a.phone].filter(Boolean).join(" · ")}</p></div>
            {a.stage !== "accepted" && !corrige && <button className="pill" onClick={() => { setMensaje(""); setError(""); setCorrige(formaDe(a)); if (parte === "historial") setParte("estudiante"); }}>Corregir datos</button>}
          </div>
          <ol className="pasos" aria-label="Etapas">{PASOS.map((p, i) => <li key={p} className={i < n ? "ya" : i === n ? "ahora" : ""} aria-current={i === n ? "step" : undefined}><span className="bola">{i < n ? "✓" : i + 1}</span>{p}</li>)}</ol>
          {!corrige && (
            <div className="turno">
              {parecidos ? (
                <>
                  <h3>{buscando ? "Solicitar reingreso" : "¿Es la misma persona?"}</h3><p>{buscando ? "Busca al estudiante por su nombre o su código anterior." : "Ya hay alguien con ese nombre o esa cédula."} Si es la misma persona, conserva su código y su historial.</p>
                  {buscando && <div className="controles arriba"><div className="control ancho"><label htmlFor="antes">Nombre o código</label><input id="antes" type="search" className="pill campo" value={v.buscar} onChange={(e) => poner("buscar", e.target.value)} /></div>
                    <button className="pill" disabled={!v.buscar?.trim()} onClick={() => void enviar(async () => { const r = await buscarEstudiantes(a.school_id, v.buscar); setParecidos(r); if (!r.length) setError("No encontré a nadie con ese nombre o código. Prueba con una sola palabra."); })}>Buscar</button></div>}
                  {parecidos.map((p) => <div key={p.id} className="row"><div className="periodo"><div className="nombre">{p.name}</div><div className="codigo">{[p.code, p.birth_date && `Nació el ${fechaLarga(p.birth_date)}`, p.active ? "Activo" : "Inactivo"].filter(Boolean).join(" · ")}{p.may_return && p.may_return !== "si" && <b className="sin-fotos">{p.may_return === "no" ? "No se recibe: revisa su expediente" : "Solo con autorización: revisa su expediente"}</b>}</div></div>
                    <button className="pill nav" onClick={() => aprobar(p.id, false)}>Sí, es {p.code}</button></div>)}
                  <div className="fila-pills arriba">{!buscando && <button className="pill" onClick={() => aprobar(null, true)}>No, es otra persona</button>}<button className="pill" onClick={() => { setParecidos(null); setBuscando(false); setError(""); }}>Cancelar</button></div>
                </>
              ) : respuesta ? (
                <>
                  <h3>{respuesta === "wait" ? "Dejar en espera" : "No admitir"}</h3>
                  {respuesta === "decline" && <Texto id="razones" titulo="Razones, solo para la administración" valor={v.reason} cambiar={(x) => poner("reason", x)} />}
                  <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "method", texto: "¿Cómo se lo comunicaste?", opciones: opciones(["WhatsApp", "Correo", "Llamada", "En persona"]) }]} /></div>
                  <div className="fila-pills arriba"><button className="pill save" onClick={() => mover(respuesta, { method: v.method, reason: v.reason }, "Respuesta registrada.")}>Ya se lo comuniqué</button><button className="pill alto" onClick={() => { setRespuesta(null); setError(""); }}>Volver</button></div>
                </>
              ) : abierta ? (
                <>
                  <h3>{a.stage === "new" ? "Revisa los datos e invita a la academia" : `Visita: ${diaYHora(a.visit_at!)}`}</h3>
                  <p>{a.stage === "new" ? "Si todo está bien, ponle fecha a la visita y avísale." : "Cuando venga, crea al estudiante. Después cobras la inscripción y le tomas la foto."}</p>
                  {a.returning_student && <p className="recado">Dice que ya estudió aquí. Usa <b>Solicitar reingreso</b> para que conserve su código.</p>}
                  {a.wants_test && !a.test_result && <p className="recado">Pidió un examen de nivel.</p>}
                  <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "fecha", texto: "Fecha de la visita", tipo: "date" }, { clave: "hora", texto: "Hora", tipo: "time" }, ...(a.experience ? [{ clave: "result", texto: "Resultado del examen de nivel" }] : [])]} /></div>
                  <div className="fila-pills arriba">
                    <button className={`pill${a.stage === "new" ? " nav" : ""}`} disabled={!v.fecha || !v.hora} onClick={() => mover("invite", { at: cuando(v.fecha, v.hora) }, "Visita guardada. Ahora avísale.")}>Guardar visita</button>
                    {a.experience && <button className="pill" disabled={!v.result?.trim()} onClick={() => mover("test", { result: v.result }, "Resultado guardado.")}>Guardar resultado</button>}
                    <button className="pill" onClick={() => void copiar(invitacion, "Mensaje copiado.")}>Copiar invitación</button>
                  </div>
                  <div className="fila-pills arriba"><button className="pill save" onClick={() => aprobar(null, false)}>Crear estudiante</button><button className="pill alto" onClick={() => { setError(""); setBuscando(true); setParecidos([]); }}>Solicitar reingreso</button><button className="pill alto" onClick={() => setRespuesta("wait")}>Dejar en espera</button><button className="pill alto" onClick={() => setRespuesta("decline")}>No admitir</button></div>
                </>
              ) : a.stage === "accepted" ? (
                <><h3>Ya es estudiante: {a.student_code}</h3><p>{a.photo ? "Cobra la inscripción y ponlo en una clase. Sale de primero en la lista de disponibles." : "Cobra la inscripción y toca el círculo para ponerle su foto. Después ponlo en una clase: sale de primero en la lista de disponibles."}</p>
                  <div className="fila-pills arriba"><button className="pill nav" onClick={() => irCobros(a.student_id!)}>Cobrar inscripción</button><button className="pill" onClick={irClases}>Ir a Clases</button></div></>
              ) : (
                <><h3>{a.stage === "waiting" ? "En espera" : "No admitido"}</h3><p>La solicitud se conserva con su historial.</p><div className="fila-pills arriba"><button className="pill" onClick={() => mover("resume", {}, "La solicitud está abierta otra vez.")}>Retomar solicitud</button></div></>
              )}
              {error && <p role="alert" className="alerta">{error}</p>}
            </div>
          )}
          <div className="arriba"><Pestanas nombre="Partes de la solicitud" lista={corrige ? PARTES.slice(0, 4) : PARTES} actual={parte} elegir={setParte} /></div>
          {corrige ? (
            <>
              <div className="arriba"><CamposAdmision parte={parte} f={corrige} poner={(x) => { setCorrige({ ...corrige, ...x }); setError(""); setSinGuardar(true); }} tandas={a.slots} congregaciones={a.congregations} /></div>
              {error && <p role="alert" className="alerta">{error}</p>}
              <div className="botones derecha"><button className="pill alto" onClick={() => { if (puedeSalir()) { setSinGuardar(false); setCorrige(null); setError(""); } }}>Cancelar</button><button className="pill save" onClick={guardarCorreccion}>Guardar corrección</button></div>
            </>
          ) : (
            <>
              {parte === "estudiante" && <Datos datos={[["Fecha de nacimiento", fechaLarga(a.birth_date)], ["Sexo", a.gender], ["Cédula", a.national_id], ["Teléfono", a.phone], ["Correo", a.email], ["Dirección", a.address], ["Contacto de emergencia", a.emergency_contact], ["¿Estudió aquí antes?", siNo(a.returning_student)]]} />}
              {parte === "familia" && (a.minor ? <Datos datos={[["Nombre", a.guardian_name], ["Parentesco", a.guardian_relation], ["Teléfono", a.guardian_phone], ["Cédula", a.guardian_id]]} /> : <p className="vacio">Es mayor de edad: no hace falta un tutor.</p>)}
              {parte === "estudios" && <Datos datos={[["Materias", nombresMaterias(a.subjects)], ["Horario que prefiere", tanda ? cuandoEs(tanda) : "Cualquiera"], ["Escolaridad", a.schooling], ["Internet", a.internet], ["Equipos", a.devices.join(", ")], ["¿Tiene experiencia?", siNo(a.experience)], ["¿Pidió examen de nivel?", siNo(a.wants_test)], ["Resultado del examen", a.test_result]]} />}
              {parte === "permisos" && <Datos datos={[["Fotos y videos en clase", a.images_ok ? "Autorizados" : "No autorizados"], ["Uso de los datos", `Aceptado por ${a.consent_by}, ${diaYHora(a.consent_at)}`], ["Religión", RELIGIONES.find((r) => r.valor === a.religion)?.texto], ["Congregación", a.congregation]]} />}
              {parte === "historial" && (
                <div className="arriba">
                  <div className="controles"><div className="control ancho"><label htmlFor="nota">Nota interna</label><input id="nota" className="pill campo" maxLength={2000} placeholder="Solo la ve la administración" value={v.note} onChange={(e) => poner("note", e.target.value)} /></div>
                    <button className="pill" disabled={!v.note?.trim()} onClick={() => mover("note", { note: v.note }, "Nota guardada.")}>Guardar nota</button></div>
                  <Lineas vacio="Sin historial." lineas={a.events.map(historia)} />
                </div>
              )}
            </>
          )}
        </section>
        {conFoto && a.student_id && <CambiarFoto quien={{ tipo: "student", id: a.student_id, escuela: a.school_id, nombre: a.full_name, foto: a.photo }} cerrar={() => setConFoto(false)} listo={async (m) => { await despues(a.id, m); setConFoto(false); }} />}
        {enviando && <Guardando />}
      </>
    );
  }

  const visibles = (lista ?? []).filter((x) => x.stage === grupo);
  return (
    <>
      <Pestanas nombre="Mostrar" actual={grupo} avisa={lista?.some((x) => x.stage === "new") ? "new" : undefined} elegir={(x) => setGrupo(x as EtapaAdmision)} lista={GRUPOS.map((g) => { const c = (lista ?? []).filter((x) => x.stage === g.valor).length; return { valor: g.valor, texto: g.texto + (c ? ` · ${c}` : "") }; })} />
      {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
      {error && <p role="alert" className="alerta">{error}</p>}
      {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
      {!lista && !errorCarga && <p role="status" className="cargando">Cargando las solicitudes…</p>}
      {lista && (
        <section className="tarjeta lista" aria-label="Solicitudes de admisión">
          {visibles.map((x) => (
            <div key={x.id} className="row">
              <div className="persona"><Foto nombre={x.name} foto={x.photo} /><div><div className="nombre">{x.name}</div><div className="codigo">{x.code ?? `Recibida el ${diaDe(x.created_at)}`}{repetida(x, lista) && <b className="sin-fotos">Solicitud repetida</b>}</div></div></div>
              <div className="periodo"><div className="cargo">{nombresMaterias(x.subjects)}</div><div className="codigo">{[x.school, `${edad(x.birth_date)} años`, x.stage === "visit" && x.visit_at && `Viene el ${diaYHora(x.visit_at)}`].filter(Boolean).join(" · ")}</div></div>
              <button className="pill ver" aria-label={`Ver solicitud de ${x.name}`} onClick={() => abrir(x.id)}>Ver solicitud</button>
            </div>
          ))}
          {!visibles.length && <p className="vacio centro">No hay solicitudes aquí.</p>}
        </section>
      )}
      {lista && formularios.map((f) => (
        <section key={f.id} className="tarjeta cabeza" aria-label={`Formulario de admisión de ${f.name}`}>
          <div className="cabeza-texto"><h3>Formulario de admisión de {f.name}: {f.open ? "abierto" : "cerrado"}</h3><p>{f.open ? "Cualquiera con el enlace puede enviar su solicitud." : "Quien abra el enlace verá que no estamos recibiendo solicitudes."}</p></div>
          <div className="fila-pills"><button className="pill" onClick={() => { setError(""); void copiar(`${window.location.origin}/admision`, "Enlace copiado."); }}>Copiar enlace</button>
            <button className={`pill${f.open ? "" : " nav"}`} onClick={() => void enviar(async () => { setMensaje(""); await abrirAdmision(f.id, !f.open); setFormularios(await verFormulariosAdmision()); setMensaje(f.open ? "El formulario quedó cerrado." : "El formulario quedó abierto."); })}>{f.open ? "Cerrar formulario" : "Abrir formulario"}</button></div>
        </section>
      ))}
      {enviando && <p role="status" className="cargando">Un momento…</p>}
    </>
  );
}
