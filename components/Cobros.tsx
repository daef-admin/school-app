"use client";

import { useCallback, useEffect, useState } from "react";
import Caja from "@/components/Caja";
import Cierre from "@/components/Cierre";
import CuentaEstudiante from "@/components/CuentaEstudiante";
import Foto from "@/components/Foto";
import { NoCargo, Pestanas, useEnvio } from "@/components/Piezas";
import Recibo from "@/components/Recibo";
import { explicar } from "@/lib/asistencia";
import { nombreMes, pesos, verCobros, verCuenta, type Cuenta, type Deudor, type Recibo as Pago, type TableroCobros } from "@/lib/cobros";

const plano = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");

function estado(d: Deudor): string {
  if (!d.active) return d.old ? "Se fue debiendo" : "Ya no estudia aquí";
  if (d.overdue) return d.since ? `Atrasado desde ${nombreMes(d.since)}` : "Atrasado";
  return d.due ? "Le toca pagar" : d.old ? "Al día, con deuda de antes" : "Al día";
}

export default function Cobros({ estudiante }: { estudiante: string | null }) {
  const [datos, setDatos] = useState<TableroCobros | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [escuelaId, setEscuelaId] = useState("");
  const [vista, setVista] = useState("cobrar");
  const [buscar, setBuscar] = useState("");
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [recibo, setRecibo] = useState<Pago | null>(null);
  const { enviando, error, enviar } = useEnvio();

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try { setDatos(await verCobros()); } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  // Desde Admisiones se llega directo a la cuenta del estudiante nuevo.
  useEffect(() => { if (estudiante) verCuenta(estudiante).then(setCuenta).catch((e) => setErrorCarga(explicar(e))); }, [estudiante]);

  if (errorCarga && !datos) return <NoCargo error={errorCarga} repetir={() => void cargar()} />;
  if (!datos) return <p role="status" className="cargando">Cargando los cobros…</p>;
  if (cuenta) return <CuentaEstudiante key={cuenta.id} inicial={cuenta} tarifa={datos.schools.find((s) => s.id === cuenta.school_id)?.fees ?? null} volver={() => setCuenta(null)} cambio={() => void cargar()} />;
  if (recibo) return <Recibo pago={recibo} volver={() => setRecibo(null)} cambio={(p) => { setRecibo(p); void cargar(); }} />;

  const escuela = datos.schools.find((s) => s.id === escuelaId) ?? datos.schools[0];
  if (!escuela) return <NoCargo error="Tu cuenta no administra ninguna escuela." repetir={() => void cargar()} />;
  const suyos = datos.students.filter((d) => d.school_id === escuela.id);
  const atrasados = suyos.filter((d) => d.overdue || d.old > 0).sort((a, b) => Number(b.active) - Number(a.active) || b.due + b.old - a.due - a.old);
  const palabras = plano(buscar).split(" ");
  const encontrados = vista === "atrasados" ? atrasados : buscar.trim() ? suyos.filter((d) => palabras.every((p) => plano(`${d.name} ${d.code}`).includes(p))) : suyos.filter((d) => d.active && d.due > 0);
  const visibles = vista === "atrasados" ? encontrados : encontrados.slice(0, 40);
  const abrir = (id: string) => void enviar(async () => setCuenta(await verCuenta(id)));

  return (
    <>
      {datos.schools.length > 1 && <div className="abajo no-imprimir"><Pestanas nombre="Escuela" lista={datos.schools.map((s) => ({ valor: s.id, texto: s.name }))} actual={escuela.id} elegir={setEscuelaId} /></div>}
      {!escuela.fees ? <section className="tarjeta vacia"><h2>{escuela.name} todavía no cobra por aquí</h2><p>Falta decidir su costo de inscripción.</p></section> : (
        <>
          <div className="no-imprimir"><Pestanas nombre="Mostrar" actual={vista} elegir={setVista} lista={[{ valor: "cobrar", texto: "Cobrar" }, { valor: "atrasados", texto: `Atrasados${atrasados.length ? ` · ${atrasados.length}` : ""}` }, { valor: "caja", texto: "Cuadre del día" }, { valor: "cierre", texto: "Cierre por fechas" }]} /></div>
          {error && <p role="alert" className="alerta">{error}</p>}
          {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
          {vista === "cierre" ? <Cierre key={escuela.id} escuela={escuela.id} /> : vista === "caja" ? <Caja key={escuela.id} escuela={escuela.id} hoy={datos.today} verRecibo={setRecibo} /> : (
            <>
              {vista === "cobrar" && <div className="controles arriba"><div className="control ancho"><label htmlFor="buscar-cobro">Buscar estudiante</label><input id="buscar-cobro" type="search" className="pill campo" placeholder="Nombre o código" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div></div>}
              <p className="datos-clase">{vista === "atrasados" ? <>Se deben <b>{pesos(atrasados.reduce((s, d) => s + (d.overdue ? d.due : 0) + d.old, 0))}</b> en total.</> : buscar.trim() ? "Resultado de la búsqueda" : "A estos les toca pagar. Para ver a los demás, busca por nombre."}</p>
              <section className="tarjeta lista" aria-label={vista === "atrasados" ? "Atrasados" : "Estudiantes"}>
                {visibles.map((d) => (
                  <div key={d.id} className="row">
                    <div className="persona"><Foto nombre={d.name} foto={d.photo} clase={`foto${d.active ? "" : " fuera"}`} /><div><div className="nombre">{d.name}</div><div className="codigo">{d.code}{d.active && !d.has_class ? " · Sin clase" : ""}</div></div></div>
                    <div className="periodo"><div className="monto">{d.due + d.old ? pesos(d.due + d.old) : "RD$0"}</div><div className="codigo">{estado(d)}</div></div>
                    <button className={`pill ver${d.due + d.old ? " nav" : ""}`} disabled={enviando} aria-label={`${d.due + d.old ? "Cobrar a" : "Ver cuenta de"} ${d.name}`} onClick={() => abrir(d.id)}>{d.due + d.old ? "Cobrar" : "Ver cuenta"}</button>
                  </div>
                ))}
                {!visibles.length && <p className="vacio centro">{vista === "atrasados" ? "Nadie está atrasado." : buscar.trim() ? "No encontré a nadie con ese nombre o código." : "Todos están al día."}</p>}
                {encontrados.length > visibles.length && <p className="vacio centro">Hay {encontrados.length - visibles.length} más. Escribe el nombre para encontrarlos.</p>}
              </section>
            </>
          )}
        </>
      )}
    </>
  );
}
