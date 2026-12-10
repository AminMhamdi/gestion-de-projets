import { describe, expect, it } from 'vitest';
import { computeProgress, computeProjectStatus, isTaskOverdue, isValidISODate, normalizeLabel, todayISO } from '../src/rules.js';

const c = (nonCommencees: number, enCours: number, terminees: number) => ({ nonCommencees, enCours, terminees });

describe('RG-01 computeProjectStatus', () => {
  it('projet sans tâche → Non commencé', () => expect(computeProjectStatus(c(0, 0, 0))).toBe('NON_COMMENCE'));
  it('toutes non commencées → Non commencé', () => expect(computeProjectStatus(c(3, 0, 0))).toBe('NON_COMMENCE'));
  it('toutes terminées → Terminé', () => expect(computeProjectStatus(c(0, 0, 4))).toBe('TERMINE'));
  it('une seule tâche terminée → Terminé', () => expect(computeProjectStatus(c(0, 0, 1))).toBe('TERMINE'));
  it('au moins une en cours → En cours', () => {
    expect(computeProjectStatus(c(2, 1, 0))).toBe('EN_COURS');
    expect(computeProjectStatus(c(0, 1, 5))).toBe('EN_COURS');
    expect(computeProjectStatus(c(0, 1, 0))).toBe('EN_COURS');
  });
  it('mélange terminées / non commencées → En cours', () => expect(computeProjectStatus(c(1, 0, 1))).toBe('EN_COURS'));
  it('refuse des compteurs négatifs ou non entiers', () => {
    expect(() => computeProjectStatus(c(-1, 0, 0))).toThrow(RangeError);
    expect(() => computeProjectStatus(c(0.5, 0, 0))).toThrow(RangeError);
  });
});

describe('computeProgress', () => {
  it('0 % sans tâche', () => expect(computeProgress(c(0, 0, 0))).toBe(0));
  it('arrondi à l’entier', () => expect(computeProgress(c(1, 1, 1))).toBe(33));
  it('100 % quand tout est terminé', () => expect(computeProgress(c(0, 0, 7))).toBe(100));
});

describe('RG-09 isTaskOverdue', () => {
  const today = '2026-12-10';
  it('date passée et non terminée → en retard', () => expect(isTaskOverdue('2026-12-09', 'EN_COURS', today)).toBe(true));
  it('date du jour → pas en retard', () => expect(isTaskOverdue('2026-12-10', 'NON_COMMENCEE', today)).toBe(false));
  it('date future → pas en retard', () => expect(isTaskOverdue('2027-01-01', 'EN_COURS', today)).toBe(false));
  it('terminée → jamais en retard', () => expect(isTaskOverdue('2020-01-01', 'TERMINEE', today)).toBe(false));
});

describe('dates et libellés', () => {
  it('valide les vraies dates seulement', () => {
    expect(isValidISODate('2026-02-28')).toBe(true);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('10/12/2026')).toBe(false);
    expect(isValidISODate('')).toBe(false);
  });
  it('todayISO respecte le fuseau', () => {
    const d = new Date('2026-12-10T23:30:00Z');
    expect(todayISO('UTC', d)).toBe('2026-12-10');
    expect(todayISO('Africa/Tunis', d)).toBe('2026-12-11');
  });
  it('normalise les espaces', () => expect(normalizeLabel('  Site   web  ')).toBe('Site web'));
});
