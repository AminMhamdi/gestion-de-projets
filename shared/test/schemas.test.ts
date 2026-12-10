import { describe, expect, it } from 'vitest';
import { loginSchema, passwordSchema, projectCreateSchema, taskCreateSchema, taskListQuerySchema, userCreateSchema, userUpdateSchema } from '../src/schemas.js';

const firstError = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues[0]?.message;

describe('loginSchema', () => {
  it('normalise l’e-mail', () => {
    const r = loginSchema.parse({ email: '  Amin@Exemple.COM ', password: 'x' });
    expect(r.email).toBe('amin@exemple.com');
  });
  it('champs vides', () => {
    expect(firstError(loginSchema.safeParse({ email: '', password: '' }))).toMatch(/obligatoire/);
  });
});

describe('passwordSchema', () => {
  it('7 caractères refusés, 8 acceptés', () => {
    expect(passwordSchema.safeParse('abcdef1').success).toBe(false);
    expect(passwordSchema.safeParse('abcdefg1').success).toBe(true);
  });
  it('exige lettre et chiffre', () => {
    expect(passwordSchema.safeParse('abcdefgh').success).toBe(false);
    expect(passwordSchema.safeParse('12345678').success).toBe(false);
  });
  it('limite bcrypt de 72 octets', () => {
    expect(passwordSchema.safeParse('a1' + 'x'.repeat(70)).success).toBe(true);
    expect(passwordSchema.safeParse('a1' + 'x'.repeat(71)).success).toBe(false);
  });
});

describe('userCreateSchema', () => {
  const base = { prenom: 'Amin', nom: 'Mhamdi', email: 'a@b.tn', role: 'EMPLOYE', password: 'motdepasse1' };
  it('cas nominal', () => expect(userCreateSchema.safeParse(base).success).toBe(true));
  it('refuse la création d’un administrateur', () => expect(userCreateSchema.safeParse({ ...base, role: 'ADMIN' }).success).toBe(false));
  it('refuse les chiffres dans le nom', () => expect(userCreateSchema.safeParse({ ...base, nom: 'R2D2' }).success).toBe(false));
  it('accepte accents, tirets, apostrophes', () => expect(userCreateSchema.safeParse({ ...base, nom: "Ben Ali-D'Hôte" }).success).toBe(true));
  it('mise à jour vide refusée', () => expect(userUpdateSchema.safeParse({}).success).toBe(false));
  it('champ inconnu refusé', () => expect(userUpdateSchema.safeParse({ password_hash: 'x' }).success).toBe(false));
});

describe('projectCreateSchema', () => {
  const dates = { dateDebut: '2027-01-01', dateFin: '2027-03-31' };
  it('nom normalisé', () => expect(projectCreateSchema.parse({ ...dates, nom: '  Site   web ' }).nom).toBe('Site web'));
  it('bornes 3 et 100', () => {
    expect(projectCreateSchema.safeParse({ ...dates, nom: 'ab' }).success).toBe(false);
    expect(projectCreateSchema.safeParse({ ...dates, nom: 'abc' }).success).toBe(true);
    expect(projectCreateSchema.safeParse({ ...dates, nom: 'a'.repeat(100) }).success).toBe(true);
    expect(projectCreateSchema.safeParse({ ...dates, nom: 'a'.repeat(101) }).success).toBe(false);
  });
  it('description vide → null', () => expect(projectCreateSchema.parse({ ...dates, nom: 'abc', description: '  ' }).description).toBeNull());
  it('dates obligatoires', () => expect(projectCreateSchema.safeParse({ nom: 'abc' }).success).toBe(false));
  it('fin avant le début refusée', () =>
    expect(firstError(projectCreateSchema.safeParse({ nom: 'abc', dateDebut: '2027-02-01', dateFin: '2027-01-31' }))).toMatch(/postérieure ou égale/));
  it('fin le jour du début acceptée', () => expect(projectCreateSchema.safeParse({ nom: 'abc', dateDebut: '2027-02-01', dateFin: '2027-02-01' }).success).toBe(true));
  it('nom composé d’espaces refusé', () => expect(firstError(projectCreateSchema.safeParse({ nom: '    ' }))).toMatch(/obligatoire/));
});

describe('taskCreateSchema', () => {
  const base = { projectId: '7f1c1c7e-2b8a-4a51-9a0e-0c2f4b8c9d11', titre: 'Maquette', dateLimite: '2027-01-15' };
  it('valeurs par défaut', () => {
    const r = taskCreateSchema.parse(base);
    expect(r.priorite).toBe('MOYENNE');
    expect(r.statut).toBe('NON_COMMENCEE');
    expect(r.assigneeId).toBeNull();
  });
  it('date impossible refusée', () => expect(taskCreateSchema.safeParse({ ...base, dateLimite: '2027-02-30' }).success).toBe(false));
  it('statut hors liste refusé', () => expect(taskCreateSchema.safeParse({ ...base, statut: 'BLOQUEE' }).success).toBe(false));
  it('une nouvelle tâche ne peut pas être créée « En cours » ou « Terminée »', () => {
    expect(firstError(taskCreateSchema.safeParse({ ...base, statut: 'EN_COURS' }))).toMatch(/toujours créée/);
    expect(taskCreateSchema.safeParse({ ...base, statut: 'TERMINEE' }).success).toBe(false);
    expect(taskCreateSchema.safeParse({ ...base, statut: 'NON_COMMENCEE' }).success).toBe(true);
  });
  it('projet obligatoire', () => expect(taskCreateSchema.safeParse({ ...base, projectId: undefined }).success).toBe(false));
});

describe('taskListQuerySchema', () => {
  it('convertit page et overdue', () => {
    const r = taskListQuerySchema.parse({ page: '2', overdue: 'true' });
    expect(r.page).toBe(2);
    expect(r.overdue).toBe(true);
  });
  it('dates inversées refusées', () => expect(taskListQuerySchema.safeParse({ dateFrom: '2027-01-02', dateTo: '2027-01-01' }).success).toBe(false));
  it('pageSize borné', () => expect(taskListQuerySchema.safeParse({ pageSize: '500' }).success).toBe(false));
});
