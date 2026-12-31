import { createClient } from "@supabase/supabase-js";
import type { Escuela } from "@/lib/asistencia";
import type { Referencia, Trabajo, Valores } from "@/lib/personal";

// El formulario público usa su propia conexión, sin cuenta. Aunque alguien de la escuela lo abra
// con su sesión iniciada, aquí siempre es un visitante: solo puede enviar.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const clave = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const visitante = url && clave ? createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "formulario" } }) : null;

export type Adjunto = { id: string; kind: string; name: string; archivo: Blob; tipo: "pdf" | "jpg" };
export type Envio = { escuela: string; datos: Valores; jobs: Trabajo[]; refs: Referencia[]; adjuntos: Adjunto[]; foto: Blob | null };
export const MAX_ADJUNTOS = 6;
const MAX_PESO = 4 * 1024 * 1024;

async function pedir<T>(funcion: string, datos?: Record<string, unknown>): Promise<T> {
  if (!visitante) throw new Error("SIN_CONEXION");
  const { data, error } = await visitante.rpc(funcion, datos);
  if (error) throw new Error(error.message);
  return data as T;
}
export const escuelasAbiertas = () => pedir<Escuela[]>("job_form");

// Las fotos de documentos se achican y se vuelven a escribir: pesan poco y no llevan los datos ocultos de la cámara.
async function achicar(f: File): Promise<Blob> {
  const dir = URL.createObjectURL(f);
  try {
    const i = await new Promise<HTMLImageElement>((bien, mal) => { const x = new Image(); x.onload = () => bien(x); x.onerror = () => mal(new Error("BAD_FILE")); x.src = dir; });
    const k = Math.min(1, 2000 / Math.max(i.naturalWidth, i.naturalHeight));
    const lienzo = document.createElement("canvas");
    lienzo.width = Math.max(1, Math.round(i.naturalWidth * k));
    lienzo.height = Math.max(1, Math.round(i.naturalHeight * k));
    const c = lienzo.getContext("2d");
    if (!c) throw new Error("BAD_FILE");
    c.fillStyle = "#fff";
    c.fillRect(0, 0, lienzo.width, lienzo.height);
    c.drawImage(i, 0, 0, lienzo.width, lienzo.height);
    const b = await new Promise<Blob | null>((si) => lienzo.toBlob(si, "image/jpeg", 0.85));
    if (!b) throw new Error("BAD_FILE");
    return b;
  } finally { URL.revokeObjectURL(dir); }
}

export async function prepararAdjunto(f: File, kind: string): Promise<Adjunto> {
  const esPdf = (await f.slice(0, 5).text()) === "%PDF-";
  const archivo = esPdf ? new Blob([f], { type: "application/pdf" }) : await achicar(f);
  if (archivo.size > MAX_PESO) throw new Error("FILE_TOO_BIG");
  return { id: crypto.randomUUID(), kind, name: f.name.slice(0, 120), archivo, tipo: esPdf ? "pdf" : "jpg" };
}

// Si se cae la conexión a mitad del envío, al reintentar sigue con el mismo permiso y no vuelve a subir lo que ya llegó.
let permiso: { id: string; escuela: string; subidos: Map<Blob, string> } | null = null;
export async function enviarSolicitud(e: Envio): Promise<void> {
  if (!visitante) throw new Error("SIN_CONEXION");
  if (permiso?.escuela !== e.escuela) permiso = { id: await pedir<string>("start_job_application", { p_school: e.escuela }), escuela: e.escuela, subidos: new Map() };
  const p = permiso!;
  const subir = async (b: Blob, kind: string, tipo: string) => {
    const ya = p.subidos.get(b);
    if (ya) return ya;
    const ruta = `${p.id}/${kind}/${crypto.randomUUID()}.${tipo}`;
    const { error } = await visitante!.storage.from("applications").upload(ruta, b, { contentType: tipo === "pdf" ? "application/pdf" : "image/jpeg" });
    // Un rechazo aquí es que el permiso venció: el próximo intento pide uno nuevo.
    if (error) { if (/policy|unauthorized/i.test(error.message)) permiso = null; throw new Error("UPLOAD_FAILED"); }
    p.subidos.set(b, ruta);
    return ruta;
  };
  try {
    const foto = e.foto && await subir(e.foto, "photo", "jpg");
    const files = [];
    for (const a of e.adjuntos) files.push({ kind: a.kind, name: a.name, path: await subir(a.archivo, a.kind, a.tipo) });
    await pedir<void>("send_job_application", { p_ticket: p.id, p_data: { ...e.datos, jobs: e.jobs, refs: e.refs, consent: true }, p_files: files, p_photo: foto });
    permiso = null;
  } catch (x) {
    if (x instanceof Error && x.message.includes("FORM_EXPIRED")) permiso = null;
    throw x;
  }
}
