import type { Metadata } from "next";
import SolicitudEmpleo from "@/components/SolicitudEmpleo";

export const metadata: Metadata = { title: "Solicitud de Empleo | Liahona Academy", description: "Envía tu solicitud para trabajar en Liahona Academy" };

export default function Pagina() {
  return <SolicitudEmpleo />;
}
