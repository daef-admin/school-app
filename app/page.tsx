"use client";

import Puerta from "@/components/Puerta";
import Sistema from "@/components/Sistema";

export default function Pagina() {
  return <Puerta adentro={(usuario) => <Sistema key={usuario} />} />;
}
