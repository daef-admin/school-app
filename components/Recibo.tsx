"use client";

import { useState } from "react";
import { Texto, useEnvio } from "@/components/Piezas";
import { fechaLarga } from "@/lib/asistencia";
import { abrirArchivo } from "@/lib/fotos";
import { anular, concepto, nombreMes, pesos, porBanco, type Recibo as Pago } from "@/lib/cobros";
import { diaYHora } from "@/lib/personal";

// El recibo, para imprimir o guardar. Un pago equivocado se anula aquí, con su motivo: nunca se borra.
export default function Recibo({ pago, volver, cambio }: { pago: Pago; volver: () => void; cambio: (p: Pago) => void | Promise<void> }) {
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();

  function imprimir() {
    const antes = document.title;
    document.title = `Recibo ${pago.code} ${pago.student}`;
    window.print();
    document.title = antes;
  }

  return (
    <>
      <div className="no-imprimir">
        <button className="pill" disabled={enviando} onClick={volver}>Volver</button>
        <div className="botones izquierda">
          <button className="pill save" onClick={imprimir}>Imprimir o guardar PDF</button>
          {pago.voucher && <button className="pill alto" onClick={() => { setError(""); abrirArchivo(pago.voucher!).catch(() => setError("No se pudo abrir el comprobante. Vuelve a intentarlo.")); }}>Ver comprobante</button>}
          {!pago.voided_on && !anulando && <button className="pill alto" onClick={() => setAnulando(true)}>Anular este pago</button>}
        </div>
        {error && !anulando && <p role="alert" className="alerta">{error}</p>}
        {anulando && (
          <section className="tarjeta">
            <h3>Anular el recibo {pago.code}</h3>
            <p className="detalle">Lo que se pagó vuelve a quedar pendiente. El recibo se conserva, marcado como anulado.{pago.method === "Efectivo" ? ` Si devuelves los ${pesos(pago.total)}, salen de la caja de hoy.` : ""}</p>
            <Texto id="motivo-anular" titulo="Motivo" valor={motivo} cambiar={(x) => { setMotivo(x); setError(""); }} />
            {error && <p role="alert" className="alerta">{error}</p>}
            <div className="fila-pills arriba">
              <button className="pill alto baja" disabled={enviando} onClick={() => void enviar(async () => { await cambio(await anular(pago.id, motivo)); setAnulando(false); setMotivo(""); })}>{enviando ? "Anulando…" : "Anular pago"}</button>
              <button className="pill alto" onClick={() => { setAnulando(false); setError(""); }}>Cancelar</button>
            </div>
          </section>
        )}
      </div>
      <article className="hoja" aria-label={`Recibo ${pago.code}`}>
        <div className="hoja-banda"><img src="/logo.png" alt="Liahona Academy" /><div><h2>Recibo de Pago</h2><p>{pago.school} · {pago.code}</p></div></div>
        <div className="hoja-cuerpo">
          {pago.voided_on && <p className="anulado"><b>Anulado</b> el {fechaLarga(pago.voided_on)} por {pago.voided_by}. {pago.void_reason}</p>}
          <dl className="ficha">
            <div><dt>Estudiante</dt><dd>{pago.student}</dd></div>
            <div><dt>Código</dt><dd>{pago.student_code}</dd></div>
            <div><dt>Forma de pago</dt><dd>{pago.method}{pago.reference ? `, ${pago.reference}` : ""}</dd></div>
            <div><dt>{porBanco(pago.method) ? "Fecha del banco" : "Fecha"}</dt><dd>{fechaLarga(pago.paid_on)}</dd></div>
          </dl>
          <table>
            <thead><tr><th scope="col">Concepto</th><th scope="col" className="num">Monto</th></tr></thead>
            <tbody>
              {pago.lines.map((l) => [
                <tr key={l.month ?? "i"}><td>{concepto(l)}</td><td className="num">{pesos(l.amount)}</td></tr>,
                l.late_fee > 0 && l.month && <tr key={`${l.month}m`}><td>Mora de {nombreMes(l.month)}</td><td className="num">{pesos(l.late_fee)}</td></tr>,
              ])}
            </tbody>
            <tfoot><tr><th scope="row">Total</th><td className="num total-recibo">{pesos(pago.total)}</td></tr></tfoot>
          </table>
          <p className="hoja-pie">Conserva este recibo. Lo recibió {pago.by}, {diaYHora(pago.at)}</p>
        </div>
      </article>
    </>
  );
}
