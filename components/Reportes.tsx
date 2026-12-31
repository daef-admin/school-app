"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  explicar, horario, rangoFechas, sumarDias, verReporte,
  type Clase, type Estado, type FilaReporte, type MisClases, type Reporte,
} from "@/lib/asistencia";
import { imagenReporte } from "@/lib/imagen";

export type Inicio = { clase: string; fecha: string };
type Tipo = "dia" | "semana" | "mes" | "fechas";
const TIPOS: [Tipo, string][] = [["dia", "Un día"], ["semana", "Esta semana"], ["mes", "Este mes"], ["fechas", "Elegir fechas"]];

type Columna = Exclude<keyof FilaReporte, "code" | "name" | "notes">;
const ESTADOS: { valor: Estado; columna: Columna; texto: string; corto: string; color: string }[] = [
  { valor: "present", columna: "present", texto: "Presente", corto: "Presente", color: "#0ead69" },
  { valor: "late", columna: "late", texto: "Tardanza", corto: "Tardanza", color: "#ffd23f" },
  { valor: "absent_excused", columna: "excused", texto: "Aus. Justificada", corto: "Aus. Just.", color: "#d7263d" },
  { valor: "absent_unexcused", columna: "unexcused", texto: "Aus. Injustificada", corto: "Aus. Injust.", color: "#540d6e" },
];
const pct = (n: number, de: number) => (de ? Math.round((n / de) * 1000) / 10 : 0);
const corta = (f: string, forma: Intl.DateTimeFormatOptions) => new Date(`${f}T12:00:00`).toLocaleDateString("es-DO", forma);
const lunes = (f: string) => sumarDias(f, -((new Date(`${f}T12:00:00`).getDay() + 6) % 7));
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

// Hasta 20 clases, una barra por clase. En periodos largos, una por semana o por mes, para que se puedan leer.
function barras(dias: Reporte["days"]) {
  const agrupar = (clave: (f: string) => string) => {
    const grupos = new Map<string, { a: number; t: number }>();
    for (const d of dias) {
      const g = grupos.get(clave(d.date)) ?? { a: 0, t: 0 };
      grupos.set(clave(d.date), { a: g.a + d.attended, t: g.t + d.total });
    }
    return [...grupos].map(([fecha, g]) => ({ fecha, pct: pct(g.a, g.t) }));
  };
  if (dias.length <= 20) return { titulo: "Asistencia en cada clase", datos: agrupar((f) => f), forma: { day: "numeric", month: "short" } as const };
  const semanas = agrupar(lunes);
  if (semanas.length <= 20) return { titulo: "Asistencia por semana (fecha del lunes)", datos: semanas, forma: { day: "numeric", month: "short" } as const };
  return { titulo: "Asistencia por mes", datos: agrupar((f) => `${f.slice(0, 7)}-01`), forma: { month: "short", year: "2-digit" } as const };
}

export default function Reportes({ datos, inicio }: { datos: MisClases; inicio: Inicio | null }) {
  const [claseId, setClaseId] = useState(inicio?.clase ?? datos.classes[0]?.id ?? "");
  const [tipo, setTipo] = useState<Tipo>(inicio ? "dia" : "mes");
  const [dia, setDia] = useState(inicio?.fecha ?? datos.today);
  const [desde, setDesde] = useState(`${datos.today.slice(0, 7)}-01`);
  const [hasta, setHasta] = useState(datos.today);
  const [reporte, setReporte] = useState<Reporte | null>(null);
  const [error, setError] = useState("");
  const [creando, setCreando] = useState(false);
  const pedido = useRef(0);

  const [de, a] = tipo === "dia" ? [dia, dia] : tipo === "semana" ? [lunes(datos.today), datos.today]
    : tipo === "mes" ? [`${datos.today.slice(0, 7)}-01`, datos.today] : [desde, hasta];
  const alReves = a < de;

  const cargar = useCallback(async () => {
    const numero = ++pedido.current;
    setReporte(null);
    setError("");
    if (!claseId || a < de) return;
    try {
      const r = await verReporte(claseId, de, a);
      if (numero === pedido.current) setReporte(r);
    } catch (e) {
      if (numero === pedido.current) setError(explicar(e));
    }
  }, [claseId, de, a]);
  useEffect(() => { void cargar(); }, [cargar]);

  const clase = [...datos.classes, ...(datos.closed ?? [])].find((c) => c.id === claseId);
  if (!clase) return <section className="tarjeta vacia"><h2>Todavía no tienes clases asignadas</h2><p>Habla con la administración de tu escuela.</p></section>;

  const totales = ESTADOS.map((e) => ({ ...e, n: (reporte?.students ?? []).reduce((s, f) => s + f[e.columna], 0) }));
  const marcas = totales.reduce((s, t) => s + t.n, 0);
  const total = pct(totales[0].n + totales[1].n, marcas);
  const periodo = rangoFechas(de, a);
  const hayDatos = reporte !== null && reporte.days.length > 0;

  function imprimir() {
    const antes = document.title; // el navegador propone este nombre al guardar el PDF
    document.title = `Asistencia ${clase!.code} ${de}${a === de ? "" : ` a ${a}`}`;
    window.print();
    document.title = antes;
  }
  async function imagen() {
    if (creando || !clase || !reporte) return;
    setCreando(true);
    try {
      await imagenReporte({
        titulo: `Asistencia de ${clase.level}${clase.cefr ? ` (${clase.cefr})` : ""}`, periodo, total,
        pie: [clase.school, clase.teacher, horario(clase), plural(reporte.days.length, "clase dada", "clases dadas")].filter(Boolean).join(" · "),
        totales: totales.map((t) => ({ texto: t.texto, color: t.color, n: t.n, pct: pct(t.n, marcas) })), archivo: `Asistencia ${clase.code} ${de} a ${a}.png`,
      });
    } catch {
      setError("No se pudo crear la imagen. Vuelve a intentarlo.");
    }
    setCreando(false);
  }

  return (
    <>
      <div className="no-imprimir">
        <div className="controles">
          <div className="control ancho">
            <label htmlFor="clase-r">Clase</label>
            <select id="clase-r" className="pill campo" value={claseId} onChange={(e) => setClaseId(e.target.value)}>
              {datos.classes.map((c) => <option key={c.id} value={c.id}>{nombre(c)}</option>)}
              {!!datos.closed?.length && <optgroup label="Clases cerradas">{datos.closed.map((c) => <option key={c.id} value={c.id}>{nombre(c)}</option>)}</optgroup>}
            </select>
          </div>
          <div className="control tipos" role="group" aria-label="Periodo">
            <span className="etiqueta">Periodo</span>
            <div className="fila-pills">
              {TIPOS.map(([t, texto]) => <button key={t} className={`pill${tipo === t ? " nav" : ""}`} aria-pressed={tipo === t} onClick={() => setTipo(t)}>{texto}</button>)}
            </div>
          </div>
        </div>
        {(tipo === "dia" || tipo === "fechas") && (
          <div className="controles fechas">
            {tipo === "dia" ? <Fecha id="dia" texto="Día" valor={dia} max={datos.today} poner={setDia} /> : (
              <>
                <Fecha id="desde-r" texto="Desde" valor={desde} max={datos.today} poner={setDesde} />
                <Fecha id="hasta-r" texto="Hasta" valor={hasta} max={datos.today} poner={setHasta} />
              </>
            )}
          </div>
        )}
        {hayDatos && (
          <div className="botones izquierda">
            <button className="pill save" onClick={imprimir}>Imprimir o guardar PDF</button>
            <button className="pill alto" onClick={() => void imagen()} disabled={creando}>{creando ? "Creando…" : "Imagen para presentación"}</button>
          </div>
        )}
        {alReves && <p role="alert" className="alerta">La fecha final no puede ser antes de la inicial.</p>}
        {error && <div role="alert" className="aviso"><div className="aviso-titulo">Algo no salió bien</div><div>{error}</div><button className="pill" onClick={() => void cargar()}>Intentar de nuevo</button></div>}
        {!reporte && !error && !alReves && <p role="status" className="cargando">Preparando el reporte…</p>}
        {reporte && !hayDatos && (
          <section className="tarjeta vacia"><h2>No hay asistencia guardada en este periodo</h2><p>{mayuscula(periodo)}. Elige otras fechas u otra clase.</p></section>
        )}
      </div>

      {reporte && hayDatos && (
        <article className="hoja" aria-label="Reporte de Asistencia">
          <div className="hoja-banda">
            <img src="/logo.png" alt="Liahona Academy" />
            <div><h2>Reporte de Asistencia</h2><p>Periodo: {periodo}</p></div>
          </div>
          <div className="hoja-cuerpo">
            <dl className="ficha">
              {[["Clase", `${clase.level}${clase.cefr ? ` (${clase.cefr})` : ""}`], ["Código", clase.code], ["Docente", clase.teacher], ["Horario", horario(clase)],
                ["Sede", [clase.school, clase.room].filter(Boolean).join(" · ")]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
            </dl>
            <h3 className="frase">{mayuscula(periodo)}, la asistencia de esta clase fue de {total}%.</h3>
            <p className="apunte">
              {de === a ? `${totales[0].n + totales[1].n} de ${marcas} estudiantes asistieron` : plural(reporte.days.length, "clase dada", "clases dadas")}
              {reporte.cancelled > 0 && ` · ${plural(reporte.cancelled, "día sin clase, que no cuenta", "días sin clase, que no cuentan")}`}
            </p>
            <div className="resumen">
              <Dona total={total} partes={totales.map((t) => ({ color: t.color, parte: marcas ? t.n / marcas : 0 }))} />
              <div className="lineas">
                {totales.map((t) => (
                  <div key={t.valor} className="linea">
                    <span>{t.texto}</span>
                    <div className="riel"><div style={{ width: `${pct(t.n, marcas)}%`, background: t.color }} /></div>
                    <span className="cifra"><b>{pct(t.n, marcas)}%</b> · {t.n}</span>
                  </div>
                ))}
              </div>
            </div>
            {reporte.days.length > 1 && <Barras {...barras(reporte.days)} />}
            <table>
              <thead>
                <tr>
                  <th>Código</th><th>Estudiante</th>
                  {de === a ? <><th>Estado</th><th>Nota</th></> : <>{ESTADOS.map((e) => <th key={e.valor} className="num">{e.corto}</th>)}<th className="num">Asistencia</th></>}
                </tr>
              </thead>
              <tbody>
                {reporte.students.map((f) => {
                  const estado = ESTADOS.findIndex((e) => f[e.columna] > 0);
                  const suma = ESTADOS.reduce((s, e) => s + f[e.columna], 0);
                  return (
                    <tr key={f.code}>
                      <td>{f.code}</td><td className="fuerte">{f.name}</td>
                      {de === a
                        ? <><td><span className={`sello on${estado}`}>{ESTADOS[estado]?.texto}</span></td><td>{f.notes}</td></>
                        : <>{ESTADOS.map((e) => <td key={e.valor} className="num">{f[e.columna]}</td>)}<td className="num fuerte">{pct(f.present + f.late, suma)}%</td></>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="hoja-pie">La tardanza cuenta como asistencia. Uso interno: contiene datos de estudiantes.</p>
          </div>
        </article>
      )}
    </>
  );
}

const mayuscula = (t: string) => t[0].toUpperCase() + t.slice(1);
const nombre = (c: Clase) => [c.level + (c.cefr ? ` (${c.cefr})` : ""), c.code, horario(c)].filter(Boolean).join(" · ");

function Fecha({ id, texto, valor, max, poner }: { id: string; texto: string; valor: string; max: string; poner: (v: string) => void }) {
  return (
    <div className="control">
      <label htmlFor={id}>{texto}</label>
      <input id={id} type="date" className="pill campo" value={valor} max={max} onChange={(e) => { if (e.target.value) poner(e.target.value); }} />
    </div>
  );
}

function Dona({ total, partes }: { total: number; partes: { color: string; parte: number }[] }) {
  const vuelta = 2 * Math.PI * 78;
  let antes = 0;
  return (
    <svg role="img" aria-label={`${total}% de asistencia`} width="190" height="190" viewBox="0 0 220 220">
      {partes.filter((p) => p.parte > 0).map((p) => {
        const inicio = antes;
        antes += p.parte;
        const largo = p.parte === 1 ? vuelta : Math.max(p.parte * vuelta - 2, 0);
        return <circle key={p.color} cx="110" cy="110" r="78" fill="none" stroke={p.color} strokeWidth="38" strokeDasharray={`${largo} ${vuelta - largo}`} strokeDashoffset={-inicio * vuelta} transform="rotate(-90 110 110)" />;
      })}
      <text x="110" y="116" textAnchor="middle" fontSize={String(total).length > 3 ? 34 : 42} fontWeight="700" fill="#0b1338">{total}%</text>
      <text x="110" y="138" textAnchor="middle" fontSize="16" fill="#0b1338">asistió</text>
    </svg>
  );
}

function Barras({ titulo, datos, forma }: ReturnType<typeof barras>) {
  return (
    <section className="grafica">
      <h3>{titulo}</h3>
      <div className={`columnas${datos.length > 10 ? " muchas" : ""}`}>
        {datos.map((d) => (
          <div key={d.fecha}><b>{d.pct}%</b><div className="barra" style={{ height: Math.max(d.pct * 0.62, 2) }} /><span>{corta(d.fecha, forma)}</span></div>
        ))}
      </div>
    </section>
  );
}

