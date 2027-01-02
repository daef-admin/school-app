"use client";

import { useEffect, useRef, useState } from "react";
import Guardando from "@/components/Guardando";
import { Campos, Pestanas, Texto, useEnvio } from "@/components/Piezas";
import { explicar, fechaLarga } from "@/lib/asistencia";
import { prepararAdjunto, type Adjunto } from "@/lib/empleo";
import { anularFalta, decidirFalta, guardarFalta, NIVELES, quitarEvidencia, subirEvidencia, verNormas, type Expediente, type Falta, type Nivel, type Normas } from "@/lib/expediente";
import { abrirArchivo } from "@/lib/fotos";
import { diaDe, type Valores } from "@/lib/personal";

// Registrar una falta, o seguir con una: la versión del estudiante, la medida y cuándo se le dijo a la familia.
export default function Conducta({ x, falta, volver, listo, setSinGuardar }: { x: Expediente; falta: Falta | null; volver: () => void; listo: (m: string, salida?: string) => void; setSinGuardar: (v: boolean) => void }) {
  const [normas, setNormas] = useState<Normas | null>(null);
  const [nivel, setNivel] = useState<Nivel>(falta?.level ?? "leve");
  const [v, setV] = useState<Valores>({ letter: falta?.letter ?? "", happened_on: falta?.happened_on ?? x.today, reported_by: falta?.reported_by ?? "", facts: "", student_version: falta?.student_version ?? "", measure: falta?.measure ?? "", family_told_on: falta?.family_told_on ?? "", anular: "" });
  const [evidencia, setEvidencia] = useState<Adjunto | null>(null);
  const [anulando, setAnulando] = useState(false);
  const id = useRef(crypto.randomUUID());
  const subida = useRef<{ id: string; ruta: string } | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const { enviando, error, setError, enviar } = useEnvio();
  useEffect(() => { verNormas().then(setNormas).catch((e) => setError(explicar(e))); }, [setError]);
  useEffect(() => () => { if (subida.current) void quitarEvidencia(subida.current.ruta); }, []);

  const poner = (k: string, y: string) => { setV((z) => ({ ...z, [k]: y })); setError(""); setSinGuardar(true); };
  const medidas = normas?.measures.filter((m) => m.level === nivel) ?? [];
  const anulada = !!falta?.voided_at;
  const faltaVersion = !!medidas.find((m) => m.name === v.measure)?.needs_version && !v.student_version.trim();

  const sale = v.measure === "Desvinculación" && x.active;   // la falta se guarda primero, y de ahí se registra la salida

  const guardar = () => {
    if (!falta && !v.letter) return setError("Escoge la norma que incumplió.");
    if (!falta && !v.facts.trim()) return setError("Escribe los hechos.");
    if (!v.measure) return setError("Escoge la medida. Si todavía no se decide, escoge la que mejor describa lo que ya se hizo.");
    void enviar(async () => {
      if (falta) await decidirFalta(falta.id, v.student_version, v.measure, v.family_told_on);
      else {
        if (evidencia && subida.current?.id !== evidencia.id) { const vieja = subida.current; subida.current = { id: evidencia.id, ruta: await subirEvidencia(x.school_id, x.id, evidencia) }; if (vieja) void quitarEvidencia(vieja.ruta); }
        const { anular: _, ...datos } = v;
        await guardarFalta(id.current, x.id, { ...datos, level: nivel, evidence: evidencia ? subida.current!.ruta : "" });
        subida.current = null;
      }
      setSinGuardar(false);
      listo(falta ? "Falta actualizada." : "Falta registrada.", sale ? falta?.id ?? id.current : undefined);
    });
  };

  return (
    <>
      <button className="pill" onClick={volver}>Volver a su expediente</button>
      <section className="tarjeta">
        <div className="cabeza-tarjeta"><div className="cabeza-texto"><h2>{falta ? `Falta ${NIVELES[falta.level].texto.toLowerCase()}` : "Registrar una falta"}</h2><p className="codigo">{x.name} · {x.code}</p></div><span className="estado fuera">Solo administración</span></div>
        {anulada && <p className="alerta">Anulada por {falta!.voided_by}: {falta!.void_reason}</p>}
        {!falta && (
          <div className="turno">
            <h3>Gravedad</h3>
            <div className="arriba"><Pestanas nombre="Gravedad" actual={nivel} elegir={(n) => { setNivel(n as Nivel); setV((z) => ({ ...z, letter: "", measure: "" })); setError(""); }} lista={Object.entries(NIVELES).map(([valor, n]) => ({ valor, texto: n.texto }))} /></div>
            <p className="recado">{NIVELES[nivel].explica}</p>
          </div>
        )}
        <div className="turno">
          <h3>Lo que pasó</h3>
          {falta ? (
            <><p><b>{falta.rule}</b>, {fechaLarga(falta.happened_on)}{falta.reported_by ? `. Lo informó ${falta.reported_by}` : ""}</p><p className="recado">{falta.facts}</p><p className="codigo">Lo registró {falta.by}, {diaDe(falta.at)}. Los hechos ya no se cambian.</p>
              {falta.evidence && <div className="fila-pills arriba"><button className="pill" onClick={() => { setError(""); abrirArchivo(falta.evidence!).catch(() => setError("No se pudo abrir la evidencia. Vuelve a intentarlo.")); }}>Ver evidencia</button></div>}</>
          ) : (
            <>
              <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "happened_on", texto: "Fecha", tipo: "date" }, { clave: "letter", texto: "Norma que incumplió (artículo 15)", opciones: [{ valor: "", texto: normas ? "Escoge" : "Cargando…" }, ...(normas?.rules.filter((r) => r.level === nivel).map((r) => ({ valor: r.letter, texto: `${r.letter}. ${r.name}` })) ?? [])] }, { clave: "reported_by", texto: "¿Quién informó?" }]} /></div>
              <Texto id="hechos" titulo="Hechos, sin opiniones" valor={v.facts} cambiar={(y) => poner("facts", y)} />
              <div className="comprobante">
                <div className="crece linea-texto"><div className="nombre">{evidencia ? "Evidencia lista" : "Evidencia"}</div><div className="codigo">{evidencia ? evidencia.name : "Opcional: una imagen o un PDF"}</div></div>
                <button type="button" className="pill" onClick={() => archivo.current?.click()}>{evidencia ? "Cambiar" : "Subir archivo"}</button>{evidencia && <button type="button" className="pill" onClick={() => setEvidencia(null)}>Quitar</button>}
                <input ref={archivo} type="file" aria-label="Evidencia" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { setError(""); prepararAdjunto(f, "conduct").then(setEvidencia).catch((y) => setError(explicar(y))); } }} />
              </div>
            </>
          )}
          {!anulada ? <Texto id="version" titulo="Lo que dice el estudiante" valor={v.student_version} cambiar={(y) => poner("student_version", y)} /> : falta!.student_version && <p className="recado">Su versión: {falta!.student_version}</p>}
        </div>
        {!anulada && (
          <div className="turno">
            <h3>Lo que se decidió</h3>
            <div className="arriba"><Campos valores={v} cambiar={poner} campos={[{ clave: "measure", texto: "Medida", opciones: [{ valor: "", texto: "Escoge" }, ...medidas.map((m) => ({ valor: m.name, texto: m.name }))] }, { clave: "family_told_on", texto: "Se informó a la familia el", tipo: "date" }]} /></div>
            {faltaVersion && <p className="recado">Para aplicar esta medida, primero escucha al estudiante y escribe su versión.</p>}
            {sale && <p className="recado">Deja la academia por completo: sale de sus clases y no se le cobran más meses. En el paso siguiente escoges la fecha y si puede regresar.</p>}
            {nivel === "gravisima" && <p className="alerta">Si hay sospecha de abuso o peligro para un menor, primero se protege a la persona afectada y se denuncia ante las autoridades. Este registro no reemplaza la denuncia.</p>}
          </div>
        )}
        {error && <p role="alert" className="alerta">{error}</p>}
        {anulando ? (
          <div className="turno"><h3>Anular esta falta</h3><p>Si no fue así, o se escribió en la persona equivocada. Queda tachada, con el motivo.</p><Texto id="motivo-falta" titulo="Motivo" valor={v.anular} cambiar={(y) => poner("anular", y)} />
            <div className="fila-pills arriba"><button className="pill alto baja" onClick={() => void enviar(async () => { await anularFalta(falta!.id, v.anular); setSinGuardar(false); listo("Falta anulada."); })}>Anular falta</button><button className="pill alto" onClick={() => { setAnulando(false); setError(""); }}>Cancelar</button></div></div>
        ) : !anulada && <div className="botones derecha">{falta && <button className="pill alto" onClick={() => setAnulando(true)}>Anular falta</button>}<button className="pill alto" onClick={volver}>Cancelar</button><button className="pill save" onClick={guardar}>{sale ? "Guardar y registrar la salida" : falta ? "Guardar cambios" : "Guardar falta"}</button></div>}
      </section>
      {enviando && <Guardando />}
    </>
  );
}
