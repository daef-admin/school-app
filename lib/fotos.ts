import { llamar } from "@/lib/asistencia";
import { supabase } from "@/lib/supabase";

// Las fotos viven en un almacén privado. No usamos enlaces: cada foto se pide con la cuenta de quien está mirando
// y la base decide si puede verla. Aquí solo se recuerdan mientras la página está abierta.
export type Quien = { tipo: "staff" | "student"; id: string; escuela: string; nombre: string; foto: string | null };

// Las fotos y los documentos de una solicitud de empleo están en otro almacén: permiso/photo/archivo.jpg
const ES_SOLICITUD = /^[^/]+\/(photo|cv|degree|work|training|other)\/[^/]+$/;
// Los comprobantes de pago, en otro: escuela/voucher/estudiante/archivo.jpg
// y la evidencia de una falta, en el suyo: escuela/conduct/estudiante/archivo.jpg
const almacen = (ruta: string) => (/^[^/]+\/voucher\//.test(ruta) ? "vouchers" : /^[^/]+\/conduct\//.test(ruta) ? "conduct" : ES_SOLICITUD.test(ruta) ? "applications" : "photos");

const guardadas = new Map<string, Promise<string>>();

export function verFoto(ruta: string): Promise<string> {
  const ya = guardadas.get(ruta);
  if (ya) return ya;
  const pedida = (async () => {
    if (!supabase) throw new Error("SIN_CONEXION");
    const { data, error } = await supabase.storage.from(almacen(ruta)).download(ruta);
    if (error || !data) throw new Error("SIN_FOTO");
    return URL.createObjectURL(data);
  })();
  guardadas.set(ruta, pedida);
  // Si falla, se olvida, para poder pedirla otra vez.
  pedida.catch(() => { if (guardadas.get(ruta) === pedida) guardadas.delete(ruta); });
  return pedida;
}

function olvidar(ruta: string) {
  guardadas.get(ruta)?.then((u) => URL.revokeObjectURL(u)).catch(() => undefined);
  guardadas.delete(ruta);
}
export const olvidarFotos = () => { for (const ruta of [...guardadas.keys()]) olvidar(ruta); };

async function borrar(ruta: string | null) {
  if (ruta) await supabase?.storage.from("photos").remove([ruta]).catch(() => undefined);
}

// Primero sube el archivo, después lo pone en la persona y al final borra el anterior: si algo falla, no se pierde la foto que había.
export async function ponerFoto(q: Quien, imagen: Blob): Promise<void> {
  if (!supabase) throw new Error("SIN_CONEXION");
  const ruta = `${q.escuela}/${q.tipo}/${q.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage.from("photos").upload(ruta, imagen, { contentType: "image/jpeg" });
  if (error) throw new Error(error.message);
  let anterior: string | null;
  try {
    anterior = await llamar<string | null>("set_photo", { p_kind: q.tipo, p_person: q.id, p_path: ruta });
  } catch (e) {
    await borrar(ruta);
    throw e;
  }
  await borrar(anterior);
}

// La ventana se abre antes de pedir el archivo, porque después el navegador la bloquearía.
export async function abrirArchivo(ruta: string): Promise<void> {
  const ventana = window.open("", "_blank");
  try {
    if (!supabase || !ventana) throw new Error("SIN_VENTANA");
    ventana.opener = null;
    const { data, error } = await supabase.storage.from(almacen(ruta)).download(ruta);
    if (error || !data) throw new Error("SIN_ARCHIVO");
    const url = URL.createObjectURL(new Blob([data], { type: ruta.endsWith(".pdf") ? "application/pdf" : "image/jpeg" }));
    ventana.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    ventana?.close();
    throw e;
  }
}

// Al contratar, la foto de la solicitud se copia a la ficha del empleado.
export async function copiarFoto(ruta: string, q: Quien): Promise<void> {
  if (!supabase) throw new Error("SIN_CONEXION");
  const { data, error } = await supabase.storage.from(almacen(ruta)).download(ruta);
  if (error || !data) throw new Error("SIN_FOTO");
  await ponerFoto(q, data);
}

export async function quitarFoto(q: Quien): Promise<void> {
  await borrar(await llamar<string | null>("set_photo", { p_kind: q.tipo, p_person: q.id, p_path: null }));
}
