"use client";

import { useEffect, useRef, useState } from "react";
import { iniciales } from "@/lib/asistencia";
import { verFoto } from "@/lib/fotos";

// El círculo de una persona, igual en todas las pantallas: su foto o, si no tiene, sus iniciales.
// La foto se pide solo cuando el círculo está por verse, para que las listas largas abran rápido.
export default function Foto({ nombre, foto, clase = "foto", letras }: { nombre: string; foto?: string | null; clase?: string; letras?: string }) {
  const circulo = useRef<HTMLSpanElement>(null);
  const [imagen, setImagen] = useState<{ ruta: string; url: string } | null>(null);

  useEffect(() => {
    if (!foto || !circulo.current) return;
    let vigente = true;
    const mira = new IntersectionObserver((vistos) => {
      if (!vistos.some((v) => v.isIntersecting)) return;
      mira.disconnect();
      verFoto(foto).then((url) => { if (vigente) setImagen({ ruta: foto, url }); }).catch(() => undefined);
    }, { rootMargin: "300px" });
    mira.observe(circulo.current);
    return () => { vigente = false; mira.disconnect(); };
  }, [foto]);

  return (
    <span ref={circulo} className={`${clase} retrato`} aria-hidden="true">
      {letras ?? iniciales(nombre)}
      {foto && imagen?.ruta === foto && <img src={imagen.url} alt="" />}
    </span>
  );
}

export const Camara = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#1a38d6" /><path d="M8.6 8.4 9.7 7h4.6l1.1 1.4H17a1.4 1.4 0 0 1 1.4 1.4v5.4a1.4 1.4 0 0 1-1.4 1.4H7a1.4 1.4 0 0 1-1.4-1.4V9.8A1.4 1.4 0 0 1 7 8.4z" fill="#fff" /><circle cx="12" cy="12.4" r="2.3" fill="#1a38d6" /></svg>
);

// El mismo círculo, para quien puede cambiar la foto: se toca y se abre la ventana. La cámara avisa que se puede.
export function BotonFoto({ nombre, foto, clase, abrir }: { nombre: string; foto?: string | null; clase: string; abrir: () => void }) {
  const texto = foto ? "Cambiar foto" : "Subir foto";
  return (
    <button type="button" className="boton-foto" aria-label={`${texto} de ${nombre}`} title={texto} onClick={abrir}>
      <Foto nombre={nombre} foto={foto} clase={clase} />
      <Camara />
    </button>
  );
}
