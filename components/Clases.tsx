"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import CambiarFoto from "@/components/CambiarFoto";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { Datos, NoCargo, Pestanas, useEnvio } from "@/components/Piezas";
import { explicar, fechaLarga } from "@/lib/asistencia";
import {
  anotarEspera, cerrarClase, cuandoEs, guardarClase, inscribir, materia, mover, nombreNivel, porQueNo, quitarEspera, retirar, seCruzan, verCandidatos, verDestinos,
  verListaClase, verTablero,
  type Alumno, type Candidato, type ClaseTablero, type Destino, type FormaClase, type ListaClase, type Tablero,
} from "@/lib/clases";

const MOTIVOS = ["Cambio de horario", "Económico", "Se mudó", "Salud", "Otro"];
const plano = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const cupo = (c: ClaseTablero) => c.capacity ?? 0;

type Props = { cambio: () => void; setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean };
type Accion = { alumno: Alumno; destinos: Destino[]; destino: string; motivo: string };
type Boton = { id: string; texto: string; no?: string };

function Botones({ titulo, lista, actual, elegir }: { titulo: string; lista: Boton[]; actual: string; elegir: (id: string) => void }) {
  return (
    <div className="grupo">
      <div className="etiqueta">{titulo}</div>
      <div className="fila-pills" role="group" aria-label={titulo}>
        {lista.map((b) => <button key={b.id} type="button" className={`pill${b.id === actual ? " nav" : ""}`} aria-pressed={b.id === actual} disabled={!!b.no} title={b.no} onClick={() => elegir(b.id)}>{b.texto}</button>)}
      </div>
    </div>
  );
}

export default function Clases({ cambio, setSinGuardar, puedeSalir }: Props) {
  const [tablero, setTablero] = useState<Tablero | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [escuelaId, setEscuelaId] = useState("");
  const [tandaId, setTandaId] = useState("");
  const [claseId, setClaseId] = useState("");
  const [lista, setLista] = useState<ListaClase | null>(null);
  const [form, setForm] = useState<FormaClase | null>(null);
  const [gente, setGente] = useState<Candidato[] | null>(null);
  const [marcados, setMarcados] = useState<string[]>([]);
  const [buscar, setBuscar] = useState("");
  const [accion, setAccion] = useState<Accion | null>(null);
  const [conFoto, setConFoto] = useState<Alumno | null>(null);
  const [cerrando, setCerrando] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try { setTablero(await verTablero()); } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  if (!tablero) return errorCarga ? <NoCargo error={errorCarga} repetir={() => void cargar()} /> : <p role="status" className="cargando">Cargando las clases…</p>;

  const escuela = tablero.schools.find((s) => s.id === escuelaId) ?? tablero.schools[0];
  if (!escuela) return <NoCargo error="Tu cuenta no administra ninguna escuela." repetir={() => void cargar()} />;
  const tandas = escuela.slots;
  const tanda = tandas.find((t) => t.id === tandaId) ?? tandas[0];
  const suyas = tablero.classes.filter((c) => c.school_id === escuela.id);
  const clase = tablero.classes.find((c) => c.id === claseId);
  const nivel = (c: ClaseTablero) => tablero.levels.find((n) => n.id === c.level_id)!;
  const tandaDe = (c: ClaseTablero) => tandas.find((t) => t.id === c.slot_id);
  const salones = Array.from({ length: escuela.rooms }, (_, i) => `Salón ${i + 1}`);

  const limpiar = () => { setMensaje(""); setError(""); setAccion(null); setCerrando(false); };
  const ponerForm = (f: FormaClase | null) => { setForm(f); setSinGuardar(false); };
  const alTablero = () => { limpiar(); setClaseId(""); setLista(null); setGente(null); ponerForm(null); void cargar(); };
  const abrir = (id: string) => void enviar(async () => { limpiar(); setLista(await verListaClase(id)); setClaseId(id); });
  // Después de cada cambio, todo se vuelve a leer de la base: si otra persona cambió algo, se ve.
  const hacer = (que: () => Promise<void>, listo: (l: ListaClase) => string) => void enviar(async () => {
    setMensaje("");
    try { await que(); } finally {
      const [l, t] = await Promise.all([verListaClase(claseId), verTablero()]);
      setLista(l); setTablero(t);
    }
    setAccion(null); setGente(null); setMarcados([]);
    setMensaje(listo(await verListaClase(claseId)));
    cambio();
  });
  const escoger = (id: string) => enviar(async () => { setGente(await verCandidatos(id)); setMarcados([]); setBuscar(""); setAccion(null); setError(""); });

  function nueva(salon = "") {
    limpiar(); setClaseId("");
    ponerForm({ school_id: escuela.id, slot_id: tanda?.id ?? "", level_id: "", teacher_id: "", room: salon, starts_on: "" });
  }
  function editar(c: ClaseTablero) {
    limpiar();
    ponerForm({ school_id: c.school_id, slot_id: c.slot_id ?? "", level_id: c.level_id, teacher_id: c.teacher_active ? c.teacher_id ?? "" : "",
      room: salones.includes(c.room ?? "") ? c.room!.replace(/\D/g, "") : "", starts_on: c.starts_on ?? "" });
  }
  function guardar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!form) return;
    const falta = [!form.slot_id && "la tanda", !form.level_id && "el nivel", !form.teacher_id && "el maestro", !form.room && "el salón", !clase && !form.starts_on && "la fecha de inicio"].filter(Boolean);
    if (falta.length) return setError(`Falta ${falta.join(", ")}.`);
    void enviar(async () => {
      const r = await guardarClase(clase?.id ?? null, form);
      setTablero(await verTablero());
      setLista(await verListaClase(r.id));
      if (!clase) { setGente(await verCandidatos(r.id)); setMarcados([]); setBuscar(""); }
      setClaseId(r.id); setTandaId(form.slot_id); ponerForm(null);
      setMensaje(clase ? "Cambios guardados." : `Se creó la clase ${r.code}. Ahora escoge a sus estudiantes.`);
      cambio();
    });
  }

  if (form) {
    const poner = (o: Partial<FormaClase>) => { setForm({ ...form, ...o }); setError(""); setSinGuardar(true); };
    const enTanda = (id: string) => suyas.filter((c) => c.id !== clase?.id && seCruzan(tandaDe(c), tandas.find((t) => t.id === id)));
    const otras = enTanda(form.slot_id);
    const elegirTanda = (id: string) => {
      const ahi = enTanda(id);
      poner({ slot_id: id, room: ahi.some((c) => c.room === `Salón ${form.room}`) ? "" : form.room, teacher_id: ahi.some((c) => c.teacher_id === form.teacher_id) ? "" : form.teacher_id });
    };
    const niveles = (ingles: boolean): Boton[] => tablero.levels.filter((n) => (n.subject === "English") === ingles)
      .map((n) => ({ id: n.id, texto: nombreNivel(n), no: clase && n.id !== form.level_id ? "El nivel es parte del código y no cambia" : undefined }));
    const maestros = tablero.teachers.filter((m) => m.school_id === escuela.id);
    const elNivel = tablero.levels.find((n) => n.id === form.level_id), elMaestro = maestros.find((m) => m.id === form.teacher_id);
    const [ano, mes] = form.starts_on.split("-");
    const base = elNivel && elMaestro && mes ? [escuela.code, Number(mes), ano.slice(2), elNivel.code, elMaestro.code.replace(/^.*E/, "")].join("-") : "";
    return (
      <>
        <button className="pill" onClick={() => { if (puedeSalir()) { ponerForm(null); setError(""); } }}>Volver sin guardar</button>
        <form className="tarjeta" onSubmit={guardar}>
          <h2>{clase ? "Editar clase" : "Crear clase"}</h2>
          <Botones titulo="Tanda" actual={form.slot_id} elegir={elegirTanda} lista={tandas.map((t) => ({ id: t.id, texto: t.name }))} />
          <Botones titulo="Inglés" actual={form.level_id} elegir={(id) => poner({ level_id: id })} lista={niveles(true)} />
          <Botones titulo="Tecnología" actual={form.level_id} elegir={(id) => poner({ level_id: id })} lista={niveles(false)} />
          <Botones titulo="Maestro" actual={form.teacher_id} elegir={(id) => poner({ teacher_id: id })} lista={maestros.map((m) => {
            const k = otras.find((c) => c.teacher_id === m.id);
            return { id: m.id, texto: m.name + (k ? " (ocupado)" : ""), no: k && `Ya tiene ${nivel(k).name} a esa hora` };
          })} />
          {!maestros.length && <p className="vacio">Todavía no hay maestros. En Empleados, marca que la persona da clases.</p>}
          <Botones titulo="Salón" actual={form.room} elegir={(id) => poner({ room: id })} lista={salones.map((s, i) => {
            const k = otras.find((c) => c.room === s);
            return { id: String(i + 1), texto: s + (k ? " (ocupado)" : ""), no: k && `Lo usa ${k.teacher ?? k.code} a esa hora` };
          })} />
          <div className="rejilla grupo">
            <div className="columna"><label htmlFor="inicio">Fecha de inicio</label>
              <input id="inicio" type="date" className="pill campo" disabled={!!clase} value={form.starts_on} onChange={(e) => poner({ starts_on: e.target.value })} /></div>
            <dl className="datos sin-margen"><dt>Cupo</dt><dd>{cuenta(clase?.capacity ?? escuela.seats ?? 0, "puesto", "puestos")}</dd></dl>
          </div>
          <div className="turno">
            <p>{clase ? "El código no cambia, aunque cambie el maestro." : "El código se arma solo: escuela, mes, año, nivel y número del maestro."}</p>
            <span className="codigo-clase">{clase?.code ?? (base || "Escoge nivel, maestro y fecha")}</span>
          </div>
          {error && <p role="alert" className="alerta">{error}</p>}
          <div className="botones derecha"><button className="pill save" type="submit">{clase ? "Guardar cambios" : "Crear y escoger estudiantes"}</button></div>
        </form>
        {enviando && <Guardando />}
      </>
    );
  }

  if (clase && lista) {
    const quedan = Math.max(0, cupo(clase) - lista.students.length);
    const titulo = nombreNivel(nivel(clase));
    const entrar = (a: Alumno, listo: string) => hacer(() => inscribir(clase.id, [a.id]), () => listo);

    if (gente) {
      const espera = quedan === 0;
      // Solo salen los que pueden entrar: sin clase de esta materia y libres a esta hora. Los más recientes, primero.
      const coincide = (g: Candidato) => plano(`${g.name} ${g.code}`).includes(plano(buscar));
      const libres = gente.filter((g) => !g.busy && !(espera && g.waiting)).sort((a, b) => b.code.localeCompare(a.code, "es", { numeric: true }));
      const visibles = libres.filter(coincide);
      const tema = materia(nivel(clase).subject);
      const asignados = buscar.trim() ? gente.filter((g) => g.busy && coincide(g)).slice(0, 5) : [];
      const n = marcados.length;
      return (
        <>
          <button className="pill" onClick={() => { limpiar(); setGente(null); }}>Volver a la clase</button>
          {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
          <section className="tarjeta">
            <h2>{espera ? "¿A quién anotas en la lista de espera?" : "¿Quiénes van en esta clase?"}</h2>
            <p>{[titulo, clase.teacher].filter(Boolean).join(", ")}. {espera ? `Los ${cupo(clase)} puestos están ocupados.` : `${quedan === 1 ? "Queda" : "Quedan"} ${cuenta(quedan, "puesto", "puestos")}.`}</p>
            {!libres.length ? (
              <div className="turno"><h3>No hay estudiantes disponibles para {tema}</h3>
                <p>{gente.length ? `${gente.length === 1 ? "El otro estudiante" : `Los otros ${gente.length} estudiantes`} de la escuela ya ${gente.length === 1 ? "tiene" : "tienen"} clase de ${tema}, otra clase a esta hora o un lugar en la espera.` : "Todavía no hay más estudiantes en la escuela."} Cuando entre alguien nuevo, saldrá aquí solo.</p></div>
            ) : (
              <>
                <p className="detalle">{cuenta(libres.length, "estudiante disponible", "estudiantes disponibles")} para {tema}. Los más recientes salen primero.</p>
                <div className="columna arriba"><label htmlFor="busca">Buscar estudiante</label>
                  <input id="busca" type="search" className="pill campo" placeholder="Nombre o código" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div>
                <div className="disponibles" role="group" aria-label="Estudiantes disponibles" tabIndex={0}>
                  {visibles.map((g) => {
                    const si = marcados.includes(g.id);
                    return (
                      <label key={g.id} className="row marca">
                        <input type="checkbox" checked={si} disabled={!espera && !si && n >= quedan}
                          onChange={() => { setError(""); setMarcados(si ? marcados.filter((x) => x !== g.id) : [...marcados, g.id]); }} />
                        <Foto nombre={g.name} foto={g.photo} clase="foto mini" />
                        <span className="linea-texto"><span className="nombre">{g.name}</span><span className="codigo">{g.code}{g.waiting && ". En lista de espera"}</span></span>
                      </label>
                    );
                  })}
                  {!visibles.length && !asignados.length && <p className="vacio">Nadie con ese nombre o código.</p>}
                  {asignados.map((g) => <p key={g.id} className="vacio">{g.name} no está disponible. {porQueNo(g.busy!)}.</p>)}
                </div>
              </>
            )}
            {error && <p role="alert" className="alerta">{error}</p>}
            {libres.length > 0 && <div className="botones derecha">
              <button className="pill save" onClick={() => {
                if (!n) return setError("Marca al menos un estudiante.");
                hacer(() => (espera ? anotarEspera : inscribir)(clase.id, marcados), () => espera ? "Anotado en la lista de espera." : n === 1 ? "Se añadió 1 estudiante." : `Se añadieron ${n} estudiantes.`);
              }}>{espera ? "Anotar en espera" : n ? `Añadir ${cuenta(n, "estudiante", "estudiantes")}` : "Añadir estudiantes"}</button>
            </div>}
          </section>
          {enviando && <Guardando />}
        </>
      );
    }

    return (
      <>
        <button className="pill" onClick={alTablero}>Volver a los salones</button>
        {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
        <section className="tarjeta">
          <div className="cabeza">
            <div className="cabeza-texto"><h2>{titulo}</h2><p>{clase.teacher_active ? clase.teacher : "Falta asignarle maestro"}</p><p className="codigo">{clase.code}</p></div>
            <div className="fila-pills">
              <button className="pill" onClick={() => editar(clase)}>Editar</button>
              <button className="pill" onClick={() => { limpiar(); setCerrando(true); }}>Cerrar clase</button>
            </div>
          </div>
          {cerrando && (
            <div className="turno" role="group" aria-label="Cerrar clase">
              <h3>¿Cerrar esta clase?</h3>
              <p>Úsalo cuando el curso termina. El salón, el maestro y los estudiantes quedan libres, y su asistencia se conserva en Reportes. Una clase cerrada no se vuelve a abrir.</p>
              <div className="fila-pills arriba">
                <button className="pill baja" onClick={() => void enviar(async () => { await cerrarClase(clase.id); cambio(); alTablero(); setMensaje(`La clase ${clase.code} quedó cerrada.`); })}>Sí, cerrar clase</button>
                <button className="pill" onClick={() => setCerrando(false)}>Cancelar</button>
              </div>
            </div>
          )}
          <Datos datos={[["Horario", tandaDe(clase) && cuandoEs(tandaDe(clase)!)], ["Salón", clase.room], ["Fecha de inicio", clase.starts_on && fechaLarga(clase.starts_on)], ["Puestos libres", String(quedan)]]} />
          <div className="cabeza grupo">
            <h3 className="crece">Estudiantes: {lista.students.length} de {cupo(clase)}</h3>
            {quedan > 0 && <button className="pill nav" onClick={() => { limpiar(); void escoger(clase.id); }}>Añadir estudiantes</button>}
          </div>
          {quedan === 0 && <div className="dorado arriba"><span>Clase llena</span><button className="pill" onClick={() => { limpiar(); void escoger(clase.id); }}>Lista de espera</button></div>}
          {error && !accion && <p role="alert" className="alerta">{error}</p>}
          {lista.students.map((s) => (
            <div key={s.id} className="row">
              <div className="persona"><button className="boton-foto" aria-label={`${s.photo ? "Cambiar" : "Subir"} la foto de ${s.name}`} title={s.photo ? "Cambiar foto" : "Subir foto"} onClick={() => { limpiar(); setConFoto(s); }}>
                <Foto nombre={s.name} foto={s.photo} clase="foto mini" />
                <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="12" fill="#1a38d6" /><path d="M8.6 8.4 9.7 7h4.6l1.1 1.4H17a1.4 1.4 0 0 1 1.4 1.4v5.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V9.8A1.4 1.4 0 0 1 7 8.4z" fill="#fff" /><circle cx="12" cy="12.4" r="2.3" fill="#1a38d6" /></svg>
              </button><div><div className="nombre">{s.name}</div><div className="codigo">{s.code}</div></div></div>
              <button className="pill" aria-label={`Mover o retirar a ${s.name}`} aria-expanded={accion?.alumno.id === s.id}
                onClick={() => void enviar(async () => { limpiar(); setAccion({ alumno: s, destinos: await verDestinos(clase.id, s.id), destino: "", motivo: "" }); })}>Mover o retirar</button>
              {accion?.alumno.id === s.id && (
                <div className="turno todo" role="group" aria-label={`Mover o retirar a ${s.name}`}>
                  <h3>¿Qué hacemos con {s.name}?</h3>
                  <div className="rejilla arriba">
                    <div className="columna"><label htmlFor="destino">Mover a otra clase</label>
                      <select id="destino" className="pill campo" disabled={!accion.destinos.length} value={accion.destino} onChange={(e) => { setError(""); setAccion({ ...accion, destino: e.target.value, motivo: "" }); }}>
                        <option value="">{accion.destinos.length ? "Escoger clase" : "No hay otra clase con puesto"}</option>
                        {accion.destinos.map((d) => <option key={d.id} value={d.id}>{[d.level, d.slot, d.teacher].filter(Boolean).join(", ")}</option>)}
                      </select></div>
                    <div className="columna"><label htmlFor="porque">O retirar, por este motivo</label>
                      <select id="porque" className="pill campo" value={accion.motivo} onChange={(e) => { setError(""); setAccion({ ...accion, motivo: e.target.value, destino: "" }); }}>
                        <option value="">Escoger motivo</option>{MOTIVOS.map((m) => <option key={m}>{m}</option>)}
                      </select></div>
                  </div>
                  <div className="fila-pills arriba">
                    <button className="pill nav" onClick={() => {
                      const d = accion.destinos.find((x) => x.id === accion.destino);
                      if (!d) return setError("Escoge a qué clase se mueve.");
                      hacer(() => mover(clase.id, s.id, d.id), () => `${s.name} pasó a ${[d.level, d.slot].filter(Boolean).join(", ")}. Su asistencia anterior se conserva.`);
                    }}>Mover</button>
                    <button className="pill baja" onClick={() => {
                      if (!accion.motivo) return setError("Escoge el motivo.");
                      hacer(() => retirar(clase.id, s.id, accion.motivo), (l) => `${s.name} quedó como retirado. La clase tiene ${l.students.length} de ${cupo(clase)}${l.waiting[0] ? `, y ${l.waiting[0].name} está en la lista de espera` : ""}.`);
                    }}>Retirar</button>
                    <button className="pill" onClick={() => { setAccion(null); setError(""); }}>Cancelar</button>
                  </div>
                  {error && <p role="alert" className="alerta">{error}</p>}
                </div>
              )}
            </div>
          ))}
          {!lista.students.length && <p className="vacio">Todavía no tiene estudiantes.</p>}

          {lista.waiting.length > 0 && (
            <div className="grupo">
              <h3>Lista de espera</h3>
              <p className="detalle">{quedan > 0 ? "Hay puesto. Puedes darle entrada a quien sigue." : "Cuando alguien se retire, podrás darle el puesto."}</p>
              {lista.waiting.map((s, i) => (
                <div key={s.id} className="row">
                  <div className="periodo"><div className="nombre">{s.name}</div><div className="codigo">{i + 1}.º en la lista, {s.code}{s.busy && `. ${porQueNo(s.busy)}`}</div></div>
                  <div className="fila-pills">
                    <button className="pill" disabled={!quedan || !!s.busy} aria-label={`Darle el puesto a ${s.name}`} onClick={() => entrar(s, `${s.name} ya tiene su puesto.`)}>Darle el puesto</button>
                    <button className="pill" aria-label={`Quitar a ${s.name} de la lista de espera`} onClick={() => hacer(() => quitarEspera(clase.id, s.id), () => `${s.name} salió de la lista de espera.`)}>Quitar</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          {lista.left.length > 0 && (
            <div className="grupo">
              <h3>Retirados</h3>
              <p className="detalle">No ocupan puesto. Su asistencia se conserva.</p>
              {lista.left.map((s) => (
                <div key={s.id} className="row">
                  <div className="periodo"><div className="nombre">{s.name}</div>
                    <div className="codigo">{[s.code, s.reason, s.on && fechaLarga(s.on)].filter(Boolean).join(" · ")}{s.busy && `. ${porQueNo(s.busy)}`}</div></div>
                  <button className="pill" disabled={!quedan || !!s.busy} aria-label={`Reincorporar a ${s.name}`} onClick={() => entrar(s, `${s.name} volvió a la clase.`)}>Reincorporar</button>
                </div>
              ))}
            </div>
          )}
        </section>
        {conFoto && <CambiarFoto quien={{ tipo: "student", id: conFoto.id, escuela: clase.school_id, nombre: conFoto.name, foto: conFoto.photo ?? null }} cerrar={() => setConFoto(null)}
          listo={async (m) => { setLista(await verListaClase(clase.id)); setConFoto(null); setMensaje(m); }} />}
        {enviando && <Guardando />}
      </>
    );
  }

  const aqui = suyas.filter((c) => c.slot_id === tanda?.id && salones.includes(c.room ?? ""));
  const sinLugar = suyas.filter((c) => !tandaDe(c) || !salones.includes(c.room ?? ""));
  return (
    <>
      {mensaje && <p role="status" className="ya-guardada abajo">{mensaje}</p>}
      <div className="controles">
        {tablero.schools.length > 1 && (
          <div className="control"><label htmlFor="escuela">Escuela</label>
            <select id="escuela" className="pill campo" value={escuela.id} onChange={(e) => { limpiar(); setEscuelaId(e.target.value); setTandaId(""); }}>
              {tablero.schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></div>
        )}
        {tanda && (
          <>
            <div className="control ancho"><div className="etiqueta">Tanda</div>
              <Pestanas nombre="Tanda" lista={tandas.map((t) => ({ valor: t.id, texto: t.name }))} actual={tanda.id} elegir={(v) => { limpiar(); setTandaId(v); }} /></div>
            <button className="pill save" onClick={() => nueva()}>Crear clase</button>
          </>
        )}
      </div>
      {error && <p role="alert" className="alerta">{error}</p>}
      {!tanda && <section className="tarjeta vacia"><h2>Falta preparar {escuela.name}</h2><p>Cuando la escuela decida sus tandas, salones y cupo, aquí aparecerán sus clases.</p></section>}
      {tanda && (
        <>
          <div className="titulo-tanda"><h2>{cuandoEs(tanda)}</h2><p>{cuenta(aqui.length, "clase", "clases")}, {cuenta(salones.filter((s) => !aqui.some((c) => c.room === s)).length, "salón libre", "salones libres")}</p></div>
          <section className="salones" aria-label="Salones">
            {salones.map((s, i) => {
              const c = aqui.find((x) => x.room === s);
              if (!c) return <button key={s} className="salon libre" onClick={() => nueva(String(i + 1))}><span className="num">{s}</span><span className="salon-libre">Libre</span><span>Crear una clase aquí</span></button>;
              const llena = c.taken >= cupo(c);
              return (
                <button key={s} className="salon" onClick={() => abrir(c.id)}>
                  <span className="salon-arriba">
                    <span className="salon-texto"><span className="num">{s}</span><span className="salon-nivel">{nombreNivel(nivel(c))}</span><span className="cargo">{c.teacher_active ? c.teacher : "Falta asignarle maestro"}</span><span className="codigo">{c.code}</span></span>
                    <Foto nombre={c.teacher ?? ""} foto={c.teacher_active ? c.teacher_photo : null} letras={c.teacher_active && c.teacher ? undefined : "?"} clase={`foto salon-foto${c.teacher_active ? "" : " fuera"}`} />
                  </span>
                  <span className="salon-puestos">{c.taken} de {cupo(c)} puestos{llena && ", llena"}{c.waiting > 0 && ` · ${c.waiting} en espera`}</span>
                  <span className="cupo"><span className={llena ? "lleno" : undefined} style={{ width: `${Math.min(100, (c.taken / (cupo(c) || 1)) * 100)}%` }} /></span>
                </button>
              );
            })}
          </section>
        </>
      )}
      {sinLugar.length > 0 && (
        <section className="tarjeta">
          <h2>Clases por completar</h2><p>Les falta la tanda o el salón. Ábrelas y presiona Editar.</p>
          {sinLugar.map((c) => (
            <div key={c.id} className="row"><div className="periodo"><div className="nombre">{nombreNivel(nivel(c))}</div><div className="codigo">{[c.code, c.teacher].filter(Boolean).join(" · ")}</div></div>
              <button className="pill ver" aria-label={`Ver clase ${c.code}`} onClick={() => abrir(c.id)}>Ver clase</button></div>
          ))}
        </section>
      )}
      {enviando && <p role="status" className="cargando">Abriendo…</p>}
    </>
  );
}
