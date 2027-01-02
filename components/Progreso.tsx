"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import Foto from "@/components/Foto";
import { Papel } from "@/components/HojasEstudiante";
import { NoCargo, Pestanas, useEnvio } from "@/components/Piezas";
import { explicar, fechaLarga, horario, type Clase } from "@/lib/asistencia";
import { dosCifras, marcarEvaluacion, marcarFases, nivelDe, susLecciones, TRACKERS, parte, terminada, verCurriculo, verProgreso, type Avance, type ClaseCurricular, type Curriculo, type Evaluacion, type Leccion } from "@/lib/curriculo";

const corta = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString("es-DO", { day: "numeric", month: "short" });

function Barra({ a }: { a: Avance }) {
  const p = parte(a.phases_done, a.phases);
  return <div className="barra-nivel" role="progressbar" aria-label="Avance del nivel" aria-valuenow={p} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${p}%` }} /></div>;
}

// Lo que dice de qué clase es este tracker. Nunca lleva estudiantes: el avance es de la clase.
function LaClase({ c, hora }: { c: ClaseCurricular; hora: string }) {
  return (
    <dl className="la-clase">
      <div><dt>Clase</dt><dd>{c.code}</dd></div>
      <div><dt>Horario</dt><dd>{[c.slot, hora].filter(Boolean).join(" · ") || "Sin horario"}</dd></div>
      <div><dt>Salón</dt><dd>{c.room ?? "Sin salón"}</dd></div>
      <div className="quien-ensena"><Foto nombre={c.teacher ?? "?"} foto={c.teacher_photo} clase="foto mini" /><div><dt>Maestro o maestra</dt><dd>{c.teacher ?? "Sin asignar"}</dd></div></div>
    </dl>
  );
}

// Cuatro trackers separados, uno por nivel. Cada clase trabaja solo el de su nivel.
export default function Progreso({ esAdmin, clases: horas }: { esAdmin: boolean; clases: Clase[] }) {
  const [lista, setLista] = useState<ClaseCurricular[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [nivel, setNivel] = useState<string | null>(null);
  const [c, setC] = useState<Curriculo | null>(null);
  const [modulo, setModulo] = useState(1);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const [hoja, setHoja] = useState(false);
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => { setErrorCarga(""); try { setLista(await verProgreso()); } catch (e) { setErrorCarga(explicar(e)); } }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const abrir = (id: string) => void enviar(async () => {
    const x = await verCurriculo(id);
    if (!x) { await cargar(); throw new Error("NO_ACCESS"); }
    const sigue = x.track.current?.num ?? 1;
    setC(x); setFecha(x.today); setAbierta(null);
    setModulo(x.modules.find((m) => m.lessons.some((l) => l.num === sigue))?.num ?? 1);
    window.scrollTo(0, 0);
  });

  const horaDe = (id: string) => { const x = horas.find((y) => y.id === id); return x?.time ? horario(x) : ""; };
  const unica = lista?.length === 1;
  if (c && hoja) return <HojaProgreso c={c} hora={horaDe(c.id)} volver={() => setHoja(false)} />;

  if (c) {
    const total = c.phases.length;
    const marcar = (l: Leccion, fases: number[], hecho: boolean) => {
      if (!hecho && !window.confirm(`¿Quitar la marca de ${c.phases.find((f) => f.num === fases[0])?.name}, en la lección ${dosCifras(l.num)}?`)) return;
      void enviar(async () => setC(await marcarFases(c.id, l.id, fases, hecho, fecha || c.today)));
    };
    const fases = (l: Leccion) => {
      const faltan = c.phases.filter((f) => !l.done.some((d) => d.phase === f.num)).map((f) => f.num);
      return (
        <>
          <div className="fases">
            {c.phases.map((f) => {
              const d = l.done.find((x) => x.phase === f.num);
              return (
                <button key={f.num} type="button" className={`fase${d ? " hecha" : ""}`} aria-pressed={!!d} disabled={enviando || !c.active} title={d?.by ? `La marcó ${d.by}` : undefined} onClick={() => marcar(l, [f.num], !d)}>
                  <span className="fase-num" aria-hidden="true">{d ? "✓" : f.num}</span><span className="fase-texto"><b>{f.name}</b><small>{d ? corta(d.on) : "Por dar"}</small></span>
                </button>
              );
            })}
          </div>
          {c.active && faltan.length > 0 && (
            <div className="controles arriba">
              <div className="control"><label htmlFor={`fecha-${l.id}`}>¿Qué día se dio?</label><input id={`fecha-${l.id}`} type="date" className="pill campo" max={c.today} value={fecha} onChange={(e) => { setFecha(e.target.value || c.today); setError(""); }} /></div>
              <button type="button" className="pill save abajo-alinea" disabled={enviando} onClick={() => marcar(l, faltan, true)}>{faltan.length === total ? "Marcar la lección completa" : `Marcar ${faltan.length === 1 ? "la que falta" : `las ${faltan.length} que faltan`}`}</button>
            </div>
          )}
        </>
      );
    };
    const evaluar = (e: Evaluacion, hecho: boolean) => {
      if (!hecho && !window.confirm(`¿Quitar la marca de la Evaluación ${e.num}?`)) return;
      const faltan = c.modules.flatMap((x) => x.lessons).filter((l) => l.num >= e.from && l.num <= e.to && l.done.length < total).length;
      if (hecho && faltan && !window.confirm(`${faltan === 1 ? "Falta 1 lección" : `Faltan ${faltan} lecciones`} por completar antes de la Evaluación ${e.num}. ¿Marcarla como aplicada de todos modos?`)) return;
      void enviar(async () => setC(await marcarEvaluacion(c.id, e.num, hecho, fecha || c.today)));
    };
    const evaluacion = (e: Evaluacion, id: string) => e.on ? (
      <div className="controles arriba"><p className="detalle">Aplicada el {fechaLarga(e.on)}{e.by ? `. La marcó ${e.by}` : ""}.</p>{c.active && <button type="button" className="pill" disabled={enviando} onClick={() => evaluar(e, false)}>Quitar la marca</button>}</div>
    ) : c.active ? (
      <div className="controles arriba">
        <div className="control"><label htmlFor={id}>¿Qué día se aplicó?</label><input id={id} type="date" className="pill campo" max={c.today} value={fecha} onChange={(x) => { setFecha(x.target.value || c.today); setError(""); }} /></div>
        <button type="button" className="pill save abajo-alinea" disabled={enviando} onClick={() => evaluar(e, true)}>Marcar como aplicada</button>
      </div>
    ) : null;
    const t = c.track;
    const toca = c.evaluations.find((e) => e.num === t.due?.num);
    const sigue = c.modules.flatMap((m) => m.lessons).find((l) => l.num === t.current?.num);
    const m = c.modules.find((x) => x.num === modulo) ?? c.modules[0];
    return (
      <>
        <button className="pill" onClick={() => { setC(null); setError(""); void cargar(); }}>{unica ? "Volver" : `Volver a las clases de ${c.level}`}</button>
        <section className="tarjeta">
          <div className="cabeza-tarjeta"><div><p className="codigo">Curriculum Progress Tracker</p><h2 className="titulo-tracker">{nivelDe(c)}</h2></div>
            <button className="pill" onClick={() => { setHoja(true); window.scrollTo(0, 0); }}>Hoja de progreso</button></div>
          <LaClase c={c} hora={horaDe(c.id)} />
          <div className="arriba"><Barra a={t} /></div>
          <div className="tres-cifras cuatro">
            <div><div className="numero">{parte(t.phases_done, t.phases)}%</div>del nivel</div>
            <div><div className="numero">{t.complete}<small> de {t.lessons}</small></div>lecciones completas</div>
            <div><div className="numero">{t.evals_done}<small> de {t.evals}</small></div>evaluaciones aplicadas</div>
            <div><div className="numero">{parte(t.before + t.complete, t.total)}%</div>de los cuatro niveles</div>
          </div>
        </section>
        {error && <p role="alert" className="alerta">{error}</p>}
        {toca && <section className="tarjeta toca-evaluar"><div className="cabeza-tarjeta"><div><p className="codigo">Toca evaluar</p><h3>Evaluación {toca.num}: {susLecciones(toca).toLowerCase()}</h3></div><span className="estado">Pendiente</span></div>{evaluacion(toca, "fecha-toca")}</section>}
        {sigue ? (
          <section className="tarjeta"><div className="cabeza-tarjeta"><div><p className="codigo">{sigue.done.length ? "Van por aquí" : "Lo que sigue"}</p><h3>Lección {dosCifras(sigue.num)}: {sigue.title}</h3></div><span className="estado">{sigue.done.length} de {total} fases</span></div>{fases(sigue)}</section>
        ) : !toca && <section className="tarjeta"><h3>¡Nivel completo!</h3><p>Terminaron las {t.lessons} lecciones y las {t.evals} evaluaciones{t.last_on ? ` el ${fechaLarga(t.last_on)}` : ""}.</p></section>}
        <section className="tarjeta">
          <h3>Todas las lecciones</h3>
          <div className="arriba"><Pestanas nombre="Módulo" actual={String(m.num)} elegir={(x) => { setModulo(Number(x)); setAbierta(null); }} lista={c.modules.map((x) => ({ valor: String(x.num), texto: `Módulo ${[c.cefr, x.num].filter(Boolean).join(".")} · ${x.lessons.filter((l) => l.done.length >= total).length}/${x.lessons.length}` }))} /></div>
          <p className="modulo-nombre">{m.name}</p>
          {m.lessons.map((l) => {
            const fin = terminada(l, total);
            const e = c.evaluations.find((x) => x.to === l.num);
            const clave = `evaluacion-${e?.num}`;
            const pendiente = !!e && !e.on && m.lessons.every((x) => x.num < e.from || x.num > e.to || x.done.length >= total);
            return (
              <Fragment key={l.id}>
              <div className="leccion">
                <button type="button" className="leccion-fila" aria-expanded={abierta === l.id} onClick={() => setAbierta(abierta === l.id ? null : l.id)}>
                  <span className={`leccion-num${fin ? " hecha" : l.done.length ? " va" : ""}`}>{fin ? "✓" : dosCifras(l.num)}</span>
                  <span className="crece linea-texto"><span className="nombre">{fin ? `${dosCifras(l.num)}. ` : ""}{l.title}</span><span className="codigo">{fin ? `Completa, ${fechaLarga(fin)}` : l.done.length ? `${l.done.length} de ${total} fases` : "Por dar"}</span></span>
                  <span className="puntos" aria-hidden="true">{c.phases.map((f) => <i key={f.num} className={l.done.some((d) => d.phase === f.num) ? "hecha" : undefined} />)}</span>
                </button>
                {abierta === l.id && <div className="leccion-dentro">{fases(l)}</div>}
              </div>
              {e && (
                <div className={`evaluacion${e.on ? " hecha" : pendiente ? " pendiente" : ""}`}>
                  <button type="button" className="leccion-fila" aria-expanded={abierta === clave} onClick={() => setAbierta(abierta === clave ? null : clave)}>
                    <span className="leccion-num">{e.on ? "✓" : `E${e.num}`}</span>
                    <span className="crece linea-texto"><span className="nombre">Evaluación {e.num}</span><span className="codigo">{susLecciones(e)}</span></span>
                    <span className="evaluacion-estado">{e.on ? `Aplicada, ${corta(e.on)}` : pendiente ? "Toca evaluar" : "Por aplicar"}</span>
                  </button>
                  {abierta === clave && <div className="leccion-dentro">{evaluacion(e, `fecha-${clave}`)}</div>}
                </div>
              )}
              </Fragment>
            );
          })}
        </section>
      </>
    );
  }

  if (errorCarga && !lista) return <NoCargo error={errorCarga} repetir={() => void cargar()} />;
  if (!lista) return <p role="status" className="cargando">Cargando el progreso…</p>;
  // La administración ve los cuatro; un maestro, solo los de sus clases.
  const suyos = TRACKERS.filter((x) => esAdmin || lista.some((y) => y.cefr === x.cefr));
  const tracker = TRACKERS.find((x) => x.cefr === nivel);
  if (!tracker) return (
    <>
      {error && <p role="alert" className="alerta">{error}</p>}
      <div className="trackers">
        {suyos.map((x) => {
          const clases = lista.filter((y) => y.cefr === x.cefr);
          return (
            <button key={x.cefr} type="button" className="tracker" aria-label={`${x.cefr} ${x.nombre}, Curriculum Progress Tracker`} disabled={enviando} onClick={() => { setError(""); if (!esAdmin && clases.length === 1) abrir(clases[0].id); else { setNivel(x.cefr); window.scrollTo(0, 0); } }}>
              <span className="tracker-nivel" aria-hidden="true">{x.cefr}</span>
              <span><span className="tracker-nombre">{x.nombre}</span><span className="tracker-texto">Curriculum Progress Tracker</span><span className="tracker-clases">{clases.length ? `${clases.length} ${clases.length === 1 ? "clase" : "clases"}` : "Sin clases ahora"}</span></span>
            </button>
          );
        })}
      </div>
      {!suyos.length && <section className="tarjeta"><p className="vacio centro">Todavía no tienes clases de inglés asignadas.</p></section>}
    </>
  );
  const visibles = lista.filter((x) => x.cefr === tracker.cefr);
  const escuelas = new Set(lista.map((x) => x.school_id)).size;
  return (
    <>
      <button className="pill" onClick={() => { setNivel(null); setError(""); }}>Volver a los trackers</button>
      <section className="tarjeta"><p className="codigo">Curriculum Progress Tracker</p><h2 className="titulo-tracker">{tracker.cefr} · {tracker.nombre}</h2><p className="detalle">3 módulos, 36 lecciones y 6 evaluaciones. Escoge la clase.</p></section>
      {error && <p role="alert" className="alerta">{error}</p>}
      <div className="fichas">
        {visibles.map((x) => (
          <section key={x.id} className="tarjeta" aria-label={`Clase ${x.code}`}>
            {escuelas > 1 && <p className="codigo">{x.school}</p>}
            <LaClase c={x} hora={horaDe(x.id)} />
            <div className="cifra-frase"><div className="numero">{parte(x.track.phases_done, x.track.phases)}%</div><p>{x.track.complete} de {x.track.lessons} lecciones completas<br />{x.track.evals_done} de {x.track.evals} evaluaciones aplicadas</p></div>
            <div className="arriba"><Barra a={x.track} /></div>
            {x.track.due && <p className="sigue aviso-evaluar"><b>Toca la Evaluación {x.track.due.num}</b> · {susLecciones(x.track.due).toLowerCase()}</p>}
            <p className="sigue">{x.track.current ? <><b>{x.track.current.done ? "Van por la" : "Sigue la"} {dosCifras(x.track.current.num)}:</b> {x.track.current.title}</> : <b>{x.track.due ? "Lecciones completas" : "¡Nivel completo!"}</b>}</p>
            <div className="pie-ficha"><span className="codigo">{x.track.last_on ? `Última marca: ${fechaLarga(x.track.last_on)}` : "Todavía no empieza"}</span><button className="pill nav" disabled={enviando} aria-label={`Abrir la clase ${x.code}`} onClick={() => abrir(x.id)}>Abrir</button></div>
          </section>
        ))}
      </div>
      {!visibles.length && <section className="tarjeta"><p className="vacio centro">Ahora no hay clases activas en este nivel. Cuando abras una en Clases, aparecerá aquí.</p></section>}
    </>
  );
}

function HojaProgreso({ c, hora, volver }: { c: Curriculo; hora: string; volver: () => void }) {
  const t = c.track;
  return (
    <Papel titulo={nivelDe(c)} debajo={`Curriculum Progress Tracker · ${c.school}`} archivo={`Progreso ${c.code}`} volver={volver}>
      <div className="quien-hoja"><Foto nombre={c.teacher ?? "?"} foto={c.teacher_photo} /><div><div className="nombre-hoja">Clase {c.code}</div><div>Maestro o maestra: {c.teacher ?? "Sin asignar"}</div></div></div>
      <dl className="ficha"><div><dt>Horario</dt><dd>{[c.slot, hora].filter(Boolean).join(" · ") || "Sin horario"}</dd></div><div><dt>Salón</dt><dd>{c.room ?? "Sin salón"}</dd></div><div><dt>Lecciones</dt><dd>{t.complete} de {t.lessons}</dd></div><div><dt>Evaluaciones</dt><dd>{t.evals_done} de {t.evals}</dd></div><div><dt>Avance del nivel</dt><dd>{parte(t.phases_done, t.phases)}%</dd></div></dl>
      {c.modules.map((m) => (
        <div key={m.num} className="hoja-modulo">
          <h3 className="titulo-hoja">Módulo {[c.cefr, m.num].filter(Boolean).join(".")}: {m.name}</h3>
          <table><thead><tr><th scope="col">N.º</th><th scope="col">Lección</th><th scope="col">Fases</th><th scope="col">Completada</th></tr></thead>
            <tbody>{m.lessons.map((l) => { const fin = terminada(l, c.phases.length); const e = c.evaluations.find((x) => x.to === l.num); return <Fragment key={l.id}><tr><td>{dosCifras(l.num)}</td><td>{l.title}</td><td>{l.done.length}/{c.phases.length}</td><td>{fin ? `${corta(fin)} ${fin.slice(0, 4)}` : ""}</td></tr>{e && <tr className="fila-evaluacion"><td>E{e.num}</td><td>Evaluación {e.num}: {susLecciones(e).toLowerCase()}</td><td></td><td>{e.on ? `${corta(e.on)} ${e.on.slice(0, 4)}` : ""}</td></tr>}</Fragment>; })}</tbody></table>
        </div>
      ))}
      <p className="hoja-pie">Impreso el {fechaLarga(c.today)}. Las fases son: {c.phases.map((f) => `${f.num}. ${f.name}`).join("; ")}.</p>
    </Papel>
  );
}
