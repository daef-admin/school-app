"use client";

import { useEffect, useRef, useState } from "react";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { Campos, opciones, Pestanas, Texto, useEnvio } from "@/components/Piezas";
import Recibo from "@/components/Recibo";
import { explicar, fechaLarga, sumarDias } from "@/lib/asistencia";
import {
  cobrar, concepto, FORMAS, noCobrar, nombreMes, pesos, porBanco, seFue, suma, sumarMeses, verCuenta,
  type Cargo, type Cuenta, type Recibo as Pago, type Tarifa,
} from "@/lib/cobros";

const MOTIVOS = ["Cambio de horario", "Económico", "Se mudó", "Salud", "No regresó", "Otro"];

// La cuenta de un estudiante: lo que debe, cobrarle y sus recibos.
export default function CuentaEstudiante({ inicial, tarifa, volver, cambio }: { inicial: Cuenta; tarifa: Tarifa | null; volver: () => void; cambio: () => void }) {
  const [c, setC] = useState(inicial);
  const actuales = c.charges.filter((x) => !x.old);
  const viejos = c.charges.filter((x) => x.old);
  const toca = actuales.filter((x) => x.due).length;
  const [n, setN] = useState(toca);                       // cuántos paga, siempre desde el más viejo
  const [conViejos, setConViejos] = useState<string[]>([]);
  const [forma, setForma] = useState("Efectivo");
  const [fecha, setFecha] = useState(inicial.today);
  const [referencia, setReferencia] = useState("");
  const [abierto, setAbierto] = useState<"perdonar" | "salida" | null>(null);
  const [v, setV] = useState<Record<string, string>>({});
  const [recibo, setRecibo] = useState<Pago | null>(null);
  const [mensaje, setMensaje] = useState("");
  const [calculando, setCalculando] = useState(false);
  const pago = useRef(crypto.randomUUID());
  const { enviando, error, setError, enviar } = useEnvio();

  const dia = porBanco(forma) ? fecha : c.today;
  const diaVisto = useRef(inicial.today);
  // Con otra fecha del banco puede cambiar la mora: el total se vuelve a pedir.
  useEffect(() => {
    if (diaVisto.current === dia) return;
    let vigente = true;
    setCalculando(true);
    verCuenta(c.id, dia).then((x) => { if (vigente && x) { diaVisto.current = dia; setC(x); setCalculando(false); } })
      .catch((e) => { if (vigente) setError(explicar(e)); });
    return () => { vigente = false; };
  }, [c.id, dia, setError]);

  const clave = (x: Cargo) => `${x.stay}${x.month ?? ""}`;
  const elegidos = [...viejos.filter((x) => conViejos.includes(clave(x))), ...actuales.slice(0, n)];
  const total = suma(elegidos);
  const proximo = n >= toca ? actuales[n] : undefined;
  const poner = (k: string, x: string) => { setV((y) => ({ ...y, [k]: x })); setError(""); };

  async function releer(texto = "") {
    const x = await verCuenta(c.id);
    if (!x) return;
    diaVisto.current = x.today;
    setC(x); setN(x.charges.filter((y) => !y.old && y.due).length); setConViejos([]); setForma("Efectivo"); setFecha(x.today); setReferencia(""); setAbierto(null); setV({});
    setMensaje(texto);
    cambio();
  }
  const pagar = () => void enviar(async () => {
    setMensaje("");
    try {
      const r = await cobrar(pago.current, c.id, elegidos, forma, dia, porBanco(forma) || forma === "Tarjeta" ? referencia : "");
      pago.current = crypto.randomUUID();
      setRecibo(r);
      await releer();
    } catch (e) {
      if (e instanceof Error && e.message.includes("TOTAL_CHANGED")) await releer();
      throw e;
    }
  });

  if (recibo) return <Recibo pago={recibo} volver={() => setRecibo(null)} cambio={(p) => { setRecibo(p); void releer(); }} />;

  const fila = (x: Cargo, marcado: boolean, tocar: () => void) => (
    <label key={clave(x)} className="row marca">
      <input type="checkbox" checked={marcado} onChange={tocar} />
      <span className="crece linea-texto"><span className="nombre">{concepto(x)}</span>
        <span className="codigo">{!x.month ? "Se paga una vez, al entrar" : x.late_fee > 0 ? `${pesos(x.amount)} más ${pesos(x.late_fee)} de mora` : x.due ? (x.overdue ? "Atrasado, sin mora" : "Sin mora") : "Adelanto"}</span></span>
      <span className="monto">{pesos(x.amount + x.late_fee)}</span>
    </label>
  );
  const contacto = c.guardian ? [c.guardian.name, c.guardian.phone].filter(Boolean).join(", ") : c.phone;
  const base = c.since && c.since > c.today ? c.since : `${c.today.slice(0, 7)}-01`;
  const meses: { valor: string; texto: string }[] = [];
  if (c.since) {
    for (let m = base; m >= c.since; m = sumarMeses(m, -1)) meses.push({ valor: m, texto: nombreMes(m) });
    meses.push({ valor: sumarMeses(c.since, -1), texto: "Nunca empezó: no debe nada" });
  }

  return (
    <>
      <button className="pill" onClick={volver}>Volver a Cobros</button>
      {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
      <section className="tarjeta">
        <div className="cabeza">
          <Foto nombre={c.name} foto={c.photo} clase={`foto grande${c.active ? "" : " fuera"}`} />
          <div className="cabeza-texto"><h2>{c.name}</h2><p>{c.active ? c.classes.join(" y ") || "Todavía sin clase" : "Ya no estudia aquí"}</p><p className="codigo">{[c.code, c.school, contacto].filter(Boolean).join(" · ")}</p></div>
          {c.active && abierto !== "salida" && <button className="pill" onClick={() => { setAbierto("salida"); setError(""); setV({ ultimo: base, motivo: "" }); }}>Dejó la academia</button>}
        </div>

        {abierto === "salida" ? (
          <div className="turno">
            <h3>{c.name.split(" ")[0]} dejó la academia</h3>
            <p>Sale de sus clases y deja de sumar meses. Si quedó debiendo algo, se conserva. Si regresa, conserva su código y paga la inscripción otra vez.</p>
            <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "ultimo", texto: "Último mes que debe pagar", opciones: meses }, { clave: "motivo", texto: "Motivo", opciones: [{ valor: "", texto: "Escoge" }, ...opciones(MOTIVOS)] }]} /></div>
            {error && <p role="alert" className="alerta">{error}</p>}
            <div className="fila-pills arriba"><button className="pill alto baja" onClick={() => void enviar(async () => { await seFue(c.id, v.ultimo, v.motivo); await releer("Quedó registrado que dejó la academia."); })}>Registrar salida</button>
              <button className="pill alto" onClick={() => { setAbierto(null); setError(""); }}>Cancelar</button></div>
          </div>
        ) : (
          <>
            {viejos.length > 0 && (
              <div className="turno">
                <h3>Quedó debiendo {pesos(suma(viejos))} de antes</h3>
                <p>La administración decide si se cobra. Marca lo que va a pagar.</p>
                <div className="cargos">{viejos.map((x) => fila(x, conViejos.includes(clave(x)), () => { setConViejos((q) => (q.includes(clave(x)) ? q.filter((k) => k !== clave(x)) : [...q, clave(x)])); setError(""); }))}</div>
                {abierto === "perdonar" ? (
                  <>
                    <Texto id="motivo-deuda" titulo="¿Por qué no se va a cobrar?" valor={v.motivo ?? ""} cambiar={(x) => poner("motivo", x)} />
                    {error && <p role="alert" className="alerta">{error}</p>}
                    <div className="fila-pills arriba"><button className="pill alto baja" onClick={() => void enviar(async () => { const t = suma((await verCuenta(c.id))!.charges.filter((x) => x.old)); await noCobrar(c.id, v.motivo ?? "", t); await releer(`Los ${pesos(t)} de antes no se cobrarán.`); })}>No cobrar los {pesos(suma(viejos))}</button>
                      <button className="pill alto" onClick={() => { setAbierto(null); setError(""); }}>Cancelar</button></div>
                  </>
                ) : <div className="fila-pills arriba"><button className="pill" onClick={() => { setAbierto("perdonar"); setError(""); setV({ motivo: "" }); }}>No cobrar esta deuda</button></div>}
              </div>
            )}

            {abierto !== "perdonar" && (actuales.length > 0 || elegidos.length > 0) && (
              <div className="turno">
                {actuales.length > 0 && <h3>{toca ? `Le toca pagar ${pesos(suma(actuales.slice(0, toca)))}` : "Está al día"}</h3>}
                {actuales.length > 0 && tarifa && <p>Se paga del 1 al {tarifa.late_day - 1}. Desde el {tarifa.late_day} se suman {pesos(tarifa.late_fee)} de mora.</p>}
                {actuales.length > 0 && Math.max(toca, n) > 0 && <div className="cargos">{actuales.slice(0, Math.max(toca, n)).map((x, i) => fila(x, i < n, () => { setN(i < n ? i : i + 1); setError(""); }))}</div>}
                {proximo && <div className="fila-pills arriba"><button className="pill" onClick={() => { setN(n + 1); setError(""); }}>Adelantar {nombreMes(proximo.month!)}</button></div>}
                {elegidos.length > 0 && (
                  <>
                    <div className="arriba"><div className="etiqueta forma">Forma de pago</div><Pestanas nombre="Forma de pago" lista={opciones(FORMAS)} actual={forma} elegir={(x) => { setForma(x); setError(""); }} /></div>
                    {forma !== "Efectivo" && (
                      <div className="controles arriba">
                        {porBanco(forma) && <div className="control"><label htmlFor="fecha-banco">Fecha del banco</label><input id="fecha-banco" type="date" className="pill campo" min={sumarDias(c.today, -31)} max={c.today} value={fecha} onChange={(e) => { if (e.target.value) { setFecha(e.target.value); setError(""); } }} /></div>}
                        <div className="control ancho"><label htmlFor="referencia">Número de referencia (opcional)</label><input id="referencia" className="pill campo" maxLength={60} value={referencia} onChange={(e) => setReferencia(e.target.value)} /></div>
                      </div>
                    )}
                    <div className="cobro"><div><div className="etiqueta">Total</div><div className="total-cobro" aria-live="polite">{calculando ? "…" : pesos(total)}</div></div>
                      <button className="pill save" disabled={calculando || enviando} onClick={pagar}>Cobrar {calculando ? "" : pesos(total)}</button></div>
                  </>
                )}
                {error && <p role="alert" className="alerta">{error}</p>}
              </div>
            )}
            {!actuales.length && !viejos.length && <p className="vacio">{c.active ? (tarifa ? "Tiene pagados todos los meses que se pueden adelantar." : "Esta escuela todavía no tiene su costo.") : `No debe nada.${c.left?.reason ? ` Se fue por: ${c.left.reason}.` : ""}`}</p>}
          </>
        )}
      </section>

      <section className="tarjeta" aria-label="Pagos">
        <h3>Pagos</h3>
        {c.payments.map((p) => (
          <div key={p.id} className="row">
            <div className="periodo"><div className="nombre">{p.lines.map(concepto).join(", ")}</div><div className="codigo">{[p.code, fechaLarga(p.received_on), p.method].join(" · ")}{p.voided_on && <b className="sin-fotos">Anulado</b>}</div></div>
            <span className={`monto${p.voided_on ? " tachado" : ""}`}>{pesos(p.total)}</span>
            <button className="pill ver" aria-label={`Ver recibo ${p.code}`} onClick={() => { setRecibo(p); setMensaje(""); setError(""); }}>Ver recibo</button>
          </div>
        ))}
        {c.waived.map((w) => <div key={`${w.month}${w.on}`} className="row"><div className="periodo"><div className="nombre">{concepto(w)}</div><div className="codigo">No se cobró: {w.reason} ({w.by}, {fechaLarga(w.on)})</div></div><span className="monto tachado">{pesos(w.amount)}</span></div>)}
        {!c.payments.length && !c.waived.length && <p className="vacio">Todavía no hay pagos.</p>}
      </section>
      {enviando && <Guardando />}
    </>
  );
}
