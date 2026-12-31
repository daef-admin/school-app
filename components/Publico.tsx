import type { ReactNode } from "react";

// El marco de las páginas que se abren desde fuera: el mismo encabezado de la aplicación, sin ninguna persona en la parte roja.
export default function Publico({ titulo, texto, children }: { titulo: string; texto: string; children: ReactNode }) {
  return (
    <>
      <header className="head">
        <div className="bar">
          <img className="logo" src="/logo.png" alt="Liahona Academy" />
          <div className="head-texto"><h1 className="title">{titulo}</h1><p className="sub">{texto}</p></div>
        </div>
      </header>
      <main className="wrap publico">{children}</main>
    </>
  );
}
