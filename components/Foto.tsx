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
