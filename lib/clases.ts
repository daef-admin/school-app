import { horario, llamar } from "@/lib/asistencia";

export type Tanda = { id: string; name: string; days: number[]; time: string; end_time: string };
export type EscuelaClases = { id: string; code: string; name: string; rooms: number; seats: number | null; slots: Tanda[] };
export type Nivel = { id: string; code: string; name: string; subject: string; cefr: string | null };
export type Maestro = { id: string; school_id: string; code: string; name: string; photo?: string | null };
export type ClaseTablero = {
  id: string; school_id: string; code: string; level_id: string; slot_id: string | null; room: string | null; capacity: number | null; starts_on: string | null;
  teacher_id: string | null; teacher: string | null; teacher_photo?: string | null; teacher_active: boolean; taken: number; waiting: number;
};
export type Tablero = { schools: EscuelaClases[]; levels: Nivel[]; teachers: Maestro[]; classes: ClaseTablero[] };
export type Ocupado = { level: string; subject: string; slot: string | null; same_subject: boolean };
export type Alumno = { id: string; code: string; name: string; photo?: string | null; no_images?: boolean };
export type Espera = Alumno & { busy: Ocupado | null };
export type Retirado = Espera & { reason: string | null; on: string | null };
export type ListaClase = { students: Alumno[]; waiting: Espera[]; left: Retirado[] };
export type Candidato = Espera & { waiting: boolean };
export type Destino = { id: string; level: string; slot: string | null; teacher: string | null };
export type FormaClase = { school_id: string; slot_id: string; level_id: string; teacher_id: string; room: string; starts_on: string };

export const verTablero = () => llamar<Tablero>("class_board");
export const verListaClase = (id: string) => llamar<ListaClase>("class_list", { p_class: id });
export const verCandidatos = (id: string) => llamar<Candidato[]>("class_candidates", { p_class: id });
export const verDestinos = (id: string, estudiante: string) => llamar<Destino[]>("move_options", { p_class: id, p_student: estudiante });
export const guardarClase = (id: string | null, f: FormaClase) => llamar<{ id: string; code: string }>("save_class", { p_class: id, p_data: f });
export const inscribir = (id: string, estudiantes: string[]) => llamar<void>("add_students", { p_class: id, p_students: estudiantes });
export const retirar = (id: string, estudiante: string, motivo: string) => llamar<void>("withdraw_student", { p_class: id, p_student: estudiante, p_reason: motivo });
export const mover = (id: string, estudiante: string, destino: string) => llamar<void>("move_student", { p_class: id, p_student: estudiante, p_to: destino });
export const anotarEspera = (id: string, estudiantes: string[]) => llamar<void>("add_to_waitlist", { p_class: id, p_students: estudiantes });
export const quitarEspera = (id: string, estudiante: string) => llamar<void>("remove_from_waitlist", { p_class: id, p_student: estudiante });
export const cerrarClase = (id: string) => llamar<void>("close_class", { p_class: id });

const DIAS = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
// "Lunes a jueves, 6:00 a 7:15 PM"
export function cuandoEs(t: Tanda): string {
  const d = [...t.days].sort((a, b) => a - b);
  const seguidos = d.length > 2 && d[d.length - 1] - d[0] === d.length - 1;
  const texto = seguidos ? `${DIAS[d[0]]} a ${DIAS[d[d.length - 1]]}` : d.map((n) => DIAS[n]).join(" y ");
  return `${texto[0].toUpperCase()}${texto.slice(1)}, ${horario(t)}`;
}

// La base usa la misma regla: dos tandas chocan si comparten un día y sus horas se cruzan.
export const seCruzan = (a: Tanda | undefined, b: Tanda | undefined) =>
  !!a && !!b && a.days.some((d) => b.days.includes(d)) && a.time < b.end_time && b.time < a.end_time;

export const materia = (s: string) => (s === "English" ? "inglés" : "tecnología");
export const porQueNo = (o: Ocupado) =>
  o.same_subject ? `Ya está en ${materia(o.subject)}: ${[o.level, o.slot].filter(Boolean).join(", ")}` : `Ya está en ${o.level} a esa misma hora`;
export const nombreNivel = (n: Nivel) => [n.name, n.cefr].filter(Boolean).join(" ");
