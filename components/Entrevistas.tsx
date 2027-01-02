"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { Campos, Datos, datosDe, ESTUDIOS, Evidencias, Experiencia, NoCargo, Pestanas, Texto, useEnvio } from "@/components/Piezas";
import { explicar } from "@/lib/asistencia";
import { citarEntrevista, cuando, diaYHora, enviarOpinion, partesDe, verEntrevistas, type Revision, type Valores } from "@/lib/personal";

// Lo que ve quien hace la segunda entrevista: solo las personas que le refirieron.
const PARTES = [{ valor: "estudios", texto: "Preparación" }, { valor: "antes", texto: "Experiencia" }, { valor: "docs", texto: "Evidencias" }];

export default function Entrevistas({ atender, cambio, setSinGuardar, puedeSalir }: { atender?: string; cambio: () => void; setSinGuardar: (v: boolean) => void; puedeSalir: () => boolean }) {
  const [lista, setLista] = useState<Revision[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [grupo, setGrupo] = useState("pendientes");
  const [id, setId] = useState("");
  const [parte, setParte] = useState("estudios");
  const [v, setV] = useState<Valores>({});
  const [hecha, setHecha] = useState(false);
  const [voto, setVoto] = useState("");
  const [mensaje, setMensaje] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try { setLista(await verEntrevistas()); } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);

  const r = lista?.find((x) => x.id === id);
  const poner = (clave: string, valor: string) => { setV((x) => ({ ...x, [clave]: valor })); setError(""); setSinGuardar(true); };
  function abrir(x: Revision) {
    setId(x.id); setHecha(false); setVoto(""); setMensaje(""); setError(""); setParte("estudios");
    setV({ ...partesDe(x.review_at), enlace: x.review_link ?? "", gusto: "", mejorar: "" });
  }
  const llego = useRef(false);
  useEffect(() => {
    if (!lista || llego.current) return;
    llego.current = true;
    const suyas = lista.filter((x) => x.pending);
    if (atender && suyas.length === 1) abrir(suyas[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lista]);
  function opinar() {
    if (!r) return;
    if (!hecha) return setError("Marca que ya hiciste la entrevista.");
    void enviar(async () => {
      if (!voto) throw new Error("OPINION_REQUIRED");
      await enviarOpinion(r.id, voto === "si", v.gusto, v.mejorar);
      setSinGuardar(false); setMensaje("Opinión enviada a la administración.");
      await cargar(); cambio();
    });
  }

  if (r) {
    return (
      <>
        <button className="pill" onClick={() => { if (puedeSalir()) { setSinGuardar(false); setId(""); setMensaje(""); } }}>Volver a las entrevistas</button>
        {mensaje && <p role="status" className="ya-guardada">{mensaje}</p>}
        <section className="tarjeta">
          <div className="cabeza"><Foto nombre={r.name} foto={r.photo_path} clase="foto grande" />
            <div className="cabeza-texto"><h2>{r.name}</h2><p>{r.position}, {r.school}</p><p className="codigo">{[r.phone, r.email].filter(Boolean).join(" · ")}</p></div></div>
          <div className="turno">
            {r.pending ? (
              <>
                <h3>Tu entrevista con {r.name}</h3>
                {r.admin_note && <p>Comentario de la administración: {r.admin_note}</p>}
                {r.review_at && <p>Cita: {diaYHora(r.review_at)} (hora de República Dominicana) {r.review_link && <a href={r.review_link} target="_blank" rel="noopener noreferrer">Abrir la videollamada</a>}</p>}
                <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "fecha", texto: "Fecha", tipo: "date" }, { clave: "hora", texto: "Hora de República Dominicana", tipo: "time" }, { clave: "enlace", texto: "Enlace de la videollamada (opcional)", tipo: "url", largo: 500 }]} /></div>
                <div className="fila-pills arriba"><button className="pill" disabled={!v.fecha || !v.hora} onClick={() => void enviar(async () => { await citarEntrevista(r.id, cuando(v.fecha, v.hora), v.enlace); setMensaje("Cita guardada."); await cargar(); })}>Guardar cita</button></div>
                <label className="casilla"><input type="checkbox" checked={hecha} onChange={(e) => { setHecha(e.target.checked); setError(""); }} />Ya hice la entrevista</label>
                <div className="etiqueta arriba">Tu opinión</div>
                <Pestanas nombre="Tu opinión" lista={[{ valor: "si", texto: "Sí, contratar" }, { valor: "no", texto: "No contratar" }]} actual={voto} elegir={(x) => { setVoto(x); setError(""); setSinGuardar(true); }} />
                <Texto id="gusto" titulo="Lo que te gustó" ayuda="Sus fortalezas" valor={v.gusto} cambiar={(x) => poner("gusto", x)} />
                <Texto id="mejorar" titulo="Lo que habría que trabajar" ayuda="Sus debilidades" valor={v.mejorar} cambiar={(x) => poner("mejorar", x)} />
                <div className="fila-pills arriba"><button className="pill save" onClick={opinar}>Enviar mi opinión</button></div>
              </>
            ) : (
              <><h3>Ya diste tu opinión</h3><p>{r.recommends ? "Recomendaste contratar." : "No recomendaste contratar."}</p>{r.liked && <p>Te gustó: {r.liked}</p>}{r.to_improve && <p>Habría que trabajar: {r.to_improve}</p>}
                <p>La decisión final la comunica la administración de la escuela.</p></>
            )}
            {error && <p role="alert" className="alerta">{error}</p>}
          </div>
          <div className="arriba"><Pestanas nombre="Partes de la solicitud" lista={PARTES} actual={parte} elegir={setParte} /></div>
          {parte === "estudios" && <Datos datos={datosDe(ESTUDIOS, r)} />}
          {parte === "antes" && <Experiencia jobs={r.jobs} refs={r.refs} />}
          {parte === "docs" && <Evidencias documentos={r.documents} />}
        </section>
        {enviando && <Guardando />}
      </>
    );
  }

  const visibles = (lista ?? []).filter((x) => x.pending === (grupo === "pendientes"));
  return (
    <>
      <Pestanas nombre="Mostrar" actual={grupo} elegir={setGrupo} lista={[{ valor: "pendientes", texto: "Por entrevistar" }, { valor: "hechas", texto: "Ya opiné" }]} />
      {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
      {!lista && !errorCarga && <p role="status" className="cargando">Cargando…</p>}
      {lista && (
        <section className="tarjeta lista" aria-label="Lista de entrevistas">
          {visibles.map((x) => (
            <div key={x.id} className="row">
              <div className="persona"><Foto nombre={x.name} foto={x.photo_path} /><div><div className="nombre">{x.name}</div><div className="codigo">{x.school}</div></div></div>
              <div className="periodo"><div className="cargo">{x.position}</div><div className="codigo">{x.review_at ? diaYHora(x.review_at) : "Sin cita todavía"}</div></div>
              <button className="pill ver" aria-label={`Ver a ${x.name}`} onClick={() => abrir(x)}>Ver</button>
            </div>
          ))}
          {!visibles.length && <p className="vacio centro">{grupo === "pendientes" ? "No tienes entrevistas pendientes." : "Todavía no has dado opiniones."}</p>}
        </section>
      )}
    </>
  );
}
