"use client";

import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import CambiarFoto from "@/components/CambiarFoto";
import { Camara } from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { Campos, ESTUDIOS, NoCargo, opciones, PERSONALES, TIPOS, useEnvio, type Campo } from "@/components/Piezas";
import { explicar, type Escuela } from "@/lib/asistencia";
import { enviarSolicitud, escuelasAbiertas, MAX_ADJUNTOS, prepararAdjunto, type Adjunto } from "@/lib/empleo";
import type { Referencia, Trabajo, Valores } from "@/lib/personal";

const PASOS = ["Tus datos", "Preparación", "Experiencia", "Documentos"];
const PUESTOS = ["Maestro/a de inglés", "Maestro/a de tecnología", "Coordinación académica", "Administración", "Conserjería", "Mantenimiento", "Otro"];
// El estado civil y el contacto de emergencia no hacen falta para evaluar a nadie: se piden al contratar.
const SUYOS = PERSONALES.filter((c) => ["phone", "address", "birth_date", "national_id"].includes(c.clave));
const TRABAJO: Campo[] = [{ clave: "company", texto: "Empresa o institución" }, { clave: "role", texto: "Puesto" }, { clave: "period", texto: "Desde y hasta" }, { clave: "duties", texto: "¿Qué hacías?", largo: 500 }];
const REFERENCIA: Campo[] = [{ clave: "name", texto: "Nombre" }, { clave: "relation", texto: "¿De dónde te conoce?" }, { clave: "phone", texto: "Teléfono", tipo: "tel" }];
const conAlgo = <T extends object>(xs: T[]) => xs.filter((x) => Object.values(x).some((v) => String(v ?? "").trim()));

export default function SolicitudEmpleo() {
  const [escuelas, setEscuelas] = useState<Escuela[] | null>(null);
  const [errorCarga, setErrorCarga] = useState("");
  const [paso, setPaso] = useState(0);
  const [v, setV] = useState<Valores>({});
  const [jobs, setJobs] = useState<Trabajo[]>([{}]);
  const [refs, setRefs] = useState<Referencia[]>([{}, {}]);
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([]);
  const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [conFoto, setConFoto] = useState(false);
  const [acepta, setAcepta] = useState(false);
  const [enviada, setEnviada] = useState(false);
  const { enviando, error, setError, enviar } = useEnvio();
  const titulo = useRef<HTMLHeadingElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const tipo = useRef("cv");

  const cargar = useCallback(async () => {
    setErrorCarga("");
    try {
      const e = await escuelasAbiertas();
      setEscuelas(e);
      if (e.length === 1) setV((x) => ({ ...x, school_id: e[0].id }));
    } catch (e) { setErrorCarga(explicar(e)); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  const empezada = !enviada && !!(v.name || v.phone || adjuntos.length);
  useEffect(() => {
    if (!empezada) return;
    const frenar = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", frenar);
    return () => window.removeEventListener("beforeunload", frenar);
  }, [empezada]);

  const poner = (clave: string, valor: string) => { setV((x) => ({ ...x, [clave]: valor })); setError(""); };
  function ir(n: number) { setPaso(n); setError(""); window.scrollTo(0, 0); setTimeout(() => titulo.current?.focus(), 0); }
  function seguir() {
    if (paso === 0) {
      const falta = [!v.school_id && "la escuela", !v.puesto && "el puesto", v.puesto === "Otro" && !v.otro?.trim() && "cuál es el puesto", !v.name?.trim() && "tu nombre", !v.phone?.trim() && "tu teléfono"].filter(Boolean);
      if (falta.length) return setError(`Falta ${falta.join(", ")}.`);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email?.trim() ?? "")) return setError("Escribe un correo válido, como nombre@correo.com.");
    }
    ir(paso + 1);
  }
  const elegir = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (f) void enviar(async () => { const a = await prepararAdjunto(f, tipo.current); setAdjuntos((x) => [...x, a]); });
  };
  function mandar() {
    if (!acepta) return setError("Para enviarla, lee y acepta el uso de tus datos.");
    void enviar(async () => {
      const { puesto, otro, school_id, ...datos } = v;
      await enviarSolicitud({ escuela: school_id, datos: { ...datos, position: puesto === "Otro" ? otro : puesto }, jobs: conAlgo(jobs), refs: conAlgo(refs), adjuntos, foto: foto?.blob ?? null });
      setEnviada(true);
      window.scrollTo(0, 0);
    });
  }
  function filas<T extends object>(nombre: string, lista: T[], cambiar: (x: T[]) => void, campos: Campo[], max: number, otro: string) {
    return (
      <>
        {lista.map((x, i) => (
          <fieldset key={i} className="turno bloque"><legend>{nombre} {i + 1}</legend>
            <Campos campos={campos.map((c) => ({ ...c, id: `${nombre}-${i}-${c.clave}` }))} valores={x as Valores} cambiar={(k, y) => { cambiar(lista.map((z, j) => (j === i ? { ...z, [k]: y } : z))); setError(""); }} />
          </fieldset>
        ))}
        {lista.length < max && <button type="button" className="pill arriba" onClick={() => cambiar([...lista, {} as T])}>{otro}</button>}
      </>
    );
  }

  return (
    <>
      <header className="head">
        <div className="bar">
          <img className="logo" src="/logo.png" alt="Liahona Academy" />
          <div className="head-texto"><h1 className="title">Solicitud de Empleo</h1><p className="sub">Únete a nuestro equipo</p></div>
        </div>
      </header>
      <main className="wrap publico">
        {errorCarga && <NoCargo error={errorCarga} repetir={() => void cargar()} />}
        {!escuelas && !errorCarga && <p role="status" className="cargando">Cargando…</p>}
        {escuelas && !escuelas.length && <section className="tarjeta vacia"><h2>Por ahora no estamos recibiendo solicitudes</h2><p>Gracias por tu interés en Liahona Academy. Vuelve a visitar esta página más adelante.</p></section>}
        {enviada && <section className="tarjeta listo" role="status"><img src="/logo.png" alt="" width={120} height={120} /><h2>¡Gracias, {v.name.trim().split(" ")[0]}!</h2><p>Recibimos tu solicitud. Si tu perfil coincide con lo que buscamos, te llamaremos o te escribiremos.</p></section>}
        {!!escuelas?.length && !enviada && (
          <section className="tarjeta">
            <ol className="pasos sin-margen" aria-label="Pasos">
              {PASOS.map((p, i) => <li key={p} className={i < paso ? "ya" : i === paso ? "ahora" : ""} aria-current={i === paso ? "step" : undefined}><span className="bola">{i < paso ? "✓" : i + 1}</span>{p}</li>)}
            </ol>
            <h2 ref={titulo} tabIndex={-1} className="titulo-paso">{["Cuéntanos quién eres", "¿Cómo te has preparado?", "¿Dónde has trabajado?", "Tus documentos"][paso]}</h2>
            {paso === 0 && (
              <>
                <p>Los campos con * son obligatorios. Te tomará unos minutos.</p>
                <div className="arriba"><Campos valores={v} cambiar={poner} campos={[
                  ...(escuelas.length > 1 ? [{ clave: "school_id", texto: "Escuela *", opciones: [{ valor: "", texto: "Escoger escuela" }, ...escuelas.map((e) => ({ valor: e.id, texto: e.name }))] }] : []),
                  { clave: "puesto", texto: "Puesto que te interesa *", opciones: [{ valor: "", texto: "Escoger puesto" }, ...opciones(PUESTOS)] },
                  ...(v.puesto === "Otro" ? [{ clave: "otro", texto: "¿Cuál? *" }] : []),
                  { clave: "name", texto: "Nombre completo *" }, { clave: "email", texto: "Correo *", tipo: "email" },
                  ...SUYOS.map((c) => (c.clave === "phone" ? { ...c, texto: `${c.texto} *` } : c))]} /></div>
                <div className="cabeza grupo">
                  <button type="button" className="boton-foto" aria-label={foto ? "Cambiar tu foto" : "Subir tu foto"} onClick={() => setConFoto(true)}>
                    <span className="foto grande retrato">{foto ? <img src={foto.url} alt="" /> : "Foto"}</span>
                    <Camara />
                  </button>
                  <div className="cabeza-texto"><h3>Tu foto</h3><p>Es opcional. Toca el círculo para ponerla.</p></div>
                </div>
              </>
            )}
            {paso === 1 && <><p>Escribe lo que tengas. Si algo no aplica, déjalo vacío.</p><div className="arriba"><Campos campos={ESTUDIOS} valores={v} cambiar={poner} /></div></>}
            {paso === 2 && (
              <>
                <p>Empieza por el más reciente. Si es tu primer empleo, puedes seguir sin llenar esta parte.</p>
                {filas("Trabajo", jobs, setJobs, TRABAJO, 4, "Añadir otro trabajo")}
                <h3 className="grupo">Personas que pueden hablar de ti</h3>
                {filas("Referencia", refs, setRefs, REFERENCIA, 4, "Añadir otra referencia")}
              </>
            )}
            {paso === 3 && (
              <>
                <p>Sube tu currículum y las evidencias que tengas, en PDF o en foto. Hasta {MAX_ADJUNTOS} archivos.</p>
                {adjuntos.map((a) => (
                  <div key={a.id} className="row"><div className="periodo"><div className="nombre">{TIPOS[a.kind]}</div><div className="detalle linea-texto">{a.name}</div></div>
                    <button type="button" className="pill" aria-label={`Quitar ${a.name}`} onClick={() => setAdjuntos(adjuntos.filter((x) => x.id !== a.id))}>Quitar</button></div>
                ))}
                <input ref={archivo} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={elegir} />
                {adjuntos.length < MAX_ADJUNTOS && (
                  <div className="fila-pills arriba" role="group" aria-label="Añadir un documento">
                    {Object.entries(TIPOS).map(([k, t]) => <button key={k} type="button" className="pill" onClick={() => { tipo.current = k; setError(""); archivo.current?.click(); }}>+ {t}</button>)}
                  </div>
                )}
                <div className="turno">
                  <h3>Uso de tus datos</h3>
                  <p>Liahona Academy guardará en privado los datos, la foto y los documentos de esta solicitud, y los usará solo para evaluarte para un empleo y, si te contratamos, para tu expediente. Los verán la administración de la escuela y las personas de DAEF que te entrevisten. Se guardan en servidores que pueden estar fuera de la República Dominicana. Puedes pedirnos verlos, corregirlos o borrarlos.</p>
                  <label className="casilla"><input type="checkbox" checked={acepta} onChange={(e) => { setAcepta(e.target.checked); setError(""); }} />Leí y acepto este uso de mis datos</label>
                </div>
              </>
            )}
            {error && <p role="alert" className="alerta">{error}</p>}
            <div className="botones derecha">
              {paso > 0 && <button type="button" className="pill alto" onClick={() => ir(paso - 1)}>Atrás</button>}
              {paso < 3 ? <button type="button" className="pill save" onClick={seguir}>Seguir</button> : <button type="button" className="pill save" onClick={mandar}>Enviar solicitud</button>}
            </div>
          </section>
        )}
      </main>
      {conFoto && <CambiarFoto quien={{ tipo: "staff", id: "", escuela: "", nombre: v.name ?? "", foto: null }} cerrar={() => setConFoto(false)} listo={async () => setConFoto(false)}
        usar={async (blob) => { if (foto) URL.revokeObjectURL(foto.url); setFoto({ blob, url: URL.createObjectURL(blob) }); }} />}
      {enviando && <Guardando />}
    </>
  );
}
