/**
 * Parcours de bout en bout des 3 rôles dans un vrai navigateur.
 * Prérequis : API démarrée avec l'interface compilée (voir README) et
 * jeu de données de test chargé sur une base vide (npm run db:seed-demo).
 * Lancement : npm run test:e2e -w @gp/frontend
 * Variables : E2E_BASE_URL (défaut http://localhost:4000), CHROME_PATH (navigateur à utiliser).
 */
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.E2E_BASE_URL ?? 'http://localhost:4000';
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] } : { channel: 'chrome' });
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['OK', name]); }
  catch (e) { results.push(['ÉCHEC', name, e.message.split('\n')[0]]); }
};
const stamp = Date.now().toString(36);
async function login(email, viewport = { width: 1366, height: 860 }) {
  const ctx = await browser.newContext({ viewport, locale: 'fr-FR' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => results.push(['ERREUR JS', email, e.message]));
  await page.goto(base + '/connexion');
  await page.getByLabel('Adresse e-mail').fill(email);
  await page.locator('input[autocomplete=current-password]').fill('Demo2026!');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForURL((u) => !u.pathname.includes('connexion'));
  return { ctx, page };
}
const toast = (page, text) => page.locator('.toast').filter({ hasText: text }).first().waitFor({ timeout: 5000 });

await step('Connexion refusée avec un mauvais mot de passe', async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(base + '/connexion');
  await page.getByLabel('Adresse e-mail').fill('chef1@demo.local');
  await page.locator('input[autocomplete=current-password]').fill('mauvais123');
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.getByText('Adresse e-mail ou mot de passe incorrect.').waitFor();
  await ctx.close();
});

await step('URL protégée sans session → page de connexion', async () => {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(base + '/utilisateurs');
  await page.waitForURL(/connexion/);
  await ctx.close();
});

const projectName = `Projet E2E ${stamp}`;
const taskTitle = `Tâche E2E ${stamp}`;
{
  const { ctx, page } = await login('chef1@demo.local');
  await step('Chef : création de projet', async () => {
    await page.goto(base + '/projets');
    await page.getByRole('button', { name: 'Nouveau projet' }).first().click();
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await page.getByText('Le nom du projet est obligatoire.').waitFor();
    await page.getByLabel('Nom du projet').fill(projectName);
    // Période du projet : fin avant le début refusée, puis période correcte.
    const iso = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    await page.getByLabel('Date de début').fill(iso(10));
    await page.getByLabel('Date de fin').fill(iso(5));
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await page.getByText('La date de fin doit être postérieure ou égale à la date de début.').waitFor();
    await page.getByLabel('Date de début').fill(iso(0));
    await page.getByLabel('Date de fin').fill(iso(60));
    await page.getByRole('button', { name: 'Créer le projet' }).click();
    await toast(page, 'créé');
  });
  await step('Chef : nom de projet en double signalé pendant la saisie, envoi bloqué', async () => {
    await page.getByRole('button', { name: 'Nouveau projet' }).first().click();
    await page.getByLabel('Nom du projet').fill(`  ${projectName.toUpperCase()} `);
    await page.getByText('Un projet s’appelle déjà', { exact: false }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Créer le projet' }).isDisabled(), true);
  });
  await step('Chef : fermer un formulaire modifié demande confirmation', async () => {
    await page.getByRole('button', { name: 'Annuler' }).click();
    await page.getByText('Modifications non enregistrées.').waitFor();
    await page.getByRole('button', { name: 'Continuer la saisie' }).click();
    await page.getByLabel('Nom du projet').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Abandonner les modifications' }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });
  await step('Chef : statut initial Non commencé', async () => {
    await page.getByRole('link', { name: new RegExp(projectName) }).click();
    await page.locator('.page-subtitle').getByText('Non commencé').waitFor();
  });
  await step('Chef : date limite passée refusée côté interface', async () => {
    await page.getByRole('button', { name: 'Nouvelle tâche' }).first().click();
    await page.getByLabel('Titre').fill(taskTitle);
    await page.getByLabel('Date limite').fill('2020-01-01');
    await page.getByRole('button', { name: 'Créer la tâche' }).click();
    await page.getByText('La date limite ne peut pas être dans le passé', { exact: false }).waitFor();
  });
  await step('Chef : date limite hors de la période du projet refusée', async () => {
    const d = new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
    await page.getByLabel('Date limite').fill(d);
    await page.getByRole('button', { name: 'Créer la tâche' }).click();
    await page.getByText('Choisissez une date comprise dans la période du projet', { exact: false }).first().waitFor();
  });
  await step('Chef : création de tâche assignée', async () => {
    const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10);
    await page.getByLabel('Date limite').fill(d);
    await page.getByLabel('Assignée à').selectOption({ label: 'Sami Trabelsi' });
    await page.getByLabel('Priorité').selectOption('HAUTE');
    const btn = page.getByRole('button', { name: 'Créer la tâche' });
    await btn.click();
    await toast(page, 'créée');
    await page.getByRole('cell', { name: taskTitle, exact: true }).waitFor();
  });
  await step('Chef : titre de tâche en double signalé pendant la saisie', async () => {
    await page.getByRole('button', { name: 'Nouvelle tâche' }).first().click();
    await page.getByLabel('Titre').fill(taskTitle.toLowerCase());
    await page.getByText('Ce projet contient déjà une tâche', { exact: false }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Créer la tâche' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Annuler' }).click();
    await page.getByRole('button', { name: 'Abandonner les modifications' }).click();
    await page.getByRole('dialog').waitFor({ state: 'detached' });
  });
  await step('Chef : suppression du projet désactivée tant qu’une tâche n’est pas terminée', async () => {
    assert.equal(await page.getByRole('button', { name: 'Supprimer', exact: true }).isDisabled(), true);
  });
  await ctx.close();
}
{
  const { ctx, page } = await login('emp1@demo.local');
  await step('Employé : voit la tâche et passe son statut à En cours', async () => {
    await page.getByLabel('Rechercher').fill(stamp);
    const sel = page.getByLabel(`Statut de la tâche ${taskTitle}`).first();
    await sel.waitFor();
    await sel.selectOption('EN_COURS');
    await toast(page, 'en cours');
  });
  await step('Employé : le projet apparaît (participation) avec statut En cours', async () => {
    await page.goto(base + '/projets');
    const card = page.getByRole('link', { name: new RegExp(projectName) });
    await card.getByText('En cours').waitFor();
  });
  await step('Employé : accès direct à /utilisateurs refusé', async () => {
    await page.goto(base + '/utilisateurs');
    await page.getByText('Accès non autorisé').waitFor();
  });
  await step('Employé : rouvrir une tâche terminée demande confirmation', async () => {
    await page.goto(base + '/mes-taches');
    await page.getByLabel('Rechercher').fill(stamp);
    const sel = page.getByLabel(`Statut de la tâche ${taskTitle}`).first();
    await sel.selectOption('TERMINEE');
    await toast(page, 'terminée');
    await page.waitForTimeout(300);
    await sel.selectOption('EN_COURS');
    await page.getByRole('dialog').getByText('Rouvrir cette tâche ?').waitFor();
    await page.getByRole('button', { name: 'Rouvrir la tâche' }).click();
    await toast(page, 'en cours');
  });
  await ctx.close();
}
{
  const { ctx, page } = await login('admin@demo.local');
  await step('Admin : suppression bloquée pour un employé avec tâche en cours', async () => {
    await page.goto(base + '/utilisateurs');
    await page.getByRole('button', { name: 'Supprimer Sami Trabelsi' }).click();
    await page.getByText('Suppression impossible').waitFor();
    await page.getByText(taskTitle).waitFor();
    await page.getByRole('button', { name: 'Compris' }).click();
  });
  const email = `e2e.${stamp}@demo.local`;
  await step('Admin : création d’un employé, doublon d’e-mail refusé', async () => {
    await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
    await page.getByLabel('Prénom').fill('Test');
    await page.getByLabel(/^Nom/).fill('Automatisé');
    await page.getByLabel('Adresse e-mail').fill(email);
    await page.getByLabel('Mot de passe initial').fill('court');
    await page.getByLabel('Mot de passe initial').blur();
    await page.getByText('au moins 8 caractères', { exact: false }).first().waitFor();
    await page.getByLabel('Mot de passe initial').fill('MotDePasse1');
    await page.getByRole('button', { name: 'Créer le compte' }).click();
    await toast(page, 'créé');
    await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
    await page.getByLabel('Prénom').fill('Autre');
    await page.getByLabel(/^Nom/).fill('Personne');
    await page.getByLabel('Adresse e-mail').fill(email.toUpperCase());
    await page.getByLabel('Mot de passe initial').fill('MotDePasse1');
    await page.getByText('Cette adresse est déjà utilisée par un autre compte', { exact: false }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Créer le compte' }).isDisabled(), true);
    await page.getByRole('button', { name: 'Annuler' }).click();
    await page.getByRole('button', { name: 'Abandonner les modifications' }).click();
  });
  await step('Admin : suppression avec saisie de confirmation', async () => {
    await page.getByRole('button', { name: 'Supprimer Test Automatisé' }).click();
    const confirm = page.getByRole('button', { name: 'Supprimer le compte' });
    await confirm.waitFor();
    assert.equal(await confirm.isDisabled(), true);
    await page.getByLabel(/Pour confirmer/).fill(email);
    await confirm.click();
    await toast(page, 'supprimé');
  });
  await step('Admin : tableau de bord cohérent avec l’API', async () => {
    await page.goto(base + '/tableau-de-bord');
    const api = await page.evaluate(() => fetch('/api/dashboard').then((r) => r.json()));
    await page.locator('.stat').filter({ hasText: 'Projets' }).getByText(String(api.totalProjets), { exact: true }).waitFor();
    await page.locator('.stat').filter({ hasText: 'En retard' }).getByText(String(api.tachesEnRetard), { exact: true }).waitFor();
  });
  await step('Admin : lecture seule sur les projets (pas de bouton Modifier)', async () => {
    await page.goto(base + '/projets');
    await page.getByRole('link', { name: new RegExp(projectName) }).click();
    await page.getByRole('heading', { name: projectName }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Modifier' }).count(), 0);
  });
  await ctx.close();
}
{
  const { ctx, page } = await login('chef1@demo.local');
  await step('Chef : termine la dernière tâche puis supprime le projet terminé (confirmation par le nom)', async () => {
    await page.goto(base + '/projets');
    await page.getByRole('link', { name: new RegExp(projectName) }).click();
    const sel = page.getByLabel(`Statut de la tâche ${taskTitle}`).first();
    await sel.waitFor();
    if ((await sel.inputValue()) !== 'TERMINEE') {
      await sel.selectOption('TERMINEE');
      await toast(page, 'terminée');
    }
    const del = page.getByRole('button', { name: 'Supprimer', exact: true });
    await page.waitForFunction(() => !document.querySelector('.page-header button[disabled]'));
    await del.click();
    await page.getByText(/avec sa tâche terminée/).waitFor();
    await page.getByLabel(/Pour confirmer/).fill(projectName);
    await page.getByRole('button', { name: 'Supprimer le projet' }).click();
    await page.waitForURL(/\/projets$/);
    await toast(page, 'Projet supprimé');
  });
  await step('Chef : filtres combinés dans l’URL (statut + en retard)', async () => {
    await page.goto(base + '/taches?statut=EN_COURS&overdue=true');
    await page.getByRole('cell', { name: 'Migrer les articles du blog', exact: true }).waitFor();
    const n = await page.locator('table.table tbody tr').count();
    assert.equal(n, 1);
  });
  await step('Chef : recherche sans accent', async () => {
    await page.goto(base + '/taches');
    await page.getByLabel('Rechercher').fill('integrer');
    await page.getByRole('cell', { name: 'Intégrer la nouvelle charte graphique', exact: true }).waitFor();
  });
  await ctx.close();
}
await browser.close();
for (const r of results) console.log(r.join(' | '));
const ok = results.filter((r) => r[0] === 'OK').length;
console.log(`${ok}/${results.length} OK`);
process.exitCode = ok === results.length ? 0 : 1;
