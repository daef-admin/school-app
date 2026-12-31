import { fechaLarga, llamar } from "@/lib/asistencia";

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
  id: string; code: string; method: string; reference: string | null; paid_on: string; received_on: string; at: string; total: number; by: string;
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

export const FORMAS = ["Efectivo", "Transferencia", "Tarjeta", "Depósito"];
export const porBanco = (forma: string) => forma === "Transferencia" || forma === "Depósito";

export const verCobros = () => llamar<TableroCobros>("billing_board");
// La fecha es la del banco, en una transferencia o un depósito: de ella depende la mora.
export const verCuenta = (id: string, fecha: string | null = null) => llamar<Cuenta | null>("student_account", { p_student: id, p_paid_on: fecha });
export const verCaja = (escuela: string, dia: string) => llamar<Caja>("cash_day", { p_school: escuela, p_day: dia });
// El número del pago lo pone la pantalla: si se presiona dos veces o se corta el internet, no se cobra dos veces.
export const cobrar = (pago: string, estudiante: string, cargos: Cargo[], forma: string, fecha: string, referencia: string) =>
  llamar<Recibo>("save_payment", { p_id: pago, p_student: estudiante, p_items: cargos.map((c) => ({ stay: c.stay, month: c.month })), p_method: forma, p_paid_on: fecha, p_reference: referencia, p_total: suma(cargos) });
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
