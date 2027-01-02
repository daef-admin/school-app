"use client";

import { useCallback, useEffect, useState } from "react";
import { explicar } from "@/lib/asistencia";
import { plano } from "@/lib/expediente";
import { CAPITULOS, marcarPasos, pasosDe, verMarcas, type Tarea } from "@/lib/handbook";

const TODOS = CAPITULOS.flatMap((c) => c.temas.map((t) => ({ c, t })));
const deLaDireccion = () => TODOS.find((x) => x.t.id === window.location.hash.slice(1))?.t.id ?? TODOS[0].t.id;

// Lo que va entre ** es el nombre exacto de un botón o de una pantalla.
const conFuerza = (s: string) => s.split("**").map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));

// Se abre en otra pestaña, al lado del sistema. Las marcas son de cada persona y se guardan en su cuenta.
export default function Handbook() {
  const [tema, setTema] = useState(TODOS[0].t.id);
  const [marcas, setMarcas] = useState<Set<string> | null>(null);
  const [tocadas, setTocadas] = useState<Record<string, boolean>>({});   // las que la persona abrió o cerró
  const [buscar, setBuscar] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(async () => {
    try { setMarcas(new Set(await verMarcas())); } catch (e) { setError(`No se pudieron cargar tus marcas. ${explicar(e)}`); }
  }, []);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => {
    document.title = "Handbook | Liahona Academy";
    const mirar = () => { setTema(deLaDireccion()); setBuscar(""); window.scrollTo(0, 0); };
    mirar();
    window.addEventListener("hashchange", mirar);
    return () => window.removeEventListener("hashchange", mirar);
  }, []);

  // La marca se ve enseguida. Si no se pudo guardar, se vuelve a lo que hay en la cuenta.
  const marcar = (pasos: string[] | null, hecho: boolean) => {
    setError("");
    setMarcas((m) => { const n = new Set(pasos ? m : []); pasos?.forEach((p) => (hecho ? n.add(p) : n.delete(p))); return n; });
    marcarPasos(pasos, hecho).catch(async (e) => { await cargar(); setError(`No se pudo guardar tu marca. ${explicar(e)}`); });
  };
  const ir = (id: string) => { if (window.location.hash.slice(1) === id) { setBuscar(""); window.scrollTo(0, 0); } else window.location.hash = id; };

  const palabras = plano(buscar).split(" ").filter(Boolean);
  const encontradas = palabras.length ? TODOS.flatMap(({ t }) => t.tareas.filter((x) => { const todo = plano([t.nombre, x.titulo, ...(x.pasos ?? [])].join(" ").replaceAll("**", "")); return palabras.every((p) => todo.includes(p)); }).map((x) => ({ t, x }))) : null;
  const aqui = TODOS.find((x) => x.t.id === tema) ?? TODOS[0];

  const tarea = (x: Tarea, de?: string) => {
    const pasos = pasosDe(x), hechos = pasos.filter((p) => marcas?.has(p)).length;
    const completa = pasos.length > 0 && hechos === pasos.length, aMedias = hechos > 0 && !completa;
    const abierta = tocadas[x.id] ?? (aMedias || !pasos.length);
    return (
      <section key={x.id} className={`tarea${completa ? " lista" : aMedias ? " va" : ""}`}>
        <button type="button" className="tarea-titulo" aria-expanded={abierta} onClick={() => setTocadas((o) => ({ ...o, [x.id]: !abierta }))}>
          <span>{x.titulo}{de && <span className="codigo"> · {de}</span>}</span>
          {pasos.length > 0 && <span className={`estado${hechos ? "" : " fuera"}`}>{completa ? "✓ Completa" : aMedias ? `Vas por el ${pasos.findIndex((p) => !marcas?.has(p)) + 1} de ${pasos.length}` : `${pasos.length} pasos`}</span>}
        </button>
        {abierta && (
          <div className="tarea-dentro">
            {x.pasos?.map((s, i) => {
              const si = !!marcas?.has(pasos[i]);
              return <button key={pasos[i]} type="button" role="checkbox" aria-checked={si} disabled={!marcas} className={`paso${si ? " hecho" : ""}`} onClick={() => marcar([pasos[i]], !si)}><span className="leccion-num" aria-hidden="true">{si ? "✓" : i + 1}</span><span className="paso-texto">{conFuerza(s)}</span></button>;
            })}
            {x.puntos && <ul>{x.puntos.map((s) => <li key={s}>{conFuerza(s)}</li>)}</ul>}
            {x.tabla && <table><thead><tr>{x.tabla[0].map((s) => <th key={s} scope="col">{s}</th>)}</tr></thead><tbody>{x.tabla.slice(1).map((f) => <tr key={f[0]}>{f.map((s, i) => <td key={i}>{s}</td>)}</tr>)}</tbody></table>}
            {x.nota && <p className="nota-tarea">{conFuerza(x.nota)}</p>}
            {hechos > 0 && <div className="fila-pills"><button type="button" className="pill" onClick={() => { setTocadas((o) => ({ ...o, [x.id]: true })); marcar(pasos, false); }}>Empezar de nuevo</button></div>}
          </div>
        )}
      </section>
    );
  };

  return (
    <>
      <header className="head"><div className="bar"><img className="logo" src="/logo.png" alt="Liahona Academy" /><div className="head-texto"><h1 className="title">Handbook</h1><p className="sub">SIGA Liahona: cada tarea, paso a paso</p></div></div></header>
      <nav className="menu" aria-label="Capítulos">{CAPITULOS.map((c) => <button key={c.nombre} className={`pill${!encontradas && c === aqui.c ? " nav" : ""}`} aria-current={!encontradas && c === aqui.c ? "page" : undefined} onClick={() => ir(c.temas[0].id)}>{c.nombre}</button>)}</nav>
      {!encontradas && aqui.c.temas.length > 1 && <nav className="menu submenu" aria-label={aqui.c.nombre}>{aqui.c.temas.map((t) => <button key={t.id} className={`pill${t === aqui.t ? " nav" : ""}`} aria-current={t === aqui.t ? "page" : undefined} onClick={() => ir(t.id)}>{t.nombre}</button>)}</nav>}
      <main className="wrap">
        <div className="manual-barra">
          <div className="control ancho"><label htmlFor="buscar-tarea">¿Qué necesitas hacer?</label><input id="buscar-tarea" type="search" className="pill campo" placeholder="Por ejemplo: cobrar, pasar lista, crear una clase" value={buscar} onChange={(e) => setBuscar(e.target.value)} /></div>
          {!!marcas?.size && <button className="pill" onClick={() => { if (window.confirm("¿Borrar todas tus marcas, en todo el handbook?")) marcar(null, false); }}>Borrar todas mis marcas</button>}
        </div>
        {error && <p role="alert" className="alerta">{error}</p>}
        {encontradas ? (encontradas.length ? encontradas.map(({ t, x }) => tarea(x, t.nombre)) : <section className="tarjeta"><p className="vacio centro">No encontré esa tarea. Prueba con una sola palabra.</p></section>) : (
          <>
            <section className="tarjeta"><h2>{aqui.t.nombre}</h2><p>{aqui.t.intro}</p></section>
            {aqui.t.tareas.map((x) => tarea(x))}
            {aqui.t.vista && <section className="tarjeta arriba"><h3>Así se ve la pantalla</h3><img className="manual-vista" src={`/handbook/${aqui.t.vista}.jpg`} alt={`La pantalla de ${aqui.t.nombre}, con personas inventadas`} loading="lazy" /></section>}
          </>
        )}
      </main>
    </>
  );
}
