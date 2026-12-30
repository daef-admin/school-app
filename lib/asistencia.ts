import { supabase } from "@/lib/supabase";

export type Estado = "present" | "late" | "absent_excused" | "absent_unexcused";

export type Clase = {
  id: string; code: string; level: string; cefr: string | null; subject: string;
  school: string; room: string | null; time: string | null;
};
export type Escuela = { id: string; name: string };
export type MisClases = {
  staff: { name: string; code: string } | null; today: string; classes: Clase[];
  admin_all: boolean; admin_schools: Escuela[];
};
export type Periodo = { name: string; starts_on: string; ends_on: string };
export type PeriodoCalendario = Periodo & { id: string; school: string | null; can_edit: boolean };

export type Estudiante = { id: string; code: string; name: string; status: Estado | null; notes: string | null };
export type Lista = {
  status: "held" | "cancelled" | null; cancel_reason: string | null; cancel_notes: string | null; break: Periodo | null; students: Estudiante[];
};
export type Marca = { student: string; status: Estado; notes: string };

async function llamar<T>(funcion: string, datos?: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("SIN_CONEXION");
  const { data, error } = await supabase.rpc(funcion, datos);
  if (error) throw new Error(error.message);
  return data as T;
}

export const misClases = () => llamar<MisClases>("my_classes");
export const verLista = (clase: string, fecha: string) => llamar<Lista>("attendance_sheet", { p_class: clase, p_date: fecha });
export const guardarAsistencia = (clase: string, fecha: string, marcas: Marca[]) =>
  llamar<void>("save_attendance", { p_class: clase, p_date: fecha, p_marks: marcas });
export const cancelarDia = (clase: string, fecha: string, motivo: string, detalle: string) =>
  llamar<void>("cancel_class_day", { p_class: clase, p_date: fecha, p_reason: motivo, p_notes: detalle });

export const verCalendario = () => llamar<PeriodoCalendario[]>("school_calendar");
// Devuelve 0 si se añadió. Si ya había asistencia guardada en esas fechas, devuelve cuántos días y no añade nada hasta confirmar.
export const agregarPeriodo = (p: Periodo, escuela: string | null, confirmar: boolean) =>
  llamar<number>("add_break", { p_name: p.name, p_from: p.starts_on, p_to: p.ends_on, p_school: escuela, p_confirm: confirmar });
export const quitarPeriodo = (id: string) => llamar<void>("remove_break", { p_id: id });

export const fechaLarga = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString("es-DO", { day: "numeric", month: "long", year: "numeric" });

export const iniciales = (nombre: string) => nombre.split(" ").slice(0, 2).map((p) => p[0]).join("");

// Los avisos de la base de datos, en palabras para el maestro.
export function explicar(error: unknown): string {
  const texto = error instanceof Error ? error.message : "";
  if (texto.includes("NO_ACCESS")) return "Tu cuenta no tiene permiso para esto.";
  if (texto.includes("FUTURE_DATE")) return "No se puede pasar lista de un día que todavía no llega.";
  if (texto.includes("UNMARKED_STUDENTS")) return "La lista de la clase cambió. Recarga la página para ver a todos.";
  return "Revisa tu conexión a internet y vuelve a intentarlo.";
}
