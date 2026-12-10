/**
 * Règles métier pures, partagées par le backend (source de vérité) et le frontend
 * (affichage immédiat). Aucune dépendance : facilement testables.
 */
import type { ProjectStatus, TaskStatus } from './enums.js';

export interface TaskStatusCounts {
  nonCommencees: number;
  enCours: number;
  terminees: number;
}

/**
 * RG-01 — Statut calculé d'un projet à partir de ses tâches.
 * - aucune tâche, ou toutes « Non commencée »  → Non commencé
 * - au moins une tâche et toutes « Terminée »   → Terminé
 * - tout autre mélange                          → En cours
 */
export function computeProjectStatus(counts: TaskStatusCounts): ProjectStatus {
  const { nonCommencees, enCours, terminees } = counts;
  for (const n of [nonCommencees, enCours, terminees]) {
    if (!Number.isInteger(n) || n < 0) throw new RangeError('Les compteurs de tâches doivent être des entiers positifs.');
  }
  const total = nonCommencees + enCours + terminees;
  if (total === 0 || nonCommencees === total) return 'NON_COMMENCE';
  if (terminees === total) return 'TERMINE';
  return 'EN_COURS';
}

/** Taux d'avancement en pourcentage entier (0 si aucune tâche). */
export function computeProgress(counts: TaskStatusCounts): number {
  const total = counts.nonCommencees + counts.enCours + counts.terminees;
  if (total === 0) return 0;
  return Math.round((counts.terminees / total) * 100);
}

/**
 * RG-09 — Une tâche est en retard si sa date limite est strictement passée
 * et qu'elle n'est pas terminée. Les dates sont au format ISO AAAA-MM-JJ,
 * ce qui permet une comparaison lexicographique fiable.
 */
export function isTaskOverdue(dateLimite: string, statut: TaskStatus, today: string): boolean {
  return statut !== 'TERMINEE' && dateLimite < today;
}

/** Nombre de jours (aujourd'hui inclus) pendant lesquels une échéance est dite « proche ». */
export const DUE_SOON_DAYS = 3;

/** Horizon maximal d'une date limite, pour éviter les fautes de frappe (ex. 2206 au lieu de 2026). */
export const MAX_DEADLINE_YEARS = 5;

/** Ajoute n jours à une date ISO (AAAA-MM-JJ), sans effet de fuseau horaire. */
export function addDaysISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d + n));
  return date.toISOString().slice(0, 10);
}

/** Ajoute n années à une date ISO (le 29 février devient le 28 si besoin). */
export function addYearsISO(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y + n, m - 1, d));
  if (target.getUTCMonth() !== m - 1) target.setUTCDate(0);
  return target.toISOString().slice(0, 10);
}

/**
 * Échéance proche : tâche non terminée dont la date limite tombe entre aujourd'hui
 * et aujourd'hui + (DUE_SOON_DAYS - 1) jours. Une tâche en retard n'est pas « proche ».
 */
export function isTaskDueSoon(dateLimite: string, statut: TaskStatus, today: string, days: number = DUE_SOON_DAYS): boolean {
  return statut !== 'TERMINEE' && dateLimite >= today && dateLimite <= addDaysISO(today, days - 1);
}

/** Date du jour (AAAA-MM-JJ) dans un fuseau horaire donné. */
export function todayISO(timeZone: string, now: Date = new Date()): string {
  // en-CA produit nativement le format AAAA-MM-JJ
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Vérifie qu'une chaîne est une date calendaire réelle au format AAAA-MM-JJ. */
export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  if (y < 1900 || y > 2999) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Normalise un libellé saisi : espaces de début/fin retirés, espaces multiples réduits. */
export function normalizeLabel(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}
