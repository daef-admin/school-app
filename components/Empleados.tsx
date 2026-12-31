"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import CambiarFoto from "@/components/CambiarFoto";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import {
  ACCESOS, AvisoDorado, Campos, CONTRATOS, Datos, datosDe, ESTUDIOS, Evidencias, Experiencia, Lineas, NoCargo, opciones, PERSONALES, Pestanas, SI_NO, useEnvio,
  type Campo,
} from "@/components/Piezas";
import { explicar, fechaLarga, type MisClases } from "@/lib/asistencia";
import {
  anotar, darDeBaja, diaDe, guardarEmpleado, reactivar, unirCuenta, verEmpleados, verFicha, verificar,
  type Avisos, type Empleado, type Ficha, type Valores,
} from "@/lib/personal";

const FILTROS = [{ valor: "todos", texto: "Todos" }, { valor: "clases", texto: "Dan clases" }, { valor: "admin", texto: "Administración" }, { valor: "baja", texto: "Dados de baja" }];
const PARTES = [{ valor: "puesto", texto: "Puesto" }, { valor: "personal", texto: "Datos personales" }, { valor: "estudios", texto: "Preparación" },
  { valor: "antes", texto: "Experiencia" }, { valor: "docs", texto: "Evidencias" }, { valor: "notas", texto: "Notas" }];
const MOTIVOS = opciones(["Renuncia", "Fin de contrato", "Desvinculación", "Otro"]);
const plano = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
const texto = (lista: { valor: string; texto: string }[], v: string) => lista.find((o) => o.valor === v)?.texto ?? v;
const clases = (n: number) => `${n} ${n === 1 ? "clase" : "clases"}`;

type Props = { datos: MisClases; avisos: Avisos | null; cambio: () => void; irSolicitudes: () => void; setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean };

export default function Empleados({ datos, avisos, cambio, irSolicitudes, setSinGuardar, puedeSalir }: Props) {
  const [gente, setGente] = useState<Empleado[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [buscar, setBuscar] = useState("");
  const [escuela, setEscuela] = useState("");
  const [filtro, setFiltro] = useState("todos");
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [parte, setParte] = useState("puesto");
  const [form, setForm] = useState<Valores | null>(null);
  const [repetido, setRepetido] = useState("");
  const [saliendo, setSaliendo] = useState<{ dia: string; motivo: string } | null>(null);
  const [nota, setNota] = useState("");
  const [conFoto, setConFoto] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try { setGente(await verEmpleados()); } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const limpiar = () => { setMensaje(""); setError(""); setSaliendo(null); setRepetido(""); setNota(""); };
  const abrir = (id: string) => void enviar(async () => { limpiar(); setFicha(await verFicha(id)); setParte("puesto"); });
  // Después de guardar, la ficha y la lista se vuelven a leer de la base.
  const guardar = (accion: (f: Ficha) => Promise<void>, listo: string) => void enviar(async () => {
    if (!ficha) return;
    setMensaje("");
    await accion(ficha);
    setSaliendo(null); setNota("");
    setFicha(await verFicha(ficha.id));
    setMensaje(listo);
    await cargar();
  });

  function editar(f: Ficha | null) {
    limpiar();
    const v: Valores = { school_id: f?.school_id ?? (escuela || datos.admin_schools[0]?.id || ""), name: f?.name ?? "", job: f?.job ?? "",
      contract_type: f ? f.contract_type ?? "" : "Indefinido", started_on: f ? f.started_on ?? "" : datos.today, teaches: !f || f.teaches ? "si" : "no",
      access: f?.access ?? "none", work_email: f?.work_email ?? "" };
    for (const c of [...PERSONALES, ...ESTUDIOS]) v[c.clave] = String((f as Record<string, unknown> | null)?.[c.clave] ?? "");
    setForm(v);
  }
  function cambiar(clave: string, valor: string) {
    setForm((v) => ({ ...v, [clave]: valor }));
    setRepetido(""); setError(""); setSinGuardar(true);
  }
  function guardarForm(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!form) return;
    void enviar(async () => {
      const r = await guardarEmpleado(ficha?.id ?? null, form, repetido !== "");
      if (r.same_name) return setRepetido(r.same_name.map((p) => `${p.name} (${p.code})`).join(", "));
      setSinGuardar(false);
      setFicha(await verFicha(r.id!));
      setForm(null); setRepetido(""); setParte("puesto");
      setMensaje(ficha ? "Cambios guardados." : `${form.name.trim()} quedó registrado con el código ${r.code}.`);
      await cargar();
    });
  }

  const PUESTO: Campo[] = [
    { clave: "name", texto: "Nombre completo" },
    { clave: "school_id", texto: "Escuela", bloqueado: !!ficha, opciones: datos.admin_schools.map((s) => ({ valor: s.id, texto: s.name })) },
    { clave: "job", texto: "Cargo" },
    { clave: "contract_type", texto: "Tipo de contrato", opciones: [{ valor: "", texto: "Sin registrar" }, ...CONTRATOS] },
    { clave: "started_on", texto: "Fecha de ingreso", tipo: "date" },
    { clave: "teaches", texto: "¿Da clases?", opciones: SI_NO },
    { clave: "access", texto: "Acceso a la aplicación", opciones: ACCESOS, bloqueado: !!ficha && !ficha.active },
    { clave: "work_email", texto: "Correo institucional", tipo: "email" },
  ];

  if (form) {
    return (
      <>
        <button className="pill" onClick={() => { if (puedeSalir()) { setSinGuardar(false); setForm(null); limpiar(); } }}>Volver sin guardar</button>
        <form className="tarjeta" onSubmit={guardarForm}>
          <h2>{ficha ? `Editar a ${ficha.name}` : "Añadir empleado"}</h2>
          <p>{ficha ? `El código ${ficha.code} y la escuela no cambian.` : "Úsalo solo si la persona no envió una solicitud. Si la envió, contrátala desde Solicitudes y sus datos pasan solos."}</p>
          <h3>Puesto</h3><Campos campos={PUESTO} valores={form} cambiar={cambiar} />
          <h3>Datos personales</h3><Campos campos={PERSONALES} valores={form} cambiar={cambiar} />
          <h3>Preparación</h3><Campos campos={ESTUDIOS} valores={form} cambiar={cambiar} />
          {repetido && <p role="alert" className="alerta">Ya existe {repetido}. Si es otra persona, guárdala de todos modos.</p>}
          {error && <p role="alert" className="alerta">{error}</p>}
          <div className="botones derecha"><button className="pill save" type="submit">{repetido ? "Sí, es otra persona" : ficha ? "Guardar cambios" : "Guardar empleado"}</button></div>
        </form>
        {enviando && <Guardando />}
      </>
    );
  }

  if (ficha) {
    const susClases = gente?.find((e) => e.id === ficha.id)?.classes ?? 0;
    return (
      <>
        <button className="pill" onClick={() => { setFicha(null); limpiar(); }}>Volver a la lista</button>
        {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
        <section className="tarjeta">
          <div className="cabeza">
            <Foto nombre={ficha.name} foto={ficha.photo_path} clase={`foto grande${ficha.active ? "" : " fuera"}`} />
            <div className="cabeza-texto"><h2>{ficha.name}</h2><p>{ficha.job}</p><p className="codigo">{ficha.code} · {ficha.school} · {ficha.active ? "Activo" : "De baja"}</p></div>
            <div className="fila-pills">
              <button className="pill" onClick={() => { limpiar(); setConFoto(true); }}>{ficha.photo_path ? "Cambiar foto" : "Subir foto"}</button>
              <button className="pill" onClick={() => editar(ficha)}>Editar</button>
              {ficha.active ? <button className="pill" onClick={() => { limpiar(); setSaliendo({ dia: datos.today, motivo: "Renuncia" }); }}>Dar de baja</button>
                : <button className="pill" onClick={() => guardar((f) => reactivar(f.id), "Está activo otra vez, con su mismo código. Falta darle acceso si lo necesita.")}>Reactivar</button>}
            </div>
          </div>
          {saliendo && (
            <div className="turno" role="group" aria-label="Dar de baja">
              <h3>¿Dar de baja a {ficha.name}?</h3>
              <p>No se borra nada: conserva su ficha, su código y su historial. Su cuenta deja de abrir la aplicación.</p>
              {susClases > 0 && <p className="fuerte">Tiene {clases(susClases)} a su cargo. Habrá que asignarle otro maestro.</p>}
              <div className="arriba"><Campos valores={saliendo} cambiar={(c, v) => setSaliendo({ ...saliendo, [c]: v })}
                campos={[{ clave: "dia", texto: "Último día", tipo: "date" }, { clave: "motivo", texto: "Motivo", opciones: MOTIVOS }]} /></div>
              <div className="fila-pills arriba">
                <button className="pill baja" onClick={() => guardar((f) => darDeBaja(f.id, saliendo.dia, saliendo.motivo), "Está de baja. Su historial se conserva.")}>Sí, dar de baja</button>
                <button className="pill" onClick={() => setSaliendo(null)}>Cancelar</button>
              </div>
            </div>
          )}
          {error && <p role="alert" className="alerta">{error}</p>}
          <div className="arriba"><Pestanas nombre="Partes de la ficha" lista={PARTES} actual={parte} elegir={setParte} /></div>
          {parte === "puesto" && (
            <>
              <Datos datos={[["Tipo de contrato", ficha.contract_type], ["Fecha de ingreso", ficha.started_on && fechaLarga(ficha.started_on)], ["¿Da clases?", ficha.teaches ? "Sí" : "No"],
                ["Acceso a la aplicación", texto(ACCESOS, ficha.access)], ["Correo institucional", ficha.work_email],
                ...(ficha.active ? [] : [["Último día", ficha.ended_on && fechaLarga(ficha.ended_on)], ["Motivo", ficha.end_reason]] as [string, string | null][])]} />
              {ficha.active && ficha.access !== "none" && !ficha.has_account && (
                <div className="turno"><h3>Falta su cuenta</h3><p>Cuando exista una cuenta con el correo {ficha.work_email}, únela aquí para que pueda entrar.</p>
                  <div className="fila-pills arriba"><button className="pill" onClick={() => guardar((f) => unirCuenta(f.id), "Ya puede entrar con su cuenta.")}>Unir su cuenta</button></div></div>
              )}
            </>
          )}
          {parte === "personal" && <Datos datos={datosDe(PERSONALES, ficha)} />}
          {parte === "estudios" && <Datos datos={datosDe(ESTUDIOS, ficha)} />}
          {parte === "antes" && <Experiencia jobs={ficha.jobs} refs={ficha.refs} />}
          {parte === "docs" && <Evidencias documentos={ficha.documents} marcar={(d) => guardar(() => verificar(d.id, !d.verified), "Evidencia actualizada.")} />}
          {parte === "notas" && (
            <div className="arriba">
              <div className="controles">
                <div className="control ancho"><label htmlFor="nota">Nota interna</label>
                  <input id="nota" className="pill campo" maxLength={2000} placeholder="Solo la ve la administración" value={nota} onChange={(e) => setNota(e.target.value)} /></div>
                <button className="pill" disabled={!nota.trim()} onClick={() => guardar((f) => anotar(f.id, nota), "Nota guardada.")}>Guardar nota</button>
              </div>
              <Lineas vacio="Sin notas." lineas={ficha.notes.map((n) => ({ a: n.note, b: `${n.by}, ${diaDe(n.at)}` }))} />
            </div>
          )}
        </section>
        {conFoto && <CambiarFoto quien={{ tipo: "staff", id: ficha.id, escuela: ficha.school_id, nombre: ficha.name, foto: ficha.photo_path }} cerrar={() => setConFoto(false)}
          listo={async (m) => { setFicha(await verFicha(ficha.id)); setConFoto(false); setMensaje(m); cambio(); await cargar(); }} />}
        {enviando && <Guardando />}
      </>
    );
  }

  const visibles = (gente ?? []).filter((e) => (filtro === "baja" ? !e.active : e.active) && (filtro !== "clases" || e.teaches) && (filtro !== "admin" || e.access === "school_admin")
    && (!escuela || e.school_id === escuela) && plano(`${e.name} ${e.job ?? ""} ${e.code}`).includes(plano(buscar)));
  const nuevas = avisos?.applications_new ?? 0;
  return (
    <>
      {nuevas > 0 && <AvisoDorado ir={irSolicitudes} boton="Ver solicitudes"
        largo={nuevas === 1 ? "Tienes 1 solicitud de empleo nueva" : `Tienes ${nuevas} solicitudes de empleo nuevas`}
        corto={nuevas === 1 ? "Tienes 1 solicitud nueva" : `Tienes ${nuevas} solicitudes nuevas`} />}
      <div className="controles">
        <div className="control ancho"><label htmlFor="buscar">Buscar</label>
          <input id="buscar" type="search" className="pill campo" placeholder="Nombre, cargo o código" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div>
        {datos.admin_schools.length > 1 && (
          <div className="control"><label htmlFor="escuela">Escuela</label>
            <select id="escuela" className="pill campo" value={escuela} onChange={(e) => setEscuela(e.target.value)}>
              <option value="">Todas</option>{datos.admin_schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></div>
        )}
        <button className="pill save" onClick={() => editar(null)}>Añadir empleado</button>
      </div>
      <div className="arriba"><Pestanas nombre="Mostrar" lista={FILTROS} actual={filtro} elegir={setFiltro} /></div>
      {error && <p role="alert" className="alerta">{error}</p>}
      {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
      {!gente && !errorCarga && <p role="status" className="cargando">Cargando a los empleados…</p>}
      {gente && (
        <section className="tarjeta lista" aria-label="Lista de empleados">
          {visibles.map((e) => (
            <div key={e.id} className="row">
              <div className="persona"><Foto nombre={e.name} foto={e.photo} clase={`foto${e.active ? "" : " fuera"}`} />
                <div><div className="nombre">{e.name}</div><div className="codigo">{e.code}</div></div></div>
              <div className="periodo"><div className="cargo">{e.job}</div>
                <div className="codigo">{[e.school, e.active ? e.classes > 0 && clases(e.classes) : e.ended_on && `Salió el ${fechaLarga(e.ended_on)}`, e.active && !e.has_account && "Sin cuenta"].filter(Boolean).join(" · ")}</div></div>
              <button className="pill ver" aria-label={`Ver ficha de ${e.name}`} onClick={() => abrir(e.id)}>Ver ficha</button>
            </div>
          ))}
          {!visibles.length && <p className="vacio centro">No hay empleados aquí.</p>}
        </section>
      )}
      {enviando && <p role="status" className="cargando">Abriendo…</p>}
    </>
  );
}
