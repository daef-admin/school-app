"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import CambiarFoto from "@/components/CambiarFoto";
import Conducta from "@/components/Conducta";
import Foto, { BotonFoto } from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { Constancia, HojaReunion } from "@/components/HojasEstudiante";
import { Campos, Datos, Lineas, NoCargo, opciones, Pestanas, Texto, useEnvio } from "@/components/Piezas";
import Retiro from "@/components/Retiro";
import { RELIGIONES } from "@/lib/admision";
import { explicar, fechaLarga, horario } from "@/lib/asistencia";
import { pesos } from "@/lib/cobros";
import {
  anotarEstudiante, cambiarRegreso, corregirEstudiante, encaja, materia, NIVELES, pausar, porciento, quitarNota, quitarPausa, REGRESOS, suceso, textoRegreso, verDelicado, verDirectorio, verExpediente, vino,
  type Asistio, type Delicado, type EnLista, type Expediente, type Falta, type Regreso, type Salida,
} from "@/lib/expediente";
import { diaDe, type Valores } from "@/lib/personal";

const PARTES: [keyof Omit<Asistio, "total">, string, string][] = [["present", "Presente", "#0ead69"], ["late", "Tarde", "#ffd23f"], ["excused", "Con excusa", "#540d6e"], ["unexcused", "Sin excusa", "#d7263d"]];
export function BarraAsistencia({ a }: { a: Asistio }) {
  if (!a.total) return <p className="vacio">Todavía no hay asistencia guardada.</p>;
  return (
    <>
      <div className="cifra-frase"><div className="numero">{porciento(a)}%</div><p>Vino a {vino(a)} de {a.total} clases</p></div>
      <div className="barra-asistencia" aria-hidden="true">{PARTES.filter(([k]) => a[k] > 0).map(([k, , color]) => <div key={k} style={{ flex: a[k], background: color }} />)}</div>
      <div className="cuatro">{PARTES.map(([k, texto]) => <div key={k}><b>{a[k]}</b>{texto}</div>)}</div>
    </>
  );
}

type Vista = { que: "retiro" } | { que: "falta"; falta: Falta | null } | { que: "constancia"; salida: Salida } | { que: "reunion" } | null;
type Abierto = "nota" | "datos" | "pausa-pago" | "pausa-conducta" | "volver" | "regreso" | null;
type Props = { irCobros: (id: string) => void; irReportes: () => void; cambio: () => void; setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean };

export default function Expedientes({ irCobros, irReportes, cambio, setSinGuardar, puedeSalir }: Props) {
  const [lista, setLista] = useState<EnLista[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [buscar, setBuscar] = useState("");
  const [grupo, setGrupo] = useState("activos");
  const [x, setX] = useState<Expediente | null>(null);
  const [vista, setVista] = useState<Vista>(null);
  const [abierto, setAbierto] = useState<Abierto>(null);
  const [v, setV] = useState<Valores>({});
  const [delicado, setDelicado] = useState<Delicado | null>(null);
  const [conFoto, setConFoto] = useState(false);
  const [mensaje, setMensaje] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => { setErrorCarga(""); try { setLista(await verDirectorio()); } catch (e) { setErrorCarga(explicar(e)); } }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const traer = async (id: string) => { const e = await verExpediente(id); if (!e) throw new Error("NO_ACCESS"); setX(e); return e; };
  const abrir = (id: string) => void enviar(async () => { await traer(id); setVista(null); setAbierto(null); setDelicado(null); setMensaje(""); window.scrollTo(0, 0); });
  const releer = async (m: string) => { await traer(x!.id); setAbierto(null); setV({}); setSinGuardar(false); setMensaje(m); void cargar(); };
  const poner = (k: string, y: string) => { setV((z) => ({ ...z, [k]: y })); setError(""); setSinGuardar(true); };
  const abre = (a: Abierto, datos: Valores = {}) => { if (!puedeSalir()) return; setSinGuardar(false); setAbierto(a); setV(datos); setError(""); setMensaje(""); };
  const cerrar = () => { setAbierto(null); setError(""); setSinGuardar(false); };
  const alExpediente = () => { if (!puedeSalir()) return; setSinGuardar(false); setVista(null); setError(""); window.scrollTo(0, 0); };
  const irA = (w: Vista) => { if (!puedeSalir()) return; setSinGuardar(false); setAbierto(null); setMensaje(""); setError(""); setVista(w); window.scrollTo(0, 0); };

  if (x && vista?.que === "retiro") return <Retiro x={x} volver={alExpediente} irCobros={() => irCobros(x.id)} listo={(s) => { void traer(x.id).catch(() => undefined); void cargar(); cambio(); setVista({ que: "constancia", salida: s }); window.scrollTo(0, 0); }} />;
  if (x && vista?.que === "falta") return <Conducta x={x} falta={vista.falta} volver={alExpediente} setSinGuardar={setSinGuardar} listo={(m) => { setVista(null); void enviar(() => releer(m)); window.scrollTo(0, 0); }} />;
  if (vista?.que === "constancia") return <Constancia s={vista.salida} volver={alExpediente} />;
  if (x && vista?.que === "reunion") return <HojaReunion x={x} volver={alExpediente} />;

  if (x) {
    const suya = x.people[0];
    const debe = x.money.due + x.money.old;
    const salida = !x.active ? x.exits[0] : undefined;
    const grave = x.conduct.some((f) => !f.voided_at && f.level !== "leve");
    const formulario = (titulo: string, explica: string, cuerpo: ReactNode, boton: string, accion: () => Promise<void>) => (
      <div className="turno"><h3>{titulo}</h3><p>{explica}</p>{cuerpo}{error && <p role="alert" className="alerta">{error}</p>}
        <div className="fila-pills arriba"><button className="pill nav alto" onClick={() => void enviar(accion)}>{boton}</button><button className="pill alto" onClick={cerrar}>Cancelar</button></div></div>
    );
    return (
      <>
        <button className="pill" onClick={() => { if (puedeSalir()) { setSinGuardar(false); setX(null); setMensaje(""); setError(""); } }}>Volver a los expedientes</button>
        {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
        {x.pauses.map((p) => (
          <div key={p.id} className="aviso"><div className="aviso-titulo">{p.kind === "pago" ? "Suspensión por Retraso en Pago" : "Suspensión por Conducta"}</div>
            <div>Desde el {fechaLarga(p.starts_on)}{p.until ? ` hasta el ${fechaLarga(p.until)}` : ""}. {p.notes} ({p.by})</div>
            {abierto === "volver" && v.pausa === p.id ? <div className="en-aviso"><Campos valores={v} cambiar={poner} campos={[{ clave: "porque", texto: "¿Por qué vuelve a clases?" }]} />{error && <p role="alert" className="fuerte">{error}</p>}
              <div className="fila-pills"><button className="pill" onClick={() => void enviar(async () => { await quitarPausa(p.id, v.porque ?? ""); await releer("Vuelve a clases."); })}>Terminar la pausa</button><button className="pill" onClick={cerrar}>Cancelar</button></div></div>
              : <button className="pill" onClick={() => abre("volver", { pausa: p.id, porque: "" })}>Terminar la pausa</button>}</div>
        ))}
        <section className="tarjeta">
          <div className="cabeza">
            <BotonFoto nombre={x.name} foto={x.photo} clase={`foto grande${x.active ? "" : " fuera"}`} abrir={() => setConFoto(true)} />
            <div className="cabeza-texto"><h2>{x.name}</h2><p>{[x.age !== null && `${x.age} años`, x.active ? x.classes.map(materia).join(" y ") || "Todavía sin clase" : "Ya no estudia aquí"].filter(Boolean).join(" · ")}</p><p className="codigo">{[x.code, x.school, x.phone].filter(Boolean).join(" · ")}</p></div>
            <div className="fila-pills"><span className={`estado${x.active ? "" : " fuera"}`}>{x.active ? "Activo" : "Inactivo"}</span>{x.no_images && <span className="estado debe">No autoriza fotos</span>}</div>
          </div>
          <div className="fila-pills arriba"><button className="pill nav" onClick={() => irA({ que: "reunion" })}>Hoja para reuniones</button>
            <button className="pill" onClick={() => abre("datos", { name: x.name, birth_date: x.birth_date ?? "", gender: x.gender ?? "", phone: x.phone ?? "", email: x.email ?? "", address: x.address ?? "", emergency_contact: x.emergency_contact ?? "", images: x.images_asked ? (x.no_images ? "no" : "si") : "", guardian_name: suya?.name ?? "", guardian_relation: suya?.relationship ?? "", guardian_phone: suya?.phone ?? "" })}>Corregir datos</button>
            {x.active && <button className="pill" onClick={() => irA({ que: "retiro" })}>Dejó la academia</button>}</div>
          {abierto === "datos" && formulario("Corregir datos", "Cambia solo lo que haga falta.", (
            <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "name", texto: "Nombre completo" }, { clave: "birth_date", texto: "Fecha de nacimiento", tipo: "date" }, { clave: "gender", texto: "Sexo", opciones: opciones(["", "Femenino", "Masculino"]) }, { clave: "phone", texto: "Teléfono o WhatsApp", tipo: "tel" }, { clave: "email", texto: "Correo", tipo: "email" },
              { clave: "address", texto: "Dirección", largo: 300 }, { clave: "emergency_contact", texto: "Otro contacto de emergencia" }, { clave: "images", texto: "Fotos y videos en clase", opciones: [{ valor: "", texto: "Sin preguntar" }, { valor: "si", texto: "Autorizados" }, { valor: "no", texto: "No autorizados" }] },
              { clave: "guardian_name", texto: "Madre, padre o tutor" }, { clave: "guardian_relation", texto: "Parentesco" }, { clave: "guardian_phone", texto: "Teléfono del responsable", tipo: "tel" }]} /></div>
          ), "Guardar datos", async () => { await corregirEstudiante(x.id, v); await releer("Datos corregidos."); cambio(); })}
          {salida && (
            <div className="turno"><div className="cabeza-tarjeta"><h3>Dejó la academia el {fechaLarga(salida.left_on)}</h3><span className={`estado${salida.may_return === "si" ? "" : " debe"}`}>{textoRegreso(salida.may_return)}</span></div>
              <p>{[salida.reason, salida.told_by && `Avisó: ${salida.told_by.toLowerCase()}`, salida.notes].filter(Boolean).join(". ")}</p>
              <div className="fila-pills arriba"><button className="pill" onClick={() => irA({ que: "constancia", salida })}>Ver constancia</button><button className="pill" onClick={() => abre("regreso", { regla: salida.may_return, porque: "" })}>Cambiar si puede regresar</button></div>
              {abierto === "regreso" && <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "regla", texto: "Si pide regresar", opciones: REGRESOS }, { clave: "porque", texto: "¿Por qué?" }]} />{error && <p role="alert" className="alerta">{error}</p>}
                <div className="fila-pills arriba"><button className="pill nav" onClick={() => void enviar(async () => { await cambiarRegreso(x.id, v.regla as Regreso, v.porque ?? ""); await releer("Quedó guardado, con el motivo en las notas."); })}>Guardar</button><button className="pill" onClick={cerrar}>Cancelar</button></div></div>}</div>
          )}
        </section>

        <div className="fichas">
          <section className="tarjeta"><h3>Clases</h3>
            {x.classes.map((c) => <div key={c.id} className="row"><Foto nombre={c.teacher ?? "?"} foto={c.teacher_photo} clase="foto mini" /><div className="crece"><div className="nombre">{materia(c)}</div><div className="codigo">{[c.teacher, c.room].filter(Boolean).join(" · ")}</div><div className="codigo">{[c.slot, horario(c)].filter(Boolean).join(" · ")}</div></div></div>)}
            {!x.classes.length && <p className="vacio">{x.active ? "Todavía no está en ninguna clase." : "Salió de todas sus clases."}</p>}</section>
          <section className="tarjeta"><div className="cabeza-tarjeta"><h3>Pagos</h3>{debe > 0 && <span className="estado debe">{x.money.overdue || x.money.old > 0 ? "Atrasado" : "Le toca pagar"}</span>}</div>
            <div className="numero arriba">{debe > 0 ? pesos(debe) : "Al día"}</div>
            {x.money.old > 0 && x.active && <p className="detalle">Incluye {pesos(x.money.old)} de antes de irse.</p>}
            {x.active && x.money.alert !== "bien" && !x.pauses.some((p) => p.kind === "pago") && <p className="alerta">Debe {x.money.months_behind} meses completos. {x.money.alert === "aviso" ? "Es el momento de llamar a la familia para buscar cómo ponerse al día." : "Si ya se habló con la familia y no hay un acuerdo, puedes pausar sus clases."}</p>}
            <div className="fila-pills arriba"><button className="pill" onClick={() => irCobros(x.id)}>Abrir su cuenta en Cobros</button>{x.money.alert === "pausa" && x.active && !x.pauses.some((p) => p.kind === "pago") && <button className="pill" onClick={() => abre("pausa-pago", { porque: "" })}>Pausar clases</button>}</div>
            {abierto === "pausa-pago" && formulario("Suspensión por Retraso en Pago", "No es una expulsión: conserva su lugar, y cuando se ponga al día vuelve solo. El maestro no ve el motivo.", <Texto id="porque-pausa" titulo="¿Qué se habló con la familia?" valor={v.porque ?? ""} cambiar={(y) => poner("porque", y)} />, "Pausar clases", async () => { await pausar(x.id, "pago", "", v.porque ?? ""); await releer("Sus clases quedaron en pausa."); })}</section>
          <section className="tarjeta"><div className="cabeza-tarjeta"><h3>Asistencia</h3><button className="pill" onClick={irReportes}>Ver reportes</button></div><BarraAsistencia a={x.attendance} /></section>
          <section className="tarjeta"><h3>Calificaciones</h3><p className="detalle arriba">Aquí saldrá su promedio y si va camino a ser promovido. Hace falta un 85.</p>
            <div className="peso"><div><b>25%</b>Asistencia</div><div><b>75%</b>Desempeño</div></div><p className="codigo arriba">Se activa cuando construyamos el registro de calificaciones.</p></section>
        </div>

        <section className="tarjeta"><div className="cabeza-tarjeta"><h3>Datos personales y familia</h3><span className="estado fuera">Solo administración</span></div>
          <Datos datos={[["Fecha de nacimiento", x.birth_date && fechaLarga(x.birth_date)], ["Teléfono", x.phone], ["Correo", x.email], ["Dirección", x.address], ...x.people.map((p): [string, string] => [p.relationship ?? "Responsable", [p.name, p.phone].filter(Boolean).join(", ")]), ["Otro contacto de emergencia", x.emergency_contact]]} />
          {delicado && <Datos datos={[["Cédula", delicado.national_id], ...delicado.people.map((p): [string, string | null] => [`Cédula de ${p.name.split(" ")[0]}`, p.national_id]), ["Escolaridad", delicado.education], ["Religión", RELIGIONES.find((r) => r.valor === delicado.religion)?.texto], ["Congregación", delicado.congregation]]} />}
          <div className="fila-pills arriba"><button className="pill" onClick={() => (delicado ? setDelicado(null) : void enviar(async () => setDelicado(await verDelicado(x.id))))}>{delicado ? "Ocultar datos delicados" : "Mostrar cédula, escolaridad y religión"}</button></div></section>

        <section className="tarjeta"><div className="cabeza-tarjeta"><h3>Notas y acuerdos</h3>{abierto !== "nota" && <button className="pill nav" onClick={() => abre("nota", { tipo: "Familia", ven: "no", nota: "" })}>Agregar nota</button>}</div>
          {abierto === "nota" && <div className="turno"><Campos valores={v} cambiar={poner} campos={[{ clave: "tipo", texto: "¿De qué es?", opciones: opciones(["Familia", "Reunión", "Desempeño", "Conducta", "Otra"]) }, { clave: "ven", texto: "¿Quién la ve?", opciones: [{ valor: "no", texto: "Solo la administración" }, { valor: "si", texto: "También sus maestros" }] }]} />
            <Texto id="nota-nueva" titulo="Nota" valor={v.nota ?? ""} cambiar={(y) => poner("nota", y)} />{error && <p role="alert" className="alerta">{error}</p>}
            <div className="fila-pills arriba"><button className="pill nav alto" onClick={() => void enviar(async () => { await anotarEstudiante(x.id, v.tipo, v.nota, v.ven === "si"); await releer("Nota guardada."); })}>Guardar nota</button><button className="pill alto" onClick={cerrar}>Cancelar</button></div></div>}
          {x.notes.map((n) => <div key={n.id} className="row"><div className="crece"><div className="cargo linea-texto">{n.body}</div><div className="codigo">{n.by}, {diaDe(n.at)} · {n.kind}</div></div><span className={`estado${n.teachers_see ? "" : " fuera"}`}>{n.teachers_see ? "La ven sus maestros" : "Solo administración"}</span>
            <button className="pill" aria-label="Quitar esta nota" onClick={() => { if (window.confirm("¿Quitar esta nota?")) void enviar(async () => { await quitarNota(n.id); await releer("Nota quitada."); }); }}>Quitar</button></div>)}
          {!x.notes.length && abierto !== "nota" && <p className="vacio">Todavía no hay notas.</p>}</section>

        <section className="tarjeta"><div className="cabeza-tarjeta"><h3>Conducta</h3><div className="fila-pills"><span className="estado fuera">Solo administración</span>{grave && x.active && !x.pauses.some((p) => p.kind === "conducta") && <button className="pill" onClick={() => abre("pausa-conducta", { porque: "", hasta: "" })}>Pausar clases</button>}<button className="pill" onClick={() => irA({ que: "falta", falta: null })}>Registrar falta</button></div></div>
          {abierto === "pausa-conducta" && formulario("Suspensión por Conducta", "El maestro verá que está en pausa, pero no el motivo.", <><div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "hasta", texto: "Último día de la pausa (vacío si no se sabe)", tipo: "date" }]} /></div><Texto id="porque-pausa-c" titulo="Motivo" valor={v.porque ?? ""} cambiar={(y) => poner("porque", y)} /></>, "Pausar clases", async () => { await pausar(x.id, "conducta", v.hasta ?? "", v.porque ?? ""); await releer("Sus clases quedaron en pausa."); })}
          {x.conduct.map((f) => <div key={f.id} className="row"><div className="crece"><div className={`cargo linea-texto${f.voided_at ? " tachado" : ""}`}>{f.rule}</div><div className="codigo">{fechaLarga(f.happened_on)} · {f.voided_at ? `Anulada: ${f.void_reason}` : f.measure}</div></div><span className={`estado${f.voided_at ? " fuera" : f.level === "gravisima" ? " grave" : " debe"}`}>{f.voided_at ? "Anulada" : NIVELES[f.level].texto}</span><button className="pill" aria-label={`Ver la falta: ${f.rule}`} onClick={() => irA({ que: "falta", falta: f })}>Ver</button></div>)}
          {!x.conduct.length && <p className="vacio">Sin faltas registradas.</p>}</section>

        <section className="tarjeta"><h3>Historial</h3><Lineas vacio="Todavía no hay nada." lineas={x.history.filter((h) => x.active || h.what !== "joined" || h.on <= x.today).map((h) => suceso(h, x.today))} /></section>
        {error && !abierto && <p role="alert" className="alerta">{error}</p>}
        {conFoto && <CambiarFoto quien={{ tipo: "student", id: x.id, escuela: x.school_id, nombre: x.name, foto: x.photo }} cerrar={() => setConFoto(false)} listo={async (m) => { await releer(m); setConFoto(false); }} />}
        {enviando && <Guardando />}
      </>
    );
  }

  if (errorCarga && !lista) return <NoCargo error={errorCarga} repetir={() => void cargar()} />;
  if (!lista) return <p role="status" className="cargando">Cargando los expedientes…</p>;
  const avisos = lista.filter((e) => e.active && (e.pay_alert !== "bien" || e.paused));
  const grupos: Record<string, EnLista[]> = { activos: lista.filter((e) => e.active), atencion: avisos, fuera: lista.filter((e) => !e.active) };
  // Quien busca un nombre lo encuentra aunque ya no estudie aquí.
  const encontrados = buscar.trim() ? lista.filter((e) => encaja(e, buscar)) : grupos[grupo];
  const visibles = encontrados.slice(0, 40);
  return (
    <>
      <div className="control ancho"><label htmlFor="buscar-exp">Busca por código o nombre</label><input id="buscar-exp" type="search" className="pill campo alto" placeholder="Por ejemplo: POP-012 o Mateo" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div>
      {!buscar.trim() && <div className="arriba"><Pestanas nombre="Mostrar" actual={grupo} elegir={setGrupo} lista={[{ valor: "activos", texto: `Activos · ${grupos.activos.length}` }, { valor: "atencion", texto: `Piden atención${avisos.length ? ` · ${avisos.length}` : ""}` }, { valor: "fuera", texto: "Ya no estudian aquí" }]} /></div>}
      {error && <p role="alert" className="alerta">{error}</p>}
      <section className="tarjeta lista arriba" aria-label="Expedientes">
        {visibles.map((e) => (
          <div key={e.id} className="row"><div className="persona"><Foto nombre={e.name} foto={e.photo} clase={`foto${e.active ? "" : " fuera"}`} /><div><div className="nombre">{e.name}</div><div className="codigo">{e.code} · {e.school}</div></div></div>
            <div className="periodo"><div className="cargo">{e.active ? e.classes.join(" y ") || "Sin clase" : "Ya no estudia aquí"}</div>{e.active && (e.paused ? <b className="sin-fotos">Clases en pausa</b> : e.pay_alert === "aviso" ? <b className="sin-fotos">Debe dos meses: llamar a la familia</b> : e.pay_alert === "pausa" ? <b className="sin-fotos">Debe tres meses o más</b> : null)}</div>
            <button className="pill ver" disabled={enviando} aria-label={`Ver el expediente de ${e.name}`} onClick={() => abrir(e.id)}>Ver expediente</button></div>
        ))}
        {!visibles.length && <p className="vacio centro">{buscar.trim() ? "No encontré a nadie con ese nombre o código." : grupo === "atencion" ? "Nadie pide atención ahora." : "No hay nadie aquí."}</p>}
        {encontrados.length > visibles.length && <p className="vacio centro">Hay {encontrados.length - visibles.length} más. Escribe el nombre para encontrarlos.</p>}
      </section>
    </>
  );
}
