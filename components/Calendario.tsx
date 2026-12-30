"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Guardando from "@/components/Guardando";
import {
  agregarPeriodo, explicar, fechaLarga, quitarPeriodo, verCalendario,
  type MisClases, type PeriodoCalendario,
} from "@/lib/asistencia";

const TODAS = "todas";
const rango = (p: PeriodoCalendario) =>
  p.starts_on === p.ends_on ? fechaLarga(p.starts_on) : `Del ${fechaLarga(p.starts_on)} al ${fechaLarga(p.ends_on)}`;

export default function Calendario({ datos, setSinGuardar }: { datos: MisClases; setSinGuardar: (v: boolean) => void }) {
  const esAdmin = datos.admin_schools.length > 0;
  const [periodos, setPeriodos] = useState<PeriodoCalendario[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [nombre, setNombre] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [escuela, setEscuela] = useState(datos.admin_all ? TODAS : datos.admin_schools[0]?.id ?? "");
  const [conAsistencia, setConAsistencia] = useState(0);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const ocupado = useRef(false);

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try { setPeriodos(await verCalendario()); } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  // Cualquier cambio en el formulario obliga a revisar de nuevo si ya había asistencia guardada.
  function editar(poner: (v: string) => void, valor: string) {
    poner(valor);
    setConAsistencia(0);
    setError("");
    setSinGuardar(true);
  }

  async function enviar(accion: () => Promise<void>) {
    if (ocupado.current) return;
    ocupado.current = true;
    setEnviando(true);
    setError("");
    try { await accion(); } catch (e) { setError(`No se pudo guardar. ${explicar(e)}`); }
    ocupado.current = false;
    setEnviando(false);
  }

  function agregar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!nombre.trim()) return setError("Escribe el nombre del periodo.");
    if (hasta < desde) return setError("La fecha final no puede ser antes de la inicial.");
    void enviar(async () => {
      const dias = await agregarPeriodo({ name: nombre, starts_on: desde, ends_on: hasta }, escuela === TODAS ? null : escuela, conAsistencia > 0);
      setConAsistencia(dias);
      if (dias > 0) return;
      setNombre(""); setDesde(""); setHasta("");
      setSinGuardar(false);
      await cargar();
    });
  }

  function quitar(p: PeriodoCalendario) {
    if (!window.confirm(`¿Quitar "${p.name}" del calendario?`)) return;
    void enviar(async () => { await quitarPeriodo(p.id); await cargar(); });
  }

  const proximos = (periodos ?? []).filter((p) => p.ends_on >= datos.today);
  const pasados = (periodos ?? []).filter((p) => p.ends_on < datos.today).reverse();
  const fila = (p: PeriodoCalendario) => (
    <div key={p.id} className="row">
      <div className="periodo"><div className="nombre">{p.name}</div><div className="detalle">{rango(p)} · {p.school ?? "Todas las escuelas"}</div></div>
      {p.can_edit && <button className="pill" aria-label={`Quitar ${p.name}`} onClick={() => quitar(p)}>Quitar</button>}
    </div>
  );

  return (
    <>
      {esAdmin && (
        <form className="tarjeta" onSubmit={agregar}>
          <h2>Añadir un periodo sin clases</h2>
          <p>Los maestros no tendrán que marcar nada en esos días. Para un feriado, usa la misma fecha en Desde y Hasta.</p>
          <div className="controles formulario">
            <div className="control ancho">
              <label htmlFor="nombre">Nombre</label>
              <input id="nombre" className="pill campo" placeholder="Semana Santa" maxLength={80} required value={nombre} onChange={(e) => editar(setNombre, e.target.value)} />
            </div>
            <div className="control">
              <label htmlFor="desde">Desde</label>
              <input id="desde" type="date" className="pill campo" required value={desde}
                onChange={(e) => { editar(setDesde, e.target.value); if (!hasta || hasta < e.target.value) setHasta(e.target.value); }} />
            </div>
            <div className="control">
              <label htmlFor="hasta">Hasta</label>
              <input id="hasta" type="date" className="pill campo" required min={desde} value={hasta} onChange={(e) => editar(setHasta, e.target.value)} />
            </div>
            <div className="control">
              <label htmlFor="escuela">Escuela</label>
              <select id="escuela" className="pill campo" value={escuela} onChange={(e) => editar(setEscuela, e.target.value)}>
                {datos.admin_all && <option value={TODAS}>Todas las escuelas</option>}
                {datos.admin_schools.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
          </div>
          {conAsistencia > 0 && (
            <p role="alert" className="alerta">
              En esas fechas ya hay {conAsistencia === 1 ? "1 lista guardada" : `${conAsistencia} listas guardadas`}. No se borrará nada y esas clases seguirán contando. ¿Lo añades de todos modos?
            </p>
          )}
          {error && <p role="alert" className="alerta">{error}</p>}
          <div className="botones derecha"><button className="pill save" type="submit">{conAsistencia > 0 ? "Sí, añadir" : "Añadir al calendario"}</button></div>
        </form>
      )}

      {errorCarga && (
        <div role="alert" className="aviso">
          <div className="aviso-titulo">No se pudo cargar</div><div>{errorCarga}</div>
          <button className="pill" onClick={() => void cargar()}>Intentar de nuevo</button>
        </div>
      )}
      {!periodos && !errorCarga && <p role="status" className="cargando">Cargando el calendario…</p>}
      {periodos && (
        <section className="tarjeta">
          <h2>Próximos días sin clases</h2>
          {proximos.length ? proximos.map(fila) : <p>No hay ninguno registrado.</p>}
        </section>
      )}
      {pasados.length > 0 && <section className="tarjeta"><h2>Ya pasaron</h2>{pasados.map(fila)}</section>}
      {enviando && <Guardando />}
    </>
  );
}
