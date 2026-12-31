"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Guardando from "@/components/Guardando";
import { NoCargo, useEnvio } from "@/components/Piezas";
import { explicar, fechaLarga, rangoFechas } from "@/lib/asistencia";
import { concepto, guardarCierre, pesos, verCierre, verCierres, verPorCerrar, type Cierre as Hoja, type ListaCierres, type PorCerrar, type Recibo } from "@/lib/cobros";
import { diaYHora } from "@/lib/personal";

const frase = (d: number) => (d === 0 ? "Cuadra exacto." : d > 0 ? `Sobran ${pesos(d)}.` : `Faltan ${pesos(-d)}.`);
const partes = (c: PorCerrar): [string, number][] => [["Inscripciones", c.enrollment], ["Mensualidades", c.monthly], ["Mora", c.late]];

// El cierre: de un día a otro, lo que todavía no se ha entregado. La base se encarga de que ningún pago entre en dos cierres.
export default function Cierre({ escuela }: { escuela: string }) {
  const [lista, setLista] = useState<ListaCierres | null>(null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [datos, setDatos] = useState<PorCerrar | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [entrega, setEntrega] = useState("");
  const [recibe, setRecibe] = useState("");
  const [nota, setNota] = useState("");
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const pedido = useRef(0);
  const { enviando, error, setError, enviar } = useEnvio();

  const empezar = useCallback(async () => {
    setErrorCarga("");
    try {
      const l = await verCierres(escuela);
      setLista(l); setDesde(l.first_open ?? l.today); setHasta(l.today); setEntrega(""); setNota("");
    } catch (e) { setErrorCarga(explicar(e)); }
  }, [escuela]);
  useEffect(() => { void empezar(); }, [empezar]);

  const sumar = useCallback(async () => {
    const numero = ++pedido.current;
    setDatos(null);
    if (!desde || !hasta || hasta < desde) return;
    try { const d = await verPorCerrar(escuela, desde, hasta); if (numero === pedido.current) setDatos(d); } catch (e) { if (numero === pedido.current) setErrorCarga(explicar(e)); }
  }, [escuela, desde, hasta]);
  useEffect(() => { void sumar(); }, [sumar, lista]);

  if (hoja) return <HojaCierre c={hoja} volver={() => setHoja(null)} />;
  if (!lista) return errorCarga ? <NoCargo error={errorCarga} repetir={() => void empezar()} /> : <p role="status" className="cargando">Cargando los cierres…</p>;

  const efectivo = datos?.methods[0].total ?? 0;
  const escrito = entrega.trim() === "" ? null : Number(entrega.replace(/[,\s]|RD\$/gi, ""));
  const valido = escrito !== null && Number.isFinite(escrito) && escrito >= 0;
  const diferencia = valido ? escrito - efectivo : 0;
  const hay = !!datos && datos.payments.length + datos.returned.length + datos.voided.length > 0;
  const quedaAntes = lista.first_open !== null && lista.first_open < desde;

  const guardar = () => {
    if (!datos) return;
    if (!valido) return setError("Escribe el efectivo que se entrega.");
    void enviar(async () => {
      try {
        const c = await guardarCierre(escuela, desde, hasta, datos.total, efectivo, escrito!, diferencia ? nota : "", recibe);
        setRecibe(""); setHoja(c); await empezar();
      } catch (e) { if (e instanceof Error && e.message.includes("TOTAL_CHANGED")) await sumar(); throw e; }
    });
  };

  return (
    <>
      <div className="controles arriba">
        <div className="control fecha-caja"><label htmlFor="cierre-desde">Desde</label><input id="cierre-desde" type="date" className="pill campo" max={lista.today} value={desde} onChange={(e) => { if (e.target.value) { setDesde(e.target.value); setError(""); } }} /></div>
        <div className="control fecha-caja"><label htmlFor="cierre-hasta">Hasta</label><input id="cierre-hasta" type="date" className="pill campo" max={lista.today} value={hasta} onChange={(e) => { if (e.target.value) { setHasta(e.target.value); setError(""); } }} /></div>
      </div>
      {errorCarga && <NoCargo error={errorCarga} repetir={() => { setErrorCarga(""); void sumar(); }} />}
      {hasta < desde && <p role="alert" className="alerta">La fecha final no puede ser antes de la inicial.</p>}
      {quedaAntes && <p className="alerta">Hay pagos sin cerrar desde el {fechaLarga(lista.first_open!)}. Este cierre no los incluye.</p>}
      {!datos && !errorCarga && hasta >= desde && <p role="status" className="cargando">Sumando los pagos…</p>}
      {datos && !hay && <section className="tarjeta vacia"><h2>No hay nada por cerrar en esas fechas</h2><p>{datos.already ? "Esos pagos ya están en un cierre guardado." : "No hubo pagos esos días."}</p></section>}
      {datos && hay && (
        <section className="tarjeta" aria-label="Cierre por guardar">
          <h2>Por cerrar: {pesos(datos.total)}</h2>
          <p>{rangoFechas(desde, hasta).replace(/^./, (x) => x.toUpperCase())}. {datos.payments.length === 1 ? "1 pago" : `${datos.payments.length} pagos`}{datos.already ? `. Otros ${datos.already} de esas fechas ya estaban cerrados` : ""}.</p>
          <dl className="rejilla datos cuatro">{datos.methods.map((t) => <div key={t.method}><dt>{t.method}</dt><dd>{pesos(t.total)}</dd></div>)}</dl>
          <dl className="rejilla datos cuatro">{partes(datos).map(([t, n]) => <div key={t}><dt>{t}</dt><dd>{pesos(n)}</dd>{t === "Mensualidades" && datos.ahead !== 0 && <div className="codigo">{pesos(datos.ahead)} son adelantos</div>}</div>)}</dl>
          {datos.returned.length > 0 && <p className="vacio">Ya se restaron {pesos(datos.returned.reduce((s, p) => s + p.total, 0))} de pagos anteriores que se anularon.</p>}
          <div className="turno">
            <h3>Entregar el efectivo</h3>
            <p>{efectivo < 0 ? `Se devolvió más efectivo del que entró: ${pesos(-efectivo)}. Escribe 0 y explica.` : `Deben entregarse ${pesos(efectivo)}. Lo que entró por el banco ya está en la cuenta.`}</p>
            <div className="controles arriba">
              <div className="control"><label htmlFor="entrega">Efectivo que se entrega</label><input id="entrega" inputMode="decimal" className="pill campo" placeholder="RD$" value={entrega} onChange={(e) => { setEntrega(e.target.value); setError(""); }} /></div>
              <div className="control ancho"><label htmlFor="recibe">¿Quién lo recibe?</label><select id="recibe" className="pill campo" value={recibe} onChange={(e) => { setRecibe(e.target.value); setError(""); }}>
                <option value="">Escoge</option>{lista.receivers.map((p) => <option key={p.id} value={p.id}>{[p.name, p.job].filter(Boolean).join(", ")}</option>)}</select></div>
            </div>
            {entrega.trim() !== "" && <p role="status" className="fuerte frase-caja">{valido ? frase(diferencia) : "Escribe solo números."}</p>}
            {valido && diferencia !== 0 && <div className="columna arriba"><label htmlFor="nota-cierre">¿Por qué hay diferencia?</label><input id="nota-cierre" className="pill campo" maxLength={300} value={nota} onChange={(e) => { setNota(e.target.value); setError(""); }} /></div>}
            {!lista.receivers.length && <p className="recado">Todavía no hay nadie en la lista. En Empleados, ponle acceso de Administración a quien puede recibir el efectivo.</p>}
            {error && <p role="alert" className="alerta">{error}</p>}
            <div className="botones derecha"><button className="pill save" disabled={enviando} onClick={guardar}>Guardar cierre</button></div>
          </div>
        </section>
      )}
      <section className="tarjeta" aria-label="Cierres guardados">
        <h3>Cierres guardados</h3>
        {lista.saved.map((k) => (
          <div key={k.id} className="row">
            <div className="periodo"><div className="nombre">{rangoFechas(k.from, k.to).replace(/^./, (x) => x.toUpperCase())}</div><div className="codigo">{k.code} · Entregó {k.delivered_by} · Recibió {k.received_by}</div></div>
            <span className="monto">{pesos(k.total)}</span>
            <button className="pill ver" aria-label={`Ver cierre ${k.code}`} onClick={() => void enviar(async () => setHoja(await verCierre(k.id)))}>Ver cierre</button>
          </div>
        ))}
        {!lista.saved.length && <p className="vacio">Todavía no hay cierres.</p>}
      </section>
      {enviando && <Guardando />}
    </>
  );
}

function HojaCierre({ c, volver }: { c: Hoja; volver: () => void }) {
  function imprimir() {
    const antes = document.title;
    document.title = `Cierre ${c.code} ${c.from}${c.from === c.to ? "" : ` a ${c.to}`}`;
    window.print();
    document.title = antes;
  }
  const filas = (ps: Recibo[], signo: number, marca = "") => ps.map((p) => (
    <tr key={`${p.id}${marca}`}><td className="recibo-codigo">{p.code}</td><td>{p.student}<div className="apunte">{p.lines.map(concepto).join(", ")}{marca && `. ${marca}: ${p.void_reason}`}</div></td><td>{p.method}</td><td className={`num${signo ? "" : " tachado"}`}>{pesos(p.total * (signo || 1))}</td></tr>
  ));
  return (
    <>
      <div className="no-imprimir"><button className="pill" onClick={volver}>Volver a los cierres</button><div className="botones izquierda"><button className="pill save" onClick={imprimir}>Imprimir o guardar PDF</button></div></div>
      <article className="hoja" aria-label={`Cierre ${c.code}`}>
        <div className="hoja-banda"><img src="/logo.png" alt="Liahona Academy" /><div><h2>Cierre de Caja</h2><p>{c.school} · {c.code} · {rangoFechas(c.from, c.to).replace(/^./, (x) => x.toUpperCase())}</p></div></div>
        <div className="hoja-cuerpo">
          <p className="frase sin-arriba">Entraron <b>{pesos(c.total)}</b> en total.</p>
          <div className="dos-tablas">
            <table><thead><tr><th scope="col">Forma de pago</th><th scope="col" className="num">Monto</th></tr></thead><tbody>{c.methods.map((t) => <tr key={t.method}><td>{t.method}</td><td className="num">{pesos(t.total)}</td></tr>)}</tbody></table>
            <table><thead><tr><th scope="col">Concepto</th><th scope="col" className="num">Monto</th></tr></thead><tbody>{partes(c).map(([t, n]) => <tr key={t}><td>{t}{t === "Mensualidades" && c.ahead !== 0 && <span className="apunte"> ({pesos(c.ahead)} adelantado)</span>}</td><td className="num">{pesos(n)}</td></tr>)}</tbody></table>
          </div>
          <div className="entregado"><div><div className="apunte">Efectivo entregado</div><b>{pesos(c.cash_delivered)}</b></div><p>{frase(c.cash_delivered - c.cash_expected)}{c.note ? ` ${c.note}` : ""}</p></div>
          <table>
            <thead><tr><th scope="col">Recibo</th><th scope="col">Estudiante</th><th scope="col">Forma</th><th scope="col" className="num">Monto</th></tr></thead>
            <tbody>{filas(c.payments, 1)}{filas(c.returned, -1, "Anulado después de cerrar")}{filas(c.voided, 0, "Anulado")}</tbody>
          </table>
          <p className="apunte deben">Ese día, los estudiantes debían {pesos(c.owed)}.</p>
          <div className="firmas"><div>{c.delivered_by}<span>Entrega</span></div><div>{c.received_by}<span>Recibe</span></div></div>
          <p className="hoja-pie">Guardado el {diaYHora(c.at)}</p>
        </div>
      </article>
    </>
  );
}
