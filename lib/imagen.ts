// Dibuja una lámina horizontal de 1920 x 1080 con los totales, sin nombres de estudiantes, y la descarga.
type Lamina = {
  titulo: string; periodo: string; total: number; pie: string; archivo: string;
  totales: { texto: string; color: string; n: number; pct: number }[];
};

const cargar = (src: string) => new Promise<HTMLImageElement>((bien, mal) => {
  const i = new Image();
  i.onload = () => bien(i);
  i.onerror = mal;
  i.src = src;
});

export async function imagenReporte(l: Lamina) {
  const [banda, logo] = await Promise.all([cargar("/encabezado.jpg"), cargar("/logo.png"), document.fonts.ready]);
  const lienzo = document.createElement("canvas");
  lienzo.width = 1920;
  lienzo.height = 1080;
  const c = lienzo.getContext("2d");
  if (!c) throw new Error("SIN_LIENZO");
  const letra = getComputedStyle(document.body).fontFamily;
  const texto = (t: string, x: number, y: number, tamano: number, peso: number, color: string, lado: CanvasTextAlign = "left", ancho?: number) => {
    c.font = `${peso} ${tamano}px ${letra}`;
    c.fillStyle = color;
    c.textAlign = lado;
    c.fillText(t, x, y, ancho);
  };
  c.fillStyle = "#fff";
  c.fillRect(0, 0, 1920, 1080);
  const alto = (banda.width * 210) / 1920;
  c.drawImage(banda, 0, Math.max((banda.height - alto) / 2, 0), banda.width, Math.min(alto, banda.height), 0, 0, 1920, 210);
  c.fillStyle = "#fff";
  c.beginPath(); c.arc(105, 105, 81, 0, 7); c.fill();
  c.save();
  c.beginPath(); c.arc(105, 105, 74, 0, 7); c.clip();
  c.drawImage(logo, 31, 31, 148, 148);
  c.restore();
  texto(l.titulo, 222, 108, 72, 700, "#fff", "left", 1080);
  texto(l.periodo[0].toUpperCase() + l.periodo.slice(1), 226, 162, 34, 400, "#fff");

  let desde = -Math.PI / 2;
  c.lineWidth = 104;
  for (const t of l.totales) {
    const parte = (t.pct / 100) * 2 * Math.PI;
    if (!parte) continue;
    c.strokeStyle = t.color;
    c.beginPath(); c.arc(396, 578, 213, desde, desde + Math.max(parte - 0.012, 0.004)); c.stroke();
    desde += parte;
  }
  texto(`${l.total}%`, 396, 596, String(l.total).length > 3 ? 92 : 114, 700, "#0b1338", "center");
  texto("asistió", 396, 654, 44, 400, "#0b1338", "center");
  l.totales.forEach((t, i) => {
    const y = 440 + i * 92;
    texto(t.texto, 800, y + 12, 34, 600, "#0b1338");
    c.fillStyle = "#eef0f6";
    c.beginPath(); c.roundRect(1130, y - 26, 480, 52, 26); c.fill();
    if (t.pct) {
      c.save();
      c.beginPath(); c.roundRect(1130, y - 26, 480, 52, 26); c.clip();
      c.fillStyle = t.color;
      c.fillRect(1130, y - 26, Math.max(4.8 * t.pct, 8), 52);
      c.restore();
    }
    texto(`${t.pct}% · ${t.n}`, 1824, y + 12, 34, 700, "#0b1338", "right");
  });
  texto(l.pie, 96, 990, 30, 400, "#4a5371", "left", 1728);

  const blob = await new Promise<Blob | null>((listo) => lienzo.toBlob(listo, "image/png"));
  if (!blob) throw new Error("SIN_IMAGEN");
  const enlace = document.createElement("a");
  enlace.href = URL.createObjectURL(blob);
  enlace.download = l.archivo;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 10000);
}
