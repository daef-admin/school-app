import { llamar } from "@/lib/asistencia";
import { supabase } from "@/lib/supabase";
import type { Tanda } from "@/lib/clases";
import type { Evento } from "@/lib/personal";
import { pedir } from "@/lib/visitante";

export type EtapaAdmision = "new" | "visit" | "waiting" | "accepted" | "declined";
export type EscuelaAdmision = { id: string; name: string; slots: Tanda[]; congregations: string[] };
export type FormaAdmision = {
  name: string; birth_date: string; gender: string; national_id: string; phone: string; email: string; address: string; emergency_contact: string;
  guardian_name: string; guardian_relation: string; guardian_phone: string; guardian_id: string;
  subjects: string[]; slot_id: string; experience: boolean; wants_test: boolean; returning_student: boolean;
  schooling: string; internet: string; devices: string[]; religion: string; congregation: string; images_ok: boolean | null;
};
export const VACIA: FormaAdmision = {
  name: "", birth_date: "", gender: "", national_id: "", phone: "", email: "", address: "", emergency_contact: "", guardian_name: "", guardian_relation: "", guardian_phone: "", guardian_id: "",
  subjects: [], slot_id: "", experience: false, wants_test: false, returning_student: false, schooling: "", internet: "", devices: [], religion: "", congregation: "", images_ok: null,
};
export type Admision = { id: string; name: string; school: string; stage: EtapaAdmision; created_at: string; subjects: string[]; birth_date: string; visit_at: string | null; photo: string | null; code: string | null };
type Nulo<T> = { [K in keyof T]: T[K] | null };
export type DetalleAdmision = Nulo<Omit<FormaAdmision, "name" | "birth_date" | "subjects" | "devices">> & {
  id: string; school_id: string; school: string; stage: EtapaAdmision; stage_before: EtapaAdmision | null; created_at: string; full_name: string; birth_date: string; minor: boolean;
  subjects: string[]; devices: string[]; slot: string | null; slots: Tanda[]; congregations: string[]; consent_at: string; consent_by: string; visit_at: string | null; test_result: string | null;
  student_id: string | null; student_code: string | null; photo: string | null; events: Evento[];
};
export type Parecido = { id: string; code: string; name: string; birth_date: string | null; active: boolean; may_return?: "si" | "autorizacion" | "no" };
export type Aprobado = { id?: string; code?: string; same?: Parecido[] };

export const escuelasAdmision = () => pedir<EscuelaAdmision[]>("admission_form");
export const enviarAdmision = (escuela: string, f: FormaAdmision) => pedir<void>("send_admission", { p_school: escuela, p_data: { ...f, consent: true } });

export const verAdmisiones = () => llamar<Admision[]>("admissions");
export const verAdmision = (id: string) => llamar<DetalleAdmision>("admission_detail", { p_id: id });
export const moverAdmision = (id: string, paso: string, datos: Record<string, string> = {}) => llamar<void>("move_admission", { p_id: id, p_step: paso, p_data: datos });
export const corregirAdmision = (id: string, f: FormaAdmision) => llamar<void>("correct_admission", { p_id: id, p_data: f });
export const aprobarAdmision = (id: string, estudiante: string | null, confirmar: boolean) => llamar<Aprobado>("accept_admission", { p_id: id, p_student: estudiante, p_confirm: confirmar });
export const verFormulariosAdmision = () => llamar<{ id: string; name: string; open: boolean }[]>("admission_form_status");
export const abrirAdmision = (escuela: string, abierto: boolean) => llamar<void>("open_admission_form", { p_school: escuela, p_open: abierto });

// Para encontrar a quien estudió antes, aunque la familia haya escrito el nombre de otra forma.
export async function buscarEstudiantes(escuela: string, texto: string): Promise<Parecido[]> {
  if (!supabase) throw new Error("SIN_CONEXION");
  const { data, error } = await supabase.from("students").select("id, student_code, full_name, status").eq("school_id", escuela).order("student_code").limit(5000);
  if (error) throw new Error(error.message);
  const palabras = plano(texto).split(" ");
  return ((data ?? []) as { id: string; student_code: string; full_name: string; status: string }[])
    .filter((s) => palabras.every((p) => plano(`${s.full_name} ${s.student_code}`).includes(p))).slice(0, 10)
    .map((s) => ({ id: s.id, code: s.student_code, name: s.full_name, birth_date: null, active: s.status === "active" }));
}
const plano = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
// Dos solicitudes sin resolver con el mismo nombre y la misma fecha de nacimiento son de la misma persona.
export const repetida = (x: Admision, todas: Admision[]) => ["new", "visit", "waiting"].includes(x.stage)
  && todas.some((y) => y.id !== x.id && y.stage !== "declined" && y.school === x.school && y.birth_date === x.birth_date && plano(y.name) === plano(x.name));

export function formaDe(d: DetalleAdmision): FormaAdmision {
  const f = { ...VACIA } as Record<string, unknown>;
  for (const k of Object.keys(VACIA)) f[k] = (d as unknown as Record<string, unknown>)[k] ?? f[k];
  return { ...(f as FormaAdmision), name: d.full_name };
}

export function edad(nacio: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nacio)) return null;
  const [a, m, d] = nacio.split("-").map(Number);
  const hoy = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Santo_Domingo" }));
  const n = hoy.getFullYear() - a - (hoy.getMonth() + 1 < m || (hoy.getMonth() + 1 === m && hoy.getDate() < d) ? 1 : 0);
  return n >= 0 && n <= 120 ? n : null;
}
export const esMenor = (nacio: string) => { const e = edad(nacio); return e !== null && e < 18; };

export const RELIGIONES = [
  { valor: "lds", texto: "Miembro de La Iglesia de Jesucristo de los Santos de los Últimos Días" }, { valor: "other", texto: "Otra religión" },
  { valor: "none", texto: "Ninguna religión" }, { valor: "private", texto: "Prefiero no responder" },
];
export const MATERIAS = [{ valor: "English", texto: "Inglés" }, { valor: "Tecnología", texto: "Tecnología" }];
export const nombresMaterias = (xs: string[]) => MATERIAS.filter((m) => xs.includes(m.valor)).map((m) => m.texto).join(" y ");

// Lo que falta en cada parte, con las mismas reglas de la base. Vacío = puede seguir.
export function falta(parte: string, f: FormaAdmision, congregaciones: string[]): string {
  const lista = (xs: (string | false)[]) => { const q = xs.filter(Boolean); return q.length ? `Falta ${q.join(", ")}.` : ""; };
  const menor = esMenor(f.birth_date);
  if (parte === "estudiante") {
    const e = edad(f.birth_date);
    const q = lista([!f.name.trim() && "el nombre", !f.birth_date && "la fecha de nacimiento", !f.gender && "el sexo", e !== null && !menor && !f.phone.trim() && "el teléfono"]);
    if (q) return q;
    if (e === null || e < 4 || e > 99) return "Revisa la fecha de nacimiento.";
    if (f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email.trim())) return "Escribe un correo válido, como nombre@correo.com, o déjalo vacío.";
    return "";
  }
  if (parte === "familia") return menor ? lista([!f.guardian_name.trim() && "el nombre", !f.guardian_relation && "el parentesco", !f.guardian_phone.trim() && "el teléfono", !f.guardian_id.trim() && "la cédula"]) : "";
  if (parte === "estudios") return f.subjects.length ? "" : "Escoge al menos una materia.";
  return lista([!f.religion && "la pregunta de religión", f.religion === "lds" && congregaciones.length > 0 && !f.congregation && "la congregación", f.images_ok === null && "decir si autorizas las fotos y videos"]);
}
