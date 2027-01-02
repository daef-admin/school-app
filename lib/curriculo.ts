import { llamar } from "@/lib/asistencia";

export type Avance = {
  lessons: number; complete: number; phases: number; phases_done: number; last_on: string | null; before: number; total: number;
  current: { num: number; title: string; done: number } | null;
  evals: number; evals_done: number; due: { num: number; from: number; to: number } | null;
};
export type ClaseCurricular = {
  id: string; code: string; level: string; cefr: string | null; school_id: string; school: string; room: string | null; slot: string | null;
  teacher: string | null; teacher_photo: string | null; active: boolean; track: Avance;
};
export type Hecha = { phase: number; on: string; by: string | null };
export type Leccion = { id: string; num: number; title: string; done: Hecha[] };
// Una cada 6 lecciones: la primera cubre la mitad del módulo y la segunda, el módulo completo. Es de la clase: aquí solo se sabe si ya se aplicó, no las notas.
export type Evaluacion = { num: number; module: number; from: number; to: number; on: string | null; by: string | null };
export type Modulo = { num: number; name: string; lessons: Leccion[] };
export type Curriculo = ClaseCurricular & { today: string; phases: { num: number; name: string }[]; modules: Modulo[]; evaluations: Evaluacion[] };

export const verProgreso = () => llamar<ClaseCurricular[]>("curriculum_board");
export const verCurriculo = (clase: string) => llamar<Curriculo | null>("class_curriculum", { p_class: clase });
export const marcarFases = (clase: string, leccion: string, fases: number[], hecho: boolean, fecha: string) =>
  llamar<Curriculo>("mark_phases", { p_class: clase, p_lesson: leccion, p_phases: fases, p_done: hecho, p_on: fecha });
export const marcarEvaluacion = (clase: string, num: number, hecho: boolean, fecha: string) =>
  llamar<Curriculo>("mark_evaluation", { p_class: clase, p_eval: num, p_done: hecho, p_on: fecha });

export const TRACKERS = [{ cefr: "A1", nombre: "SPROUT!" }, { cefr: "A2", nombre: "ROOTS!" }, { cefr: "B1", nombre: "STEM!" }, { cefr: "B2", nombre: "BUD!" }];

// Hacia abajo: nunca dice 100% si falta una fase.
export const parte = (hecho: number, total: number) => (total ? Math.floor((hecho * 100) / total) : 0);
export const nivelDe = (c: ClaseCurricular) => [c.cefr, c.level].filter(Boolean).join(" · ");
export const dosCifras = (n: number) => String(n).padStart(2, "0");
export const susLecciones = (e: { from: number; to: number }) => `${e.to - e.from > 6 ? "Módulo completo, lecciones" : "Lecciones"} ${dosCifras(e.from)} a ${dosCifras(e.to)}`;
// El día en que se completó: el de su última fase.
export const terminada = (l: Leccion, fases: number) => (l.done.length >= fases ? l.done.map((d) => d.on).sort().at(-1)! : null);
