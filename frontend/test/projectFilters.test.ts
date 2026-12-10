import { describe, expect, it } from 'vitest';
import type { ProjectDTO } from '@gp/shared';
import { applyProjectFilters, countActive } from '../src/lib/projectFilters';

const today = '2026-12-10';
let n = 0;
function project(over: Partial<ProjectDTO>): ProjectDTO {
  n += 1;
  return {
    id: `p${n}`,
    nom: `Projet ${n}`,
    description: null,
    chef: { id: 'c1', prenom: 'Leïla', nom: 'Ben Salah' },
    dateDebut: '2026-11-01',
    dateFin: '2027-02-01',
    finDepassee: false,
    statut: 'EN_COURS',
    avancement: 40,
    totalTaches: 5,
    tachesNonCommencees: 1,
    tachesEnCours: 2,
    tachesTerminees: 2,
    tachesEnRetard: 0,
    createdAt: `2026-11-0${n}T10:00:00Z`,
    updatedAt: '2026-11-01T10:00:00Z',
    ...over,
  };
}

const late = project({ nom: 'Retard', tachesEnRetard: 2 });
const ending = project({ nom: 'Bientôt', dateFin: '2026-12-14' });
const over = project({ nom: 'Dépassé', dateFin: '2026-12-01', finDepassee: true });
const done = project({ nom: 'Fini', statut: 'TERMINE', avancement: 100, dateFin: '2026-12-01' });
const empty = project({ nom: 'Vide', statut: 'NON_COMMENCE', avancement: 0, totalTaches: 0, chef: { id: 'c2', prenom: 'Karim', nom: 'Jaziri' } });
const almost = project({ nom: 'Presque', avancement: 80, dateDebut: '2027-03-01', dateFin: '2027-06-01' });
const all = [late, ending, over, done, empty, almost];
const names = (f: Parameters<typeof applyProjectFilters>[1]) => applyProjectFilters(all, f, today).map((p) => p.nom);

describe('filtres des projets', () => {
  it('« À surveiller » : retards, fin dépassée ou dans 7 jours, hors projets terminés', () => {
    expect(names({ vue: 'surveiller' }).sort()).toEqual(['Bientôt', 'Dépassé', 'Retard']);
  });
  it('vues simples', () => {
    expect(names({ vue: 'fin-depassee' })).toEqual(['Dépassé']);
    expect(names({ vue: 'vides' })).toEqual(['Vide']);
    expect(names({ vue: 'presque-fini' })).toEqual(['Presque']);
  });
  it('chef, statut, avancement et période se combinent', () => {
    expect(names({ chef: 'c2' })).toEqual(['Vide']);
    expect(names({ statut: 'TERMINE' })).toEqual(['Fini']);
    expect(names({ avancement: '50-99' })).toEqual(['Presque']);
    // actif entre le 01/04 et le 30/04/2027 : seul « Presque » couvre cette période
    expect(names({ du: '2027-04-01', au: '2027-04-30' })).toEqual(['Presque']);
  });
  it('tri par date de fin ou par retards', () => {
    expect(names({ tri: 'fin' })[0]).toBe('Dépassé');
    expect(names({ tri: 'retards' })[0]).toBe('Retard');
  });
  it('valeurs inconnues ignorées et compteur de filtres actifs', () => {
    expect(names({ vue: 'nimporte', tri: 'xx' })).toHaveLength(all.length);
    expect(countActive({ statut: 'TERMINE', tri: 'fin', q: 'a' })).toBe(2);
  });
});
