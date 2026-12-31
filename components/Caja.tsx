"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { NoCargo, useEnvio } from "@/components/Piezas";
import { explicar } from "@/lib/asistencia";
import { concepto, guardarCuadre, pesos, verCaja, type Caja as Dia, type Recibo } from "@/lib/cobros";
import { diaYHora } from "@/lib/personal";

// El cuadre: lo que el sistema dice que entró en el día, contra el efectivo contado a mano.
export default function Caja({ escuela, hoy, verRecibo }: { escuela: string; hoy: string; verRecibo: (r: Recibo) => void }) {
  const [dia, setDia] = useState(hoy);
  const [caja, setCaja] = useState<Dia | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [contado, setContado] = useState("");
  const [nota, setNota] = useState("");
  const [mensaje, setMensaje] = useState("");
  const pedido = useRef(0);
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => {
    const numero = ++pedido.current;
    setErrorCarga("");
    try { const x = await verCaja(escuela, dia); if (numero === pedido.current) setCaja(x); } catch (e) { if (numero === pedido.current) setErrorCarga(explicar(e)); }
  }, [escuela, dia]);
  useEffect(() => { setCaja(null); setContado(""); setNota(""); setMensaje(""); setError(""); void cargar(); }, [cargar, setError]);

  const efectivo = caja?.totals[0].total ?? 0;
  const escrito = contado.trim() === "" ? null : Number(contado.replace(/,/g, ""));
  const valido = escrito !== null && Number.isFinite(escrito) && escrito >= 0;
  const diferencia = valido ? escrito - efectivo : 0;
  const frase = (d: number) => (d === 0 ? "Cuadra exacto." : d > 0 ? `Sobran ${pesos(d)}.` : `Faltan ${pesos(-d)}.`);

  const fila = (p: Recibo, devuelto = false) => (
    <div key={p.id} className="row">
      <div className="periodo"><div className="nombre">{p.student}</div><div className="codigo">{[p.code, p.method, p.lines.map(concepto).join(", ")].join(" · ")}{p.voided_on && <b className="sin-fotos">{devuelto ? "Anulado este día" : "Anulado"}</b>}</div></div>
      <span className={`monto${p.voided_on && !devuelto ? " tachado" : ""}`}>{pesos(devuelto ? -p.total : p.total)}</span>
      <button className="pill ver" aria-label={`Ver recibo ${p.code}`} onClick={() => verRecibo(p)}>Ver recibo</button>
    </div>
  );

  return (
    <>
      <div className="controles arriba"><div className="control fecha-caja"><label htmlFor="dia-caja">Día</label><input id="dia-caja" type="date" className="pill campo" max={hoy} value={dia} onChange={(e) => { if (e.target.value) setDia(e.target.value); }} /></div></div>
      {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
      {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
      {!caja && !errorCarga && <p role="status" className="cargando">Sumando los pagos…</p>}
      {caja && (
        <>
          <section className="tarjeta" aria-label="Totales del día">
            <h2>Entraron {pesos(caja.totals.reduce((s, t) => s + t.total, 0))}</h2>
            <dl className="rejilla datos cuatro">{caja.totals.map((t) => <div key={t.method}><dt>{t.method}</dt><dd>{pesos(t.total)}</dd></div>)}</dl>
            <div className="turno">
              <h3>Contar el efectivo</h3>
              <p>{efectivo < 0 ? `Hoy se devolvió más efectivo del que entró: ${pesos(-efectivo)}.` : `En la caja debe haber ${pesos(efectivo)} de este día.`}</p>
              {caja.count && <p className="recado">Último conteo: {pesos(caja.count.counted)}. {frase(caja.count.counted - caja.count.expected)} {caja.count.note ? `${caja.count.note}. ` : ""}{caja.count.expected !== efectivo ? "Después hubo más movimientos: cuenta otra vez. " : ""}Lo guardó {caja.count.by}, {diaYHora(caja.count.at)}</p>}
              {efectivo >= 0 && (
                <>
                  <div className="controles arriba">
                    <div className="control"><label htmlFor="contado">Efectivo contado</label><input id="contado" inputMode="decimal" className="pill campo" placeholder="RD$" value={contado} onChange={(e) => { setContado(e.target.value); setError(""); setMensaje(""); }} /></div>
                    {valido && diferencia !== 0 && <div className="control ancho"><label htmlFor="nota-caja">¿Por qué hay diferencia?</label><input id="nota-caja" className="pill campo" maxLength={300} value={nota} onChange={(e) => { setNota(e.target.value); setError(""); }} /></div>}
                    <button className="pill nav" disabled={!valido || enviando} onClick={() => void enviar(async () => {
                      try { await guardarCuadre(escuela, dia, efectivo, escrito!, diferencia ? nota : ""); } catch (e) { if (e instanceof Error && e.message.includes("TOTAL_CHANGED")) await cargar(); throw e; }
                      setContado(""); setNota(""); await cargar(); setMensaje("Cuadre guardado.");
                    })}>{enviando ? "Guardando…" : "Guardar cuadre"}</button>
                  </div>
                  {contado.trim() !== "" && <p role="status" className="fuerte frase-caja">{valido ? frase(diferencia) : "Escribe solo números."}</p>}
                </>
              )}
              {error && <p role="alert" className="alerta">{error}</p>}
            </div>
          </section>
          <section className="tarjeta lista" aria-label="Pagos del día">
            {caja.payments.map((p) => fila(p))}
            {caja.returned.map((p) => fila(p, true))}
            {!caja.payments.length && !caja.returned.length && <p className="vacio centro">No hubo pagos este día.</p>}
          </section>
        </>
      )}
    </>
  );
}
