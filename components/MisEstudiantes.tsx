"use client";

import { useCallback, useEffect, useState } from "react";
import { BarraAsistencia } from "@/components/Expedientes";
import Foto from "@/components/Foto";
import { NoCargo, Pestanas, Texto, useEnvio, opciones } from "@/components/Piezas";
import { explicar, fechaLarga, horario } from "@/lib/asistencia";
import { anotarEstudiante, encaja, materia, quitarNota, verMisEstudiantes, verTarjeta, type MiEstudiante, type Tarjeta } from "@/lib/expediente";
import { diaDe } from "@/lib/personal";

// Lo que un maestro necesita de sus estudiantes de hoy. La base no le manda nada más.
export default function MisEstudiantes({ setSinGuardar, puedeSalir }: { setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean }) {
  const [lista, setLista] = useState<MiEstudiante[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [buscar, setBuscar] = useState("");
  const [t, setT] = useState<Tarjeta | null>(null);
  const [nota, setNota] = useState("");
  const [tipo, setTipo] = useState("Desempeño");
  const [mensaje, setMensaje] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();
  const cargar = useCallback(async () => { setErrorCarga(""); try { setLista(await verMisEstudiantes()); } catch (e) { setErrorCarga(explicar(e)); } }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const abrir = (id: string) => void enviar(async () => { const x = await verTarjeta(id); if (!x) { await cargar(); throw new Error("NO_ACCESS"); } setT(x); setNota(""); setMensaje(""); setSinGuardar(false); });
  const releer = async (m: string) => { setT(await verTarjeta(t!.id)); setMensaje(m); };

  if (t) return (
    <>
      <button className="pill" onClick={() => { if (puedeSalir()) { setSinGuardar(false); setT(null); setError(""); } }}>Volver a mi lista</button>
      {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
      {t.paused && <p className="alerta">Sus clases están en pausa. Pídele que pase por la administración.</p>}
      <section className="tarjeta"><div className="cabeza"><Foto nombre={t.name} foto={t.photo} clase="foto grande" />
        <div className="cabeza-texto"><h2>{t.name}</h2><p>{[t.age !== null && `${t.age} años`, t.classes.map(materia).join(" y ")].filter(Boolean).join(" · ")}</p><p className="codigo">{[t.code, t.classes[0]?.room, t.classes[0] && horario(t.classes[0]), t.classes[0]?.since && `${t.classes[0].since > new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10) ? "Empieza en tu clase el" : "En tu clase desde el"} ${fechaLarga(t.classes[0].since)}`].filter(Boolean).join(" · ")}</p></div>
        {t.no_images && <span className="estado debe">No autoriza fotos</span>}</div></section>
      <div className="fichas">
        <section className="tarjeta"><h3>Asistencia en tu clase</h3><BarraAsistencia a={t.attendance} /></section>
        <section className="tarjeta"><h3>En caso de emergencia</h3>
          {t.emergency.people.map((p) => <div key={p.id} className="row"><div className="crece"><div className="nombre">{p.name}</div><div className="codigo">{p.relationship ?? "Responsable"}</div></div>{p.phone && <a className="pill nav" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a>}</div>)}
          {t.emergency.other && <div className="row"><div className="crece"><div className="nombre">{t.emergency.other}</div><div className="codigo">Otro contacto</div></div></div>}
          {!t.emergency.people.length && !t.emergency.other && <p className="vacio">No hay ninguno. Avísale a la administración para que lo complete.</p>}</section>
      </div>
      <section className="tarjeta"><h3>Notas</h3>
        <Texto id="nota-maestro" titulo="Escribe algo sobre su desempeño o conducta" valor={nota} cambiar={(x) => { setNota(x); setError(""); setSinGuardar(!!x.trim()); }} ayuda="La ven la administración y sus demás maestros" />
        {error && <p role="alert" className="alerta">{error}</p>}
        <div className="formas arriba entre"><Pestanas nombre="De qué es la nota" lista={opciones(["Desempeño", "Conducta"])} actual={tipo} elegir={setTipo} />
          <button className="pill save" disabled={!nota.trim() || enviando} onClick={() => void enviar(async () => { await anotarEstudiante(t.id, tipo, nota, true); setNota(""); setSinGuardar(false); await releer("Nota guardada."); })}>Guardar nota</button></div>
        {t.notes.map((n) => <div key={n.id} className="row"><div className="crece"><div className="cargo linea-texto">{n.body}</div><div className="codigo">{n.by}, {diaDe(n.at)} · {n.kind}</div></div>{n.mine && <button className="pill" onClick={() => { if (window.confirm("¿Quitar esta nota?")) void enviar(async () => { await quitarNota(n.id); await releer("Nota quitada."); }); }}>Quitar</button>}</div>)}
      </section>
    </>
  );

  if (errorCarga) return <NoCargo error={errorCarga} repetir={() => void cargar()} />;
  if (!lista) return <p role="status" className="cargando">Cargando tus estudiantes…</p>;
  const visibles = lista.filter((x) => encaja(x, buscar));
  return (
    <>
      <div className="control ancho"><label htmlFor="buscar-mio">Buscar estudiante</label><input id="buscar-mio" type="search" className="pill campo" placeholder="Nombre o código" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div>
      {error && <p role="alert" className="alerta">{error}</p>}
      <section className="tarjeta lista arriba" aria-label="Mis estudiantes">
        {visibles.map((x) => <div key={x.id} className="row"><div className="persona"><Foto nombre={x.name} foto={x.photo} /><div><div className="nombre">{x.name}</div><div className="codigo">{x.code}{x.no_images && <b className="sin-fotos">Sin fotos ni videos</b>}{x.paused && <b className="sin-fotos">En pausa</b>}</div></div></div>
          <div className="periodo"><div className="cargo">{x.classes.map(materia).join(" y ")}</div><div className="codigo">{[x.classes[0]?.room, x.classes[0] && horario(x.classes[0])].filter(Boolean).join(" · ")}</div></div>
          <button className="pill ver" disabled={enviando} aria-label={`Ver a ${x.name}`} onClick={() => abrir(x.id)}>Ver</button></div>)}
        {!visibles.length && <p className="vacio centro">{lista.length ? "No encontré a nadie con ese nombre o código." : "Todavía no tienes estudiantes en tus clases."}</p>}
      </section>
    </>
  );
}
