import { addDaysISO, type ProjectDTO, type ProjectStatus } from '@gp/shared';

export const PROJECT_FILTER_KEYS = ['q', 'statut', 'chef', 'vue', 'du', 'au', 'avancement', 'tri'] as const;
export type ProjectFilterKey = (typeof PROJECT_FILTER_KEYS)[number];
export type ProjectFilters = Partial<Record<ProjectFilterKey, string>>;

// vues « intelligentes » : les questions qu'on se pose le plus souvent
export const SMART_VIEWS = {
  surveiller: {
    label: 'À surveiller',
    hint: 'Tâches en retard, fin dépassée ou fin dans les 7 jours, et pas encore terminé',
  },
  retards: { label: 'Avec des retards', hint: 'Au moins une tâche en retard' },
  'fin-depassee': { label: 'Fin dépassée', hint: 'Date de fin passée, projet non terminé' },
  'fin-proche': { label: 'Fin dans 30 jours', hint: 'Se termine dans les 30 prochains jours, projet non terminé' },
  'presque-fini': { label: 'Presque terminés', hint: 'Avancement d’au moins 75 %, pas encore terminé' },
  vides: { label: 'Sans tâche', hint: 'Aucune tâche pour l’instant' },
} as const;
export type SmartView = keyof typeof SMART_VIEWS;

export const PROGRESS_RANGES = {
  '0': { label: '0 %', test: (v: number) => v === 0 },
  '1-49': { label: '1 à 49 %', test: (v: number) => v > 0 && v < 50 },
  '50-99': { label: '50 à 99 %', test: (v: number) => v >= 50 && v < 100 },
  '100': { label: '100 %', test: (v: number) => v === 100 },
} as const;

export const SORTS = {
  nom: { label: 'Nom (A → Z)', cmp: (a: ProjectDTO, b: ProjectDTO) => a.nom.localeCompare(b.nom, 'fr') },
  fin: { label: 'Date de fin la plus proche', cmp: (a: ProjectDTO, b: ProjectDTO) => a.dateFin.localeCompare(b.dateFin) || a.nom.localeCompare(b.nom, 'fr') },
  avancement: { label: 'Avancement (du moins au plus avancé)', cmp: (a: ProjectDTO, b: ProjectDTO) => a.avancement - b.avancement || a.nom.localeCompare(b.nom, 'fr') },
  retards: { label: 'Le plus de retards', cmp: (a: ProjectDTO, b: ProjectDTO) => b.tachesEnRetard - a.tachesEnRetard || a.nom.localeCompare(b.nom, 'fr') },
  recent: { label: 'Créés récemment', cmp: (a: ProjectDTO, b: ProjectDTO) => b.createdAt.localeCompare(a.createdAt) },
} as const;
export type SortKey = keyof typeof SORTS;

const open = (p: ProjectDTO) => p.statut !== 'TERMINE';

export function matchesView(p: ProjectDTO, view: SmartView, today: string): boolean {
  switch (view) {
    case 'surveiller':
      return open(p) && (p.tachesEnRetard > 0 || p.dateFin < today || p.dateFin <= addDaysISO(today, 7));
    case 'retards':
      return p.tachesEnRetard > 0;
    case 'fin-depassee':
      return open(p) && p.dateFin < today;
    case 'fin-proche':
      return open(p) && p.dateFin >= today && p.dateFin <= addDaysISO(today, 30);
    case 'presque-fini':
      return open(p) && p.avancement >= 75;
    case 'vides':
      return p.totalTaches === 0;
  }
}

// le texte est déjà filtré côté serveur (recherche sans accents) : ici tout le reste
export function applyProjectFilters(all: ProjectDTO[], f: ProjectFilters, today: string): ProjectDTO[] {
  const list = all.filter((p) => {
    if (f.statut && p.statut !== (f.statut as ProjectStatus)) return false;
    if (f.chef && p.chef.id !== f.chef) return false;
    if (f.vue && f.vue in SMART_VIEWS && !matchesView(p, f.vue as SmartView, today)) return false;
    // période : le projet est actif au moins un jour entre « du » et « au »
    if (f.du && p.dateFin < f.du) return false;
    if (f.au && p.dateDebut > f.au) return false;
    if (f.avancement && f.avancement in PROGRESS_RANGES && !PROGRESS_RANGES[f.avancement as keyof typeof PROGRESS_RANGES].test(p.avancement)) return false;
    return true;
  });
  const sort = SORTS[(f.tri as SortKey) in SORTS ? (f.tri as SortKey) : 'nom'];
  return [...list].sort(sort.cmp);
}

export const countActive = (f: ProjectFilters) => PROJECT_FILTER_KEYS.filter((k) => k !== 'tri' && f[k]).length;
