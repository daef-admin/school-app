import { llamar } from "@/lib/asistencia";
import { supabase } from "@/lib/supabase";

export type Acceso = "none" | "teacher" | "school_admin";
export type Etapa = "new" | "interview" | "review" | "decision" | "hiring" | "hired" | "waiting" | "declined";
export type Avisos = { is_reviewer: boolean; reviews_pending: number; applications_new: number; admissions_new?: number; opinions_ready: number; interviews_to_schedule?: number };
export type Trabajo = { company?: string; role?: string; period?: string; duties?: string };
export type Referencia = { name?: string; relation?: string; phone?: string };
export type Documento = { id: string; kind: string; name: string; path: string; verified?: boolean };
export type Persona = {
  national_id: string | null; birth_date: string | null; marital_status: string | null; phone: string | null; address: string | null;
  emergency_contact: string | null; degree: string | null; institution: string | null; graduation_year: string | null;
  languages: string | null; certifications: string | null; jobs: Trabajo[]; refs: Referencia[]; documents: Documento[];
};
export type Empleado = {
  id: string; code: string; name: string; photo?: string | null; job: string | null; school: string; school_id: string; active: boolean; teaches: boolean;
  access: Acceso; has_account: boolean; ended_on: string | null; classes: number;
};
export type Ficha = Persona & {
  id: string; code: string; name: string; photo_path: string | null; job: string | null; school: string; school_id: string; active: boolean; teaches: boolean;
  access: Acceso; has_account: boolean; work_email: string | null; contract_type: string | null; started_on: string | null;
  ended_on: string | null; end_reason: string | null; notes: { note: string; by: string; at: string }[];
};
export type Solicitud = { id: string; name: string; position: string; school: string; stage: Etapa; created_at: string; reviewer: string | null; photo?: string | null; pending?: "new" | "interview" | "decision" | null };
export type Evento = { kind: string; detail: string | null; by: string; at: string };
export type DetalleSolicitud = Persona & {
  id: string; school_id: string; school: string; full_name: string; position: string; email: string | null; stage: Etapa;
  stage_before: Etapa | null; photo_path: string | null; created_at: string; interview_at: string | null; interview_note: string | null; reviewer_id: string | null; reviewer: string | null;
  recommends: boolean | null; liked: string | null; to_improve: string | null; staff_code: string | null; events: Evento[];
};
export type Revision = Pick<Persona, "phone" | "degree" | "institution" | "graduation_year" | "languages" | "certifications" | "jobs" | "refs" | "documents"> & {
  id: string; name: string; position: string; school: string; pending: boolean; photo_path: string | null; email: string | null; admin_note: string | null;
  review_at: string | null; review_link: string | null; recommends: boolean | null; liked: string | null; to_improve: string | null;
};
export type Entrevistador = { profile_id: string; name: string };
export type Guardado = { id?: string; code?: string; same_name?: { code: string; name: string }[] };
export type Valores = Record<string, string>;

export const verAvisos = () => llamar<Avisos>("my_notices");
export const verEmpleados = () => llamar<Empleado[]>("staff_directory");
export const verFicha = (id: string) => llamar<Ficha>("staff_profile", { p_staff: id });
// Si ya hay alguien con ese nombre no guarda nada y devuelve same_name, hasta confirmar.
export const guardarEmpleado = (id: string | null, v: Valores, confirmar: boolean) =>
  llamar<Guardado>("save_staff", { p_staff: id, p_data: { ...v, teaches: v.teaches === "si" }, p_confirm: confirmar });
export const darDeBaja = (id: string, dia: string, motivo: string) => llamar<void>("end_staff", { p_staff: id, p_last_day: dia, p_reason: motivo });
export const reactivar = (id: string) => llamar<void>("restore_staff", { p_staff: id });
export const anotar = (id: string, nota: string) => llamar<void>("add_staff_note", { p_staff: id, p_note: nota });
export const unirCuenta = (id: string) => llamar<void>("link_staff_account", { p_staff: id });

export const verSolicitudes = () => llamar<Solicitud[]>("applications");
export const verSolicitud = (id: string) => llamar<DetalleSolicitud>("application_detail", { p_app: id });
export const moverSolicitud = (id: string, paso: string, datos: Valores = {}) => llamar<void>("move_application", { p_app: id, p_step: paso, p_data: datos });
export const guardarNota = (id: string, nota: string) => llamar<void>("save_interview_note", { p_app: id, p_note: nota });
export const contratar = (id: string, v: Valores, confirmar: boolean) =>
  llamar<Guardado>("hire_application", { p_app: id, p_data: { ...v, teaches: v.teaches === "si" }, p_confirm: confirmar });
export const verificar = (id: string, ok: boolean) => llamar<void>("verify_document", { p_doc: id, p_ok: ok });

export type Formulario = { id: string; name: string; open: boolean };
export const verFormularios = () => llamar<Formulario[]>("job_form_status");
export const abrirFormulario = (escuela: string, abierto: boolean) => llamar<void>("open_job_form", { p_school: escuela, p_open: abierto });
// Borra los archivos de quien empezó a enviar y nunca terminó.
export async function limpiarAbandonados(): Promise<void> {
  const rutas = await llamar<string[]>("abandoned_files");
  if (rutas.length) await supabase?.storage.from("applications").remove(rutas);
}

export const verEntrevistas = () => llamar<Revision[]>("my_reviews");
export const citarEntrevista = (id: string, cuando: string, enlace: string) => llamar<void>("schedule_review", { p_app: id, p_at: cuando, p_link: enlace });
export const enviarOpinion = (id: string, si: boolean, gusto: string, mejorar: string) =>
  llamar<void>("send_review", { p_app: id, p_recommends: si, p_liked: gusto, p_to_improve: mejorar });

export async function verEntrevistadores(): Promise<Entrevistador[]> {
  if (!supabase) throw new Error("SIN_CONEXION");
  const { data, error } = await supabase.from("reviewers").select("profile_id, name").eq("active", true).order("name");
  if (error) throw new Error(error.message);
  return (data ?? []) as Entrevistador[];
}

// La hora siempre es la de República Dominicana, que no cambia en el año.
const ZONA = "America/Santo_Domingo";
export const cuando = (fecha: string, hora: string) => `${fecha}T${hora}:00-04:00`;
export const diaDe = (momento: string) => new Date(momento).toLocaleDateString("es-DO", { timeZone: ZONA, day: "numeric", month: "long", year: "numeric" });
export const diaYHora = (momento: string) =>
  `${diaDe(momento)}, ${new Date(momento).toLocaleTimeString("es-DO", { timeZone: ZONA, hour: "numeric", minute: "2-digit" })}`;
export const partesDe = (momento: string | null) => {
  if (!momento) return { fecha: "", hora: "" };
  const local = new Date(new Date(momento).getTime() - 4 * 3600000).toISOString();
  return { fecha: local.slice(0, 10), hora: local.slice(11, 16) };
};
