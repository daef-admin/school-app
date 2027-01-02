import { fechaLarga, llamar } from "@/lib/asistencia";
import type { Adjunto } from "@/lib/empleo";
import type { Valores } from "@/lib/personal";
import { supabase } from "@/lib/supabase";

export type AvisoPago = "bien" | "aviso" | "pausa";   // dos meses completos sin pagar = aviso; tres = se pueden pausar las clases
export type Regreso = "si" | "autorizacion" | "no";
export type EnLista = { id: string; code: string; name: string; photo: string | null; school: string; active: boolean; paused: boolean; pay_alert: AvisoPago; classes: string[] };
export type ClaseSuya = { id: string; code: string; level: string; subject: string; room: string | null; teacher: string | null; teacher_photo: string | null; slot: string | null; days: number[] | null; time: string | null; end_time: string | null; since: string | null };
export type Asistio = { total: number; present: number; late: number; excused: number; unexcused: number };
export type Familiar = { id: string; name: string; relationship: string | null; phone: string | null; primary: boolean };
export type Nota = { id: string; kind: string; body: string; by: string; at: string; teachers_see?: boolean; mine?: boolean };
export type Nivel = "leve" | "grave" | "gravisima";
export type Falta = {
  id: string; level: Nivel; letter: string; rule: string; happened_on: string; reported_by: string | null; facts: string; student_version: string | null; measure: string;
  family_told_on: string | null; evidence: string | null; by: string; at: string; voided_at: string | null; voided_by: string | null; void_reason: string | null;
};
export type Salida = {
  id: string; code: string; kind: "familia" | "disciplina"; left_on: string; last_month: string; reason: string; told_by: string | null; notes: string | null; may_return: Regreso; owed: number;
  entered_on: string | null; classes: string[]; by: string; at: string; student: string; student_code: string; school: string; minor: boolean; guardian: Familiar | null;
};
export type Pausa = { id: string; kind: "pago" | "conducta"; starts_on: string; until: string | null; notes: string; by: string };
export type Expediente = {
  id: string; school_id: string; school: string; code: string; name: string; photo: string | null; active: boolean; no_images: boolean; images_asked: boolean; today: string;
  birth_date: string | null; age: number | null; minor: boolean; gender: string | null; phone: string | null; email: string | null; address: string | null; emergency_contact: string | null;
  people: Familiar[]; classes: ClaseSuya[]; attendance: Asistio; since: string | null;
  money: { due: number; old: number; overdue: boolean; months_behind: number; alert: AvisoPago };
  pauses: Pausa[]; notes: Nota[]; conduct: Falta[]; exits: Salida[]; history: { on: string; what: string; detail: string | null }[];
};
export type Delicado = { national_id: string | null; education: string | null; religion: string | null; congregation: string | null; people: { name: string; national_id: string | null }[] };
export type MiEstudiante = { id: string; code: string; name: string; photo: string | null; no_images: boolean; paused: boolean; classes: ClaseSuya[] };
export type Tarjeta = MiEstudiante & { age: number | null; attendance: Asistio; emergency: { other: string | null; people: Familiar[] }; notes: Nota[] };
export type Normas = { rules: { level: Nivel; letter: string; name: string }[]; measures: { level: Nivel; name: string; needs_version: boolean }[] };

export const verDirectorio = () => llamar<EnLista[]>("student_directory");
export const verExpediente = (id: string) => llamar<Expediente | null>("student_file", { p_student: id });
// Cada vez que alguien lo abre, queda escrito quién y cuándo.
export const verDelicado = (id: string) => llamar<Delicado>("student_sensitive", { p_student: id });
export const verMisEstudiantes = () => llamar<MiEstudiante[]>("my_students");
export const verTarjeta = (id: string) => llamar<Tarjeta | null>("student_card", { p_student: id });
export const verNormas = () => llamar<Normas>("conduct_options");

export const anotarEstudiante = (id: string, tipo: string, nota: string, maestros: boolean) => llamar<void>("add_student_note", { p_student: id, p_kind: tipo, p_body: nota, p_teachers_see: maestros });
export const quitarNota = (id: string) => llamar<void>("remove_student_note", { p_id: id });
export const corregirEstudiante = (id: string, v: Valores) => llamar<void>("correct_student", { p_student: id, p_data: v });
export const guardarFalta = (falta: string, estudiante: string, v: Valores) => llamar<void>("save_conduct", { p_id: falta, p_student: estudiante, p_data: v });
export const decidirFalta = (falta: string, version: string, medida: string, aviso: string) => llamar<void>("decide_conduct", { p_id: falta, p_version: version, p_measure: medida, p_family_told_on: aviso || null });
export const anularFalta = (falta: string, motivo: string) => llamar<void>("void_conduct", { p_id: falta, p_reason: motivo });
export const pausar = (id: string, tipo: Pausa["kind"], hasta: string, nota: string) => llamar<void>("pause_student", { p_student: id, p_kind: tipo, p_until: hasta || null, p_notes: nota });
export const quitarPausa = (pausa: string, motivo: string) => llamar<void>("lift_pause", { p_id: pausa, p_why: motivo });
export const retirarDeLaAcademia = (id: string, v: Valores) => llamar<Salida>("withdraw_from_school", { p_student: id, p_data: v });
export const cambiarRegreso = (id: string, regla: Regreso, motivo: string) => llamar<void>("set_return", { p_student: id, p_rule: regla, p_why: motivo });

// La evidencia va a su propio almacén privado. Si la falta no llega a guardarse, se puede quitar; una que ya se usó, no.
export async function subirEvidencia(escuela: string, estudiante: string, a: Adjunto): Promise<string> {
  if (!supabase) throw new Error("SIN_CONEXION");
  const ruta = `${escuela}/conduct/${estudiante}/${crypto.randomUUID()}.${a.tipo}`;
  const { error } = await supabase.storage.from("conduct").upload(ruta, a.archivo, { contentType: a.tipo === "pdf" ? "application/pdf" : "image/jpeg" });
  if (error) throw new Error("EVIDENCE_UPLOAD");
  return ruta;
}
export const quitarEvidencia = async (ruta: string) => { await supabase?.storage.from("conduct").remove([ruta]).catch(() => undefined); };

export const NIVELES: Record<Nivel, { texto: string; explica: string }> = {
  leve: { texto: "Leve", explica: "Altera el orden de la clase sin causar un daño grave. Se corrige con orientación." },
  grave: { texto: "Grave", explica: "Afecta la convivencia o el respeto. Requiere citar a la familia y una medida formal." },
  gravisima: { texto: "Gravísima", explica: "Amenaza la seguridad o la dignidad de alguien. Se investiga antes de decidir, y se escucha al estudiante." },
};
export const RAZONES = ["Salida consensuada (familia / estudiante)", "Mudanza o traslado fuera de la ciudad", "Carga académica (universidad / colegio)", "Carga laboral / cambio de turno", "Motivo económico / situación familiar",
  "Salud", "Cambio de horario", "Abandono / inasistencia prolongada sin respuesta", "Inconformidad o retiro sin aviso", "Otros"];
// En la constancia solo salen las razones que a nadie le incomoda leer en un papel. Las demás se quedan en el expediente.
export const SE_IMPRIME = RAZONES.slice(0, 4).concat("Cambio de horario");
export const REGRESOS: { valor: Regreso; texto: string }[] = [{ valor: "si", texto: "Puede regresar" }, { valor: "autorizacion", texto: "Solo con autorización de la administración" }, { valor: "no", texto: "No se recibe" }];
export const textoRegreso = (r: Regreso) => REGRESOS.find((x) => x.valor === r)!.texto;

export const materia = (c: { subject: string; level: string }) => `${c.subject === "English" ? "Inglés" : c.subject}, ${c.level}`;
export const vino = (a: Asistio) => a.present + a.late;
export const porciento = (a: Asistio) => (a.total ? Math.round((vino(a) / a.total) * 100) : null);
export const plano = (s: string) => s.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ");
export const encaja = (x: { name: string; code: string }, buscar: string) => { const t = plano(`${x.name} ${x.code}`); return plano(buscar).split(" ").every((p) => t.includes(p)); };

const PASOS: Record<string, string> = { accepted: "Admitido en la academia", returned: "Regresó a la academia", joined: "Entró a", left_class: "Salió de", completed: "Terminó", paused: "Clases en pausa", resumed: "Volvió de la pausa", left_school: "Dejó la academia" };
export const suceso = (h: { on: string; what: string; detail: string | null }, hoy: string) => ({
  a: ["joined", "left_class", "completed"].includes(h.what) ? `${h.what === "joined" && h.on > hoy ? "Empieza en" : PASOS[h.what]} ${h.detail}` : [PASOS[h.what] ?? h.what, h.detail].filter(Boolean).join(": "), b: fechaLarga(h.on),
});
