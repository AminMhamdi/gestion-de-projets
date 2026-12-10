# Rapport de tests

Date d'exécution : 10 décembre 2026 (relancés après l'ajout des 8 fonctionnalités et l'audit de robustesse et de sécurité). Environnement : Linux, Node.js 22, PostgreSQL 16, Google Chrome (tests de bout en bout).

## Synthèse

| Niveau | Outil | Tests | Résultat |
| --- | --- | --- | --- |
| Règles et schémas partagés | Vitest | 39 | **39 réussis** |
| API + base PostgreSQL réelle | Vitest + Supertest | 111 | **111 réussis** (23 s) |
| Composants de l'interface | Vitest + Testing Library | 8 | **8 réussis** |
| Parcours complets dans le navigateur | Playwright + Chrome | 23 étapes | **23 réussies** |
| Vérification des types | TypeScript `tsc --noEmit` | 3 paquets | **0 erreur** |
| Build de production | tsup + Vite | API + Web | **OK** |

Aucun test n'a été désactivé ou ignoré.

## 1. Règles et schémas partagés (`shared/test`)

- `rules.test.ts` (17 tests) : calcul du statut d'un projet dans tous les cas (aucune tâche, toutes non commencées, toutes terminées, mélanges), taux d'avancement et arrondi, détection du retard (date du jour, veille, tâche terminée), date du jour selon le fuseau, validation des dates ISO (29 février, dates impossibles), normalisation des libellés.
- `schemas.test.ts` (22 tests) : e-mail, mot de passe (longueur en octets, lettre + chiffre), connexion, création et modification d'utilisateur, de projet et de tâche (champs stricts, modification vide refusée), paramètres de filtrage (valeurs invalides, taille de page maximale).

## 2. API et base de données (`backend/test`)

Les tests s'exécutent contre une vraie base PostgreSQL (`gestion_projets_test`), recréée par les migrations au lancement.

| Fichier | Tests | Ce qui est vérifié |
| --- | --- | --- |
| `auth.test.ts` | 15 | connexion et cookie httpOnly, même message pour mauvais mot de passe et compte inexistant, 400/415 sur entrées invalides, injection SQL traitée comme une valeur, jeton expiré, mauvaise signature, `alg: none` refusé, révocation au changement de mot de passe, déconnexion, aucun en-tête sensible, 404 JSON |
| `users.test.ts` | 21 | permissions (chef/employé sans accès, 401 sans session), création sans jamais renvoyer le hachage, e-mail en double, soumissions simultanées, refus de créer un administrateur, champs inconnus refusés, réinitialisation de mot de passe, changement de rôle bloqué (A11) et révocation de session, **suppression bloquée si l'employé a une tâche En cours (RG-06)**, désassignation des autres tâches (A3), chef avec projets non supprimable (A4), double suppression, trigger SQL de secours, recherche sans accent |
| `projects.test.ts` | 19 | création par le chef, **nom unique quelle que soit la casse ou les espaces (RG-02)**, soumissions simultanées, valeurs limites, HTML stocké sans être interprété, visibilité par rôle (RG-07, A2), lecture seule de l'admin, recherche, **statut calculé de bout en bout (RG-01)**, tâches en retard, **suppression refusée tant qu'une tâche n'est pas terminée, projet terminé supprimé avec ses tâches (RG-03)**, refus par la base elle-même, suppression et création de tâche concurrentes sans tâche orpheline |
| `tasks.test.ts` | 28 | création et valeurs par défaut, date limite passée refusée (A9), assignation à un chef ou à un inexistant refusée (RG-05), titre unique dans un projet, périmètre du chef, modification, désassignation, **l'employé change uniquement le statut de ses tâches (RG-08)**, résumé « Mes tâches », suppression, recherche insensible à la casse et aux accents, jokers SQL littéraux, filtres combinés, tri, pagination, paramètres invalides, performance |
| `features.test.ts` | 14 | échéances proches (drapeau, filtre, compteurs), « en retard » + « échéance proche » refusés ensemble, plage de dates inversée, dates impossibles, date limite à plus de 5 ans refusée (création et modification), historique (création, modifications, statut, aucune entrée sans changement, périmètre, trace après suppression d'un employé, suppression en cascade), export CSV (filtres, périmètre, formules neutralisées, BOM, 401/400), charge par employé limitée au périmètre |
| `security.test.ts` | 10 | la déconnexion révoque le jeton même copié, jeton falsifié refusé, aucun hachage dans les réponses, caractère NUL refusé (corps et recherche), en-têtes CSP `frame-ancestors 'none'` / `X-Frame-Options: DENY` / `no-store`, vérifications de disponibilité (nom de projet insensible à la casse et aux espaces, titre limité aux projets du chef, e-mail réservé à l'administrateur, 401/403) |
| `dashboard.test.ts` | 4 | indicateurs exacts pour l'admin, périmètre du chef, base vide, pas de tableau de bord pour l'employé (A7) |

### Performance

Filtrage combiné sur **5 000 tâches** : 545 ms mesurées pour le test complet (seuil exigé par le test : 2 s).

### Concurrence

Les cas « deux créations simultanées du même nom », « deux comptes avec le même e-mail en même temps » et « suppression de projet pendant la création d'une tâche » sont testés avec des requêtes réellement parallèles. Un seul enregistrement est créé et aucune tâche orpheline n'apparaît.

## 3. Composants de l'interface (`frontend/test`)

8 tests : bouton de confirmation désactivé tant que le texte saisi ne correspond pas, double clic bloqué pendant le traitement, mention « action irréversible », format de date français sans décalage de fuseau, initiales, pluriels, erreur serveur placée sous le bon champ sans doublon, message global quand aucun champ ne correspond.

## 4. Parcours de bout en bout (`frontend/e2e/flows.mjs`)

Exécutés dans Google Chrome sur l'application construite (API + interface), avec la base de démonstration :

1. Connexion refusée avec un mauvais mot de passe
2. URL protégée sans session → page de connexion
3. Chef : création de projet
4. Chef : nom de projet en double signalé pendant la saisie, envoi bloqué
5. Chef : fermer un formulaire modifié demande confirmation
6. Chef : statut initial Non commencé
7. Chef : date limite passée refusée côté interface
8. Chef : date limite au-delà de 5 ans refusée côté interface
9. Chef : création de tâche assignée
10. Chef : titre de tâche en double signalé pendant la saisie
11. Chef : suppression du projet désactivée tant qu'il a des tâches
12. Employé : voit la tâche et passe son statut à En cours
13. Employé : le projet apparaît (participation) avec statut En cours
14. Employé : accès direct à /utilisateurs refusé
15. Employé : rouvrir une tâche terminée demande confirmation
16. Admin : suppression bloquée pour un employé avec tâche en cours
17. Admin : création d'un employé, doublon d'e-mail signalé pendant la saisie
18. Admin : suppression avec saisie de confirmation
19. Admin : tableau de bord cohérent avec l'API
20. Admin : lecture seule sur les projets (pas de bouton Modifier)
21. Chef : supprime la tâche puis le projet vide (confirmation par le nom)
22. Chef : filtres combinés dans l'URL (statut + en retard)
23. Chef : recherche sans accent

Un script complémentaire a vérifié dans Chrome les nouvelles fonctionnalités : glisser-déposer d'une tâche dans le Kanban (statut changé et visible dans l'historique), calendrier, recherche Ctrl+K, filtre enregistré, téléchargement de l'export CSV, aucune erreur JavaScript.

## 5. Vérifications manuelles complémentaires

- Build de production : `node dist/server.js` sert `/api/health` et les routes de l'interface (200). Le cookie de session porte `HttpOnly`, `Secure` et `SameSite=Strict`.
- Le script de démonstration refuse de s'exécuter en production.
- `database/schema.sql` puis `database/seed-demo.sql` se chargent dans une base vide et donnent les statuts attendus (Non commencé 0 %, En cours 25 %, Terminé 100 %).
- Captures d'écran des thèmes clair et sombre relues (contraste du texte blanc, badges, graphiques) : voir `docs/captures/`.

## 6. Limites connues

- La limite de tentatives par adresse e-mail et la limite globale de requêtes sont configurées mais pas couvertes par un test automatique (elles sont relevées dans l'environnement de test pour ne pas gêner les autres tests).

- L'interface est conçue pour ordinateur uniquement (largeur ≥ 1200 px), à la demande du client. Elle n'a pas été testée sur mobile ou tablette.
- Les parcours de bout en bout ont été exécutés dans Chrome. Firefox et Safari n'ont pas été testés.
- Aucune photo de fond n'est fournie (voir la documentation technique, décision A13).

## 7. Relancer les tests

```bash
docker compose up -d            # ou une base PostgreSQL locale avec gestion_projets_test
npm test                        # shared + API + composants
npm run typecheck

# Parcours de bout en bout : l'application doit tourner avec la base de démonstration
npm run db:seed-demo
npm run build && npm start      # dans un autre terminal, avec WEB_DIST_DIR=../frontend/dist dans backend/.env
npm run test:e2e                # Chrome installé requis (ou CHROME_PATH)
```

Variable utile : `TEST_DATABASE_URL` (par défaut `postgres://postgres:postgres@localhost:5432/gestion_projets_test`). Les tests API vident et recréent cette base : ne la faites jamais pointer vers une base contenant des données réelles.
