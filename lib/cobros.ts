import { fechaLarga, llamar } from "@/lib/asistencia";
import type { Adjunto } from "@/lib/empleo";
import { supabase } from "@/lib/supabase";

export type Tarifa = { enrollment: number; monthly: number; late_fee: number; late_day: number; from_month: string };
export type EscuelaCobros = { id: string; name: string; fees: Tarifa | null };
export type Deudor = {
  id: string; school_id: string; code: string; name: string; photo: string | null; active: boolean; has_class: boolean;
  due: number; old: number; overdue: boolean; since: string | null;
};
export type TableroCobros = { today: string; schools: EscuelaCobros[]; students: Deudor[] };
// month vacío = la inscripción. old = quedó de antes de irse. due = le toca pagarlo ya; lo demás son adelantos.
export type Cargo = { stay: string; month: string | null; amount: number; late_fee: number; old: boolean; due: boolean; overdue: boolean };
export type Recibo = {
  id: string; code: string; method: string; reference: string | null; voucher?: string | null; paid_on: string; received_on: string; at: string; total: number; by: string;
  voided_on: string | null; voided_by: string | null; void_reason: string | null; student: string; student_code: string; school: string;
  lines: { month: string | null; amount: number; late_fee: number }[];
};
export type Cuenta = {
  id: string; school_id: string; school: string; code: string; name: string; photo: string | null; active: boolean; today: string; phone: string | null;
  guardian: { name: string; phone: string | null; relationship: string | null } | null; classes: string[]; since: string | null; left: { month: string; reason: string | null } | null;
  charges: Cargo[]; waived: { month: string | null; amount: number; reason: string; by: string; on: string }[]; payments: Recibo[];
};
export type Caja = {
  school: string; day: string; totals: { method: string; total: number }[]; payments: Recibo[]; returned: Recibo[];
  count: { expected: number; counted: number; note: string | null; by: string; at: string } | null;
};

export type PorCerrar = {
  school: string; from: string; to: string; total: number; methods: { method: string; total: number }[]; enrollment: number; monthly: number; late: number; ahead: number;
  payments: Recibo[]; returned: Recibo[]; voided: Recibo[]; owed: number; already?: number;
};
export type Cierre = PorCerrar & { id: string; code: string; cash_expected: number; cash_delivered: number; note: string | null; delivered_by: string; received_by: string; at: string };
export type ListaCierres = {
  today: string; first_open: string | null; receivers: { id: string; code: string; name: string; job: string | null }[];
  saved: { id: string; code: string; from: string; to: string; total: number; cash_delivered: number; delivered_by: string; received_by: string }[];
};

export const FORMAS = ["Efectivo", "Transferencia", "Depósito"];
export const porBanco = (forma: string) => forma === "Transferencia" || forma === "Depósito";

export const verCobros = () => llamar<TableroCobros>("billing_board");
// La fecha es la del banco, en una transferencia o un depósito: de ella depende la mora.
export const verCuenta = (id: string, fecha: string | null = null) => llamar<Cuenta | null>("student_account", { p_student: id, p_paid_on: fecha });
export const verCaja = (escuela: string, dia: string) => llamar<Caja>("cash_day", { p_school: escuela, p_day: dia });
// El número del pago lo pone la pantalla: si se presiona dos veces o se corta el internet, no se cobra dos veces.
export const cobrar = (pago: string, estudiante: string, cargos: Cargo[], forma: string, fecha: string, referencia: string, comprobante: string | null) =>
  llamar<Recibo>("save_payment", { p_id: pago, p_student: estudiante, p_items: cargos.map((c) => ({ stay: c.stay, month: c.month })), p_method: forma, p_paid_on: fecha, p_reference: referencia, p_total: suma(cargos), p_voucher: comprobante });
// El comprobante va a un almacén privado. Si el cobro no llega a guardarse, se puede quitar; uno que ya se usó, no.
export async function subirComprobante(escuela: string, estudiante: string, a: Adjunto): Promise<string> {
  if (!supabase) throw new Error("SIN_CONEXION");
  const ruta = `${escuela}/voucher/${estudiante}/${crypto.randomUUID()}.${a.tipo}`;
  const { error } = await supabase.storage.from("vouchers").upload(ruta, a.archivo, { contentType: a.tipo === "pdf" ? "application/pdf" : "image/jpeg" });
  if (error) throw new Error("VOUCHER_UPLOAD");
  return ruta;
}
export const quitarComprobante = async (ruta: string) => { await supabase?.storage.from("vouchers").remove([ruta]).catch(() => undefined); };
export const verCierres = (escuela: string) => llamar<ListaCierres>("closings", { p_school: escuela });
export const verPorCerrar = (escuela: string, desde: string, hasta: string) => llamar<PorCerrar>("closing_preview", { p_school: escuela, p_from: desde, p_to: hasta });
export const verCierre = (id: string) => llamar<Cierre>("closing_detail", { p_id: id });
export const guardarCierre = (escuela: string, desde: string, hasta: string, total: number, efectivo: number, entregado: number, nota: string, recibe: string) =>
  llamar<Cierre>("save_closing", { p_school: escuela, p_from: desde, p_to: hasta, p_total: total, p_cash: efectivo, p_delivered: entregado, p_note: nota, p_receiver: recibe || null });
export const anular = (pago: string, motivo: string) => llamar<Recibo>("void_payment", { p_id: pago, p_reason: motivo });
export const noCobrar = (estudiante: string, motivo: string, total: number) => llamar<void>("waive_old_debt", { p_student: estudiante, p_reason: motivo, p_total: total });
export const seFue = (estudiante: string, ultimo: string, motivo: string) => llamar<void>("student_left", { p_student: estudiante, p_last: ultimo, p_reason: motivo });
export const guardarCuadre = (escuela: string, dia: string, esperado: number, contado: number, nota: string) =>
  llamar<void>("save_cash_count", { p_school: escuela, p_day: dia, p_expected: esperado, p_counted: contado, p_note: nota });

export const suma = (cs: Pick<Cargo, "amount" | "late_fee">[]) => cs.reduce((s, c) => s + c.amount + c.late_fee, 0);
export const pesos = (n: number) => `${n < 0 ? "-" : ""}RD$${Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const nombreMes = (m: string) => fechaLarga(m).replace(/^\d+ de /, "");
export const concepto = (c: { month: string | null }) => (c.month ? `Mensualidad de ${nombreMes(c.month)}` : "Inscripción");
// Suma meses al primer día de un mes: ("2027-01-01", -1) es "2026-12-01".
export function sumarMeses(m: string, n: number): string {
  const [a, b] = m.split("-").map(Number);
  return new Date(Date.UTC(a, b - 1 + n, 1)).toISOString().slice(0, 10);
}
