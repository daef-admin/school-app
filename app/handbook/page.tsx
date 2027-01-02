"use client";

import Handbook from "@/components/Handbook";
import Puerta from "@/components/Puerta";

export default function Pagina() {
  return <Puerta adentro={(usuario) => <Handbook key={usuario} />} />;
}
