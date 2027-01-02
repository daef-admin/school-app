import { supabase } from "@/lib/supabase";

export type Estado = "present" | "late" | "absent_excused" | "absent_unexcused";

export type Clase = {
  id: string; code: string; level: string; cefr: string | null; subject: string;
  school: string; room: string | null; time: string | null; end_time: string | null; teacher: string | null;
};
export type Escuela = { id: string; name: string };
export type MisClases = {
  staff: { name: string; code: string; photo?: string | null } | null; today: string; classes: Clase[]; closed?: Clase[];
  admin_all: boolean; admin_schools: Escuela[];
};
export type Periodo = { name: string; starts_on: string; ends_on: string };
export type PeriodoCalendario = Periodo & { id: string; school: string | null; can_edit: boolean };

export type Estudiante = { id: string; code: string; name: string; photo?: string | null; no_images?: boolean; paused?: boolean; status: Estado | null; notes: string | null };
export type Lista = {
  status: "held" | "cancelled" | null; cancel_reason: string | null; cancel_notes: string | null; break: Periodo | null; students: Estudiante[];
};
export type FilaReporte = { code: string; name: string; present: number; late: number; excused: number; unexcused: number; notes: string | null };
export type Reporte = { cancelled: number; days: { date: string; attended: number; total: number }[]; students: FilaReporte[] };
export type Marca = { student: string; status: Estado; notes: string };

export async function llamar<T>(funcion: string, datos?: Record<string, unknown>): Promise<T> {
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

export const verReporte = (clase: string, desde: string, hasta: string) =>
  llamar<Reporte>("attendance_report", { p_class: clase, p_from: desde, p_to: hasta });

export const verCalendario = () => llamar<PeriodoCalendario[]>("school_calendar");
// Devuelve 0 si se añadió. Si ya había asistencia guardada en esas fechas, devuelve cuántos días y no añade nada hasta confirmar.
export const agregarPeriodo = (p: Periodo, escuela: string | null, confirmar: boolean) =>
  llamar<number>("add_break", { p_name: p.name, p_from: p.starts_on, p_to: p.ends_on, p_school: escuela, p_confirm: confirmar });
export const quitarPeriodo = (id: string) => llamar<void>("remove_break", { p_id: id });

export const fechaLarga = (f: string) =>
  new Date(`${f}T12:00:00`).toLocaleDateString("es-DO", { day: "numeric", month: "long", year: "numeric" });

export const sumarDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// "el 5 de enero de 2027", "del 11 al 31 de enero de 2027", "del 28 de diciembre de 2026 al 3 de enero de 2027"
export function rangoFechas(a: string, b: string): string {
  if (a === b) return `el ${fechaLarga(a)}`;
  const de = a.slice(0, 7) === b.slice(0, 7) ? String(Number(a.slice(8))) : fechaLarga(a);
  return `del ${de} al ${fechaLarga(b)}`;
}

// "6:00 a 7:15 PM", "8:00 AM a 12:00 PM"
export function horario(c: { time: string | null; end_time?: string | null }): string {
  const partes = (t: string) => {
    const [h, m] = t.split(":").map(Number);
    return [`${h % 12 || 12}:${String(m).padStart(2, "0")}`, h < 12 ? "AM" : "PM"];
  };
  if (!c.time) return "";
  const [inicio, mitad] = partes(c.time);
  if (!c.end_time) return `${inicio} ${mitad}`;
  const [fin, mitadFin] = partes(c.end_time);
  return `${inicio}${mitad === mitadFin ? "" : ` ${mitad}`} a ${fin} ${mitadFin}`;
}

export const iniciales = (nombre: string) => nombre.split(" ").slice(0, 2).map((p) => p[0]).join("");

const FRASES: Record<string, string> = {
  NAME_AND_JOB_REQUIRED: "Escribe el nombre completo y el cargo.",
  EMAIL_REQUIRED: "Para darle una cuenta hace falta su correo institucional. También puedes elegir \"Sin cuenta\".",
  OWN_ACCESS: "No puedes quitarte tu propio acceso. Pídeselo a otra persona de administración.",
  REASON_REQUIRED: "Escribe las razones.",
  NOTE_REQUIRED: "Escribe tu comentario.",
  REVIEWER_REQUIRED: "Elige a quién se la refieres.",
  METHOD_REQUIRED: "Elige cómo se lo comunicaste.",
  DATE_REQUIRED: "Pon la fecha.",
  OPINION_REQUIRED: "Marca tu opinión y escribe al menos un comentario.",
  BAD_LINK: "El enlace debe empezar con https://",
  NO_ACCOUNT_YET: "Todavía no existe una cuenta con ese correo.",
  ALREADY_LINKED: "Esa cuenta ya está unida a un empleado.",
  CLASS_INCOMPLETE: "Falta la tanda, el nivel, el maestro, el salón o la fecha.",
  ROOM_TAKEN: "Ese salón ya está ocupado a esa hora. Escoge otro.",
  TEACHER_BUSY: "Ese maestro ya tiene una clase a esa hora. Escoge otro.",
  CLASS_FULL: "No hay puestos para todos. La lista se actualizó: revisa cuántos quedan.",
  CLASS_CLOSED: "Esta clase ya está cerrada.",
  SEATS_LEFT: "Todavía hay puestos en esta clase. Añade al estudiante directamente.",
  LIST_CHANGED: "La lista de esta clase cambió mientras la mirabas. Ya está actualizada.",
  NO_STUDENTS: "Marca al menos un estudiante.",
  ADMISSION_CLOSED: "Por ahora no estamos recibiendo solicitudes.",
  STUDENT_DATA_REQUIRED: "Faltan datos del estudiante: nombre, sexo o teléfono.",
  BAD_BIRTH_DATE: "Revisa la fecha de nacimiento.",
  GUARDIAN_REQUIRED: "Por ser menor de edad, faltan datos de su madre, padre o tutor.",
  SUBJECT_REQUIRED: "Escoge al menos una materia.",
  RELIGION_REQUIRED: "Falta la pregunta de religión. Puedes escoger \"Prefiero no responder\".",
  IMAGES_REQUIRED: "Falta decir si se autorizan las fotos y videos.",
  CONSENT_REQUIRED: "Para enviarla hay que aceptar el uso de los datos.",
  FORM_CLOSED: "Por ahora no estamos recibiendo solicitudes.",
  FORM_BUSY: "Hoy recibimos muchas solicitudes. Vuelve a intentarlo mañana.",
  FORM_EXPIRED: "Pasó mucho tiempo desde que empezaste a enviarla. Presiona Enviar otra vez.",
  BAD_EMAIL: "Escribe un correo válido, como nombre@correo.com.",
  FILE_TOO_BIG: "Ese archivo pesa más de 4 MB. Usa uno más liviano.",
  BAD_FILE: "No se pudo leer ese archivo. Usa un PDF o una foto JPG o PNG.",
  UPLOAD_FAILED: "No se pudo subir un archivo. Revisa tu conexión y presiona Enviar otra vez.",
  BAD_PHOTO: "No se pudo poner esa foto. Escógela otra vez.",
  TOTAL_CHANGED: "El monto cambió mientras lo mirabas. Ya está actualizado: revísalo y vuelve a intentarlo.",
  PAY_IN_ORDER: "Primero se paga lo más viejo.",
  PAYMENT_INCOMPLETE: "Escoge qué va a pagar y la forma de pago.",
  BAD_PAID_DATE: "La fecha del banco debe ser de los últimos 31 días.",
  ALREADY_VOID: "Ese pago ya estaba anulado.",
  ACCOUNT_CHANGED: "Esta cuenta cambió mientras la mirabas. Vuelve a la lista y ábrela otra vez.",
  BAD_LAST_MONTH: "Escoge el último mes que debe pagar.",
  VOUCHER_REQUIRED: "Sube el comprobante de la transferencia o del depósito.",
  VOUCHER_UPLOAD: "No se pudo subir el comprobante. Revisa tu conexión y presiona Cobrar otra vez.",
  RECEIVER_MISSING: "Escoge quién recibe el efectivo.",
  NOTHING_TO_CLOSE: "No hay nada por cerrar en esas fechas.",
  CLOSING_AHEAD: "El cierre no puede pasar del día de hoy.",
  COUNT_REQUIRED: "Escribe el efectivo que contaste.",
  COUNT_UNEXPLAINED: "Explica por qué hay diferencia.",
  NAME_REQUIRED: "El nombre no puede quedar vacío.",
  NOTE_KIND: "Escoge de qué es la nota.",
  CONDUCT_INCOMPLETE: "Falta la gravedad, la norma, la fecha, los hechos o la medida.",
  VERSION_REQUIRED: "Antes de aplicar esa medida, escucha al estudiante y escribe su versión.",
  BAD_CONDUCT_DATE: "Revisa las fechas: no pueden ser futuras, y la familia no pudo saberlo antes de que pasara.",
  CONDUCT_IN_EXIT: "Esta falta es la razón de su salida. Primero cambia en su retiro si puede regresar.",
  CONDUCT_REQUIRED: "Primero registra la falta grave o gravísima que lo causó.",
  EVIDENCE_UPLOAD: "No se pudo subir la evidencia. Revisa tu conexión y presiona Guardar otra vez.",
  EXPLAIN_OTHER: "Escogiste Otros: explica la razón en las observaciones.",
  BAD_EXIT_DATE: "La fecha de salida debe ser de los últimos 90 días.",
  BAD_LESSON_DATE: "La fecha de la lección no puede ser futura.",
  BAD_LESSON: "Esa lección no es de esta clase. Vuelve a abrirla.",
  BAD_EVAL_DATE: "La fecha de la evaluación no puede ser futura.",
  BAD_EVALUATION: "Esa evaluación no es de esta clase. Vuelve a abrirla.",
  BAD_PAUSE_DATE: "La suspensión no puede terminar antes de hoy.",
  PAUSE_TOO_EARLY: "Solo se puede suspender cuando debe tres meses completos.",
  ALREADY_PAUSED: "Ya está suspendido.",
  RETURN_BLOCKED: "Su expediente dice que no puede regresar sin autorización. Ábrelo en Expedientes y revisa su retiro.",
  WRONG_STEP: "Esta solicitud cambió mientras la mirabas. Vuelve a la lista y ábrela otra vez.",
};

// Los avisos de la base de datos, en palabras para el maestro.
export function explicar(error: unknown): string {
  const texto = error instanceof Error ? error.message : "";
  if (texto.includes("NO_ACCESS")) return "Tu cuenta no tiene permiso para esto.";
  if (texto.includes("BAD_DATES")) return "La fecha final no puede ser antes de la inicial.";
  if (texto.includes("FUTURE_DATE")) return "No se puede pasar lista de un día que todavía no llega.";
  if (texto.includes("UNMARKED_STUDENTS")) return "La lista de la clase cambió. Recarga la página para ver a todos.";
  const ocupado = texto.match(/STUDENT_BUSY\|([^\n]+)/);
  if (ocupado) return ocupado[1];
  for (const [clave, frase] of Object.entries(FRASES)) if (texto.includes(clave)) return frase;
  return "Revisa tu conexión a internet y vuelve a intentarlo.";
}
