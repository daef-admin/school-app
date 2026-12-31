import type { Metadata } from "next";
import SolicitudAdmision from "@/components/SolicitudAdmision";

export const metadata: Metadata = { title: "Solicitud de Admisión | Liahona Academy", description: "Solicita tu admisión en Liahona Academy" };

export default function Pagina() {
  return <SolicitudAdmision />;
}
