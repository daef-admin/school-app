"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import CamposAdmision from "@/components/CamposAdmision";
import Guardando from "@/components/Guardando";
import { NoCargo, useEnvio } from "@/components/Piezas";
import Publico from "@/components/Publico";
import { enviarAdmision, escuelasAdmision, esMenor, falta, VACIA, type EscuelaAdmision, type FormaAdmision } from "@/lib/admision";
import { explicar } from "@/lib/asistencia";

const PASOS = [{ id: "estudiante", texto: "Estudiante" }, { id: "familia", texto: "Familia" }, { id: "estudios", texto: "Estudios" }, { id: "permisos", texto: "Permisos" }];
const TITULOS: Record<string, string> = { estudiante: "¿Quién va a estudiar?", familia: "Madre, padre o tutor", estudios: "¿Qué quiere aprender?", permisos: "Ya casi terminamos" };
const TEXTOS: Record<string, string> = {
  estudiante: "Los campos con * son obligatorios. Si el estudiante es menor de 18 años, debe llenarla su madre, su padre o su tutor.",
  familia: "Por ser menor de edad, necesitamos los datos de la persona responsable.", estudios: "Con esto buscamos la clase que mejor le quede.", permisos: "Lee estos últimos puntos antes de enviar.",
};

export default function SolicitudAdmision() {
  const [escuelas, setEscuelas] = useState<EscuelaAdmision[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [escuelaId, setEscuelaId] = useState("");
  const [paso, setPaso] = useState(0);
  const [f, setF] = useState<FormaAdmision>(VACIA);
  const [acepta, setAcepta] = useState(false);
  const [enviada, setEnviada] = useState("");
  const { enviando, error, setError, enviar } = useEnvio();
  const titulo = useRef<HTMLHeadingElement>(null);

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try { const e = await escuelasAdmision(); setEscuelas(e); if (e.length === 1) setEscuelaId(e[0].id); } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  const empezada = !enviada && !!f.name;
  useEffect(() => {
    if (!empezada) return;
    const frenar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", frenar);
    return () => window.removeEventListener("beforeunload", frenar);
  }, [empezada]);

  const escuela = escuelas?.find((e) => e.id === escuelaId);
  const menor = esMenor(f.birth_date);
  const pasos = PASOS.filter((p) => p.id !== "familia" || menor || !f.birth_date);
  const parte = pasos[paso].id;
  const congregaciones = escuela?.congregations ?? [];
  const poner = (x: Partial<FormaAdmision>) => { setF((v) => ({ ...v, ...x })); setError(""); };
  function ir(n: number) { setPaso(n); setError(""); window.scrollTo(0, 0); setTimeout(() => titulo.current?.focus(), 0); }
  function seguir() {
    const q = !escuela ? "Escoge la escuela." : falta(parte, f, congregaciones);
    if (q) return setError(q);
    ir(paso + 1);
  }
  function mandar() {
    const q = falta(parte, f, congregaciones);
    if (q) return setError(q);
    if (!acepta) return setError("Para enviarla, lee y acepta el uso de los datos.");
    void enviar(async () => { await enviarAdmision(escuelaId, f); setEnviada(f.name.trim().split(" ")[0]); window.scrollTo(0, 0); });
  }
  // Para inscribir a un hermano no hay que escribir otra vez los datos de la familia.
  function otra() {
    setF({ ...VACIA, address: f.address, emergency_contact: f.emergency_contact, guardian_name: f.guardian_name, guardian_relation: f.guardian_relation, guardian_phone: f.guardian_phone, guardian_id: f.guardian_id, internet: f.internet, devices: f.devices });
    setAcepta(false); setEnviada(""); ir(0);
  }

  return (
    <Publico titulo="Admisión" texto="Solicitud para estudiar en Liahona Academy">
      {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
      {!escuelas && !errorCarga && <p role="status" className="cargando">Cargando…</p>}
      {escuelas && !escuelas.length && <section className="tarjeta vacia"><h2>Por ahora no estamos recibiendo solicitudes</h2><p>Gracias por tu interés en Liahona Academy. Vuelve a visitar esta página más adelante.</p></section>}
      {enviada && (
        <section className="tarjeta listo" role="status"><img src="/logo.png" alt="" width={120} height={120} /><h2>¡Recibimos la solicitud de {enviada}!</h2>
          <p>La revisaremos y te llamaremos para que nos visiten. Ese día se paga la inscripción y le tomamos la foto de perfil.</p>
          <p className="fuerte">Con una sola solicitud por estudiante es suficiente.</p>
          <button className="pill" onClick={otra}>Enviar otra solicitud para alguien más</button></section>
      )}
      {!!escuelas?.length && !enviada && (
        <section className="tarjeta">
          <ol className="pasos sin-margen" aria-label="Pasos">
            {pasos.map((p, i) => <li key={p.id} className={i < paso ? "ya" : i === paso ? "ahora" : ""} aria-current={i === paso ? "step" : undefined}><span className="bola">{i < paso ? "✓" : i + 1}</span>{p.texto}</li>)}
          </ol>
          <h2 ref={titulo} tabIndex={-1} className="titulo-paso">{TITULOS[parte]}</h2><p>{TEXTOS[parte]}</p>
          <div className="arriba">
            {paso === 0 && escuelas.length > 1 && (
              <div className="columna abajo"><label htmlFor="escuela">Escuela *</label>
                <select id="escuela" className="pill campo" value={escuelaId} onChange={(e) => { setEscuelaId(e.target.value); poner({ slot_id: "", congregation: "" }); }}>
                  <option value="">Escoger</option>{escuelas.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select></div>
            )}
            <CamposAdmision parte={parte} f={f} poner={poner} tandas={escuela?.slots ?? []} congregaciones={congregaciones} publico />
          </div>
          {parte === "permisos" && (
            <div className="turno">
              <h3>Uso de los datos</h3>
              <p>Liahona Academy guardará en privado los datos de esta solicitud y los usará solo para la admisión, las clases, la asistencia, los pagos y para comunicarse contigo. Los ve la administración; los maestros solo ven el nombre, la foto y lo necesario para dar la clase. Se guardan en servidores que pueden estar fuera de la República Dominicana. Puedes pedirnos verlos, corregirlos o borrarlos.</p>
              <label className="casilla"><input type="checkbox" checked={acepta} onChange={(e) => { setAcepta(e.target.checked); setError(""); }} />{menor ? `Soy ${f.guardian_name.trim()}, responsable de ${f.name.trim().split(" ")[0]}, y acepto este uso de sus datos` : "Leí y acepto este uso de mis datos"}</label>
            </div>
          )}
          {error && <p role="alert" className="alerta">{error}</p>}
          <div className="botones derecha">
            {paso > 0 && <button type="button" className="pill alto" onClick={() => ir(paso - 1)}>Atrás</button>}
            {paso < pasos.length - 1 ? <button type="button" className="pill save" onClick={seguir}>Seguir</button> : <button type="button" className="pill save" onClick={mandar}>Enviar solicitud</button>}
          </div>
        </section>
      )}
      {enviando && <Guardando />}
    </Publico>
  );
}
