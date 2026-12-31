"use client";

import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from "react";
import Foto from "@/components/Foto";
import Guardando from "@/components/Guardando";
import { useEnvio } from "@/components/Piezas";
import { ponerFoto, quitarFoto, type Quien } from "@/lib/fotos";

const LADO = 480; // lo que mide la foto guardada, en píxeles
type Elegida = { url: string; ancho: number; alto: number };
type Lugar = { x: number; y: number; zoom: number }; // x, y: cuánto se corrió la foto, como parte del círculo

// Nunca deja un hueco dentro del círculo.
function acomodar(f: Elegida, l: Lugar): Lugar {
  const menor = Math.min(f.ancho, f.alto);
  const mx = ((f.ancho / menor) * l.zoom - 1) / 2, my = ((f.alto / menor) * l.zoom - 1) / 2;
  return { zoom: l.zoom, x: Math.min(mx, Math.max(-mx, l.x)), y: Math.min(my, Math.max(-my, l.y)) };
}

export default function CambiarFoto({ quien, cerrar, listo, usar }: {
  quien: Quien; cerrar: () => void; listo: (mensaje: string) => Promise<void>; usar?: (imagen: Blob) => Promise<void>; // usar: qué hacer con la foto, si no es guardarla en la persona
}) {
  const ventana = useRef<HTMLDialogElement>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const circulo = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const desde = useRef<{ px: number; py: number; x: number; y: number } | null>(null);
  const [foto, setFoto] = useState<Elegida | null>(null);
  const [lugar, setLugar] = useState<Lugar>({ x: 0, y: 0, zoom: 1 });
  const [quitando, setQuitando] = useState(false);
  const { enviando, error, setError, enviar } = useEnvio();

  useEffect(() => { const v = ventana.current; v?.showModal(); return () => v?.close(); }, []);
  useEffect(() => () => { if (foto) URL.revokeObjectURL(foto.url); }, [foto]);

  function elegir(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setError(""); setQuitando(false);
    const url = URL.createObjectURL(f);
    const prueba = new Image();
    prueba.onload = () => {
      if (Math.min(prueba.naturalWidth, prueba.naturalHeight) < 200) {
        URL.revokeObjectURL(url);
        return setError("Esa foto es muy pequeña y se vería borrosa. Escoge una más grande.");
      }
      setLugar({ x: 0, y: 0, zoom: 1 });
      setFoto({ url, ancho: prueba.naturalWidth, alto: prueba.naturalHeight });
    };
    prueba.onerror = () => { URL.revokeObjectURL(url); setError("No se pudo abrir ese archivo. Usa una foto JPG o PNG."); };
    prueba.src = url;
  }
  const correr = (l: Partial<Lugar>) => { if (foto) setLugar((v) => acomodar(foto, { ...v, ...l })); };
  function mover(e: PointerEvent) {
    const d = desde.current, ancho = circulo.current?.clientWidth;
    if (d && ancho) correr({ x: d.x + (e.clientX - d.px) / ancho, y: d.y + (e.clientY - d.py) / ancho });
  }
  function teclas(e: KeyboardEvent) {
    const paso: Record<string, [number, number]> = { ArrowLeft: [-0.03, 0], ArrowRight: [0.03, 0], ArrowUp: [0, -0.03], ArrowDown: [0, 0.03] };
    const p = paso[e.key];
    if (!p) return;
    e.preventDefault();
    correr({ x: lugar.x + p[0], y: lugar.y + p[1] });
  }

  // Se guarda un cuadrado nuevo: así la foto pesa poco y no lleva los datos ocultos de la cámara, como el lugar donde se tomó.
  const guardar = () => void enviar(async () => {
    if (!foto || !img.current) return;
    const lienzo = document.createElement("canvas");
    lienzo.width = lienzo.height = LADO;
    const c = lienzo.getContext("2d");
    if (!c) throw new Error("SIN_LIENZO");
    const escala = (LADO / Math.min(foto.ancho, foto.alto)) * lugar.zoom;
    const w = foto.ancho * escala, h = foto.alto * escala;
    c.fillStyle = "#fff";
    c.fillRect(0, 0, LADO, LADO);
    c.imageSmoothingQuality = "high";
    c.drawImage(img.current, (LADO - w) / 2 + lugar.x * LADO, (LADO - h) / 2 + lugar.y * LADO, w, h);
    const imagen = await new Promise<Blob | null>((si) => lienzo.toBlob(si, "image/jpeg", 0.88));
    if (!imagen) throw new Error("SIN_IMAGEN");
    await (usar ? usar(imagen) : ponerFoto(quien, imagen));
    await listo("Foto guardada.");
  });
  const quitar = () => void enviar(async () => { await quitarFoto(quien); await listo("Foto quitada."); });

  const menor = foto ? Math.min(foto.ancho, foto.alto) : 1;
  return (
    <dialog ref={ventana} className="ventana" aria-labelledby="titulo-foto" onCancel={(e) => { e.preventDefault(); if (!enviando) cerrar(); }}>
      <h2 id="titulo-foto">{quien.foto ? "Cambiar foto" : "Subir foto"}</h2>
      <p>{quien.nombre}</p>
      {foto ? (
        <>
          <div ref={circulo} className="recorte" tabIndex={0} role="group" aria-label="Acomodar la foto. Usa las flechas del teclado para moverla."
            onKeyDown={teclas} onPointerMove={mover} onPointerUp={() => { desde.current = null; }} onPointerCancel={() => { desde.current = null; }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); desde.current = { px: e.clientX, py: e.clientY, x: lugar.x, y: lugar.y }; }}>
            <img ref={img} src={foto.url} alt="" draggable={false} style={{ width: `${(foto.ancho / menor) * lugar.zoom * 100}%`, height: `${(foto.alto / menor) * lugar.zoom * 100}%`,
              left: `${(0.5 + lugar.x) * 100}%`, top: `${(0.5 + lugar.y) * 100}%` }} />
          </div>
          <p className="ayuda-foto">Arrastra la foto para centrar la cara.</p>
          <label className="acercar">Acercar
            <input type="range" min={1} max={3} step={0.01} value={lugar.zoom} onChange={(e) => {
              const zoom = Number(e.target.value), k = zoom / lugar.zoom;
              correr({ zoom, x: lugar.x * k, y: lugar.y * k });
            }} />
          </label>
        </>
      ) : <Foto nombre={quien.nombre} foto={quien.foto} clase="foto enorme" />}
      {error && <p role="alert" className="alerta">{error}</p>}
      <input ref={archivo} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={elegir} />
      {quitando ? (
        <div className="botones"><button className="pill baja" onClick={quitar}>Sí, quitar la foto</button><button className="pill" onClick={() => setQuitando(false)}>No</button></div>
      ) : (
        <div className="botones">
          {foto && <button className="pill save" onClick={guardar}>Guardar foto</button>}
          <button className={`pill${foto ? " alto" : " save"}`} onClick={() => archivo.current?.click()}>{foto ? "Escoger otra" : "Escoger foto"}</button>
          {!foto && quien.foto && <button className="pill alto" onClick={() => setQuitando(true)}>Quitar foto</button>}
          <button className="pill alto" onClick={cerrar}>Cancelar</button>
        </div>
      )}
      {enviando && <Guardando />}
    </dialog>
  );
}
