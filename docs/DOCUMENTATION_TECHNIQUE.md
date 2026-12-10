# Documentation technique

Ce document décrit l'architecture, le modèle de données, les règles métier, l'API, la sécurité et les choix faits pour combler les points que le cahier des charges ne précise pas.

## 1. Architecture

```
gestion-projets/
├── backend    API REST Node.js / Express 5 + PostgreSQL (SQL paramétré, migrations)
├── frontend   SPA React 19 + TypeScript (Vite), TanStack Query, React Hook Form
├── shared     Schémas Zod, règles pures et types communs au backend et au frontend
├── scripts    prepare-dev.mjs : préparation automatique avant `npm run dev`
└── database          schema.sql, seed-demo.sql, script de création de la base de test
```

- Monorepo **npm workspaces**. Le dossier `shared` (paquet `@gp/shared`) contient les mêmes schémas de validation pour le navigateur et pour l'API. Le front s'en sert pour guider la saisie. **L'API revalide toujours** chaque entrée avec ces schémas, et la base de données porte ses propres contraintes (troisième barrière).
- En production, l'API sert aussi les fichiers construits du front (`WEB_DIST_DIR`), ce qui donne une seule origine et un cookie `SameSite=Strict` sans configuration CORS.
- Pas d'ORM : requêtes SQL écrites à la main, **toujours paramétrées** (`$1, $2…`). Les migrations sont des fichiers SQL versionnés appliqués par `src/db/migrate.ts` sous verrou consultatif (`pg_advisory_lock`) et tracés dans `schema_migrations`.

### Flux d'une requête

1. `helmet` (en-têtes de sécurité, CSP), CORS restreint, journalisation `pino-http` (cookies masqués).
2. `requireJson` : toute écriture doit être en `application/json` (sinon 415).
3. `requireAuth` : lit le JWT du cookie `gp_session`, vérifie la signature HS256, puis **recharge l'utilisateur en base** et compare `session_version`. Un compte supprimé, un rôle modifié ou un mot de passe réinitialisé invalide donc la session immédiatement.
4. `requireRole(...)` : contrôle du rôle par route.
5. Validation Zod du corps, des paramètres et de la query.
6. Service : contrôle du périmètre (un chef ne voit que ses projets, un employé que ses tâches), transaction si nécessaire, SQL paramétré.
7. Gestion d'erreurs uniforme : `{ "error": { "code", "message", "fields?", "details?" } }`. Les violations de contraintes PostgreSQL sont traduites en messages français, sans jamais exposer le SQL ni la pile d'appels.

## 2. Modèle de données

Script complet : [`database/schema.sql`](../database/schema.sql) (identique à `backend/migrations/001_initial_schema.sql`).

### Tables

> La table `task_history` (migration `002_task_history.sql`) garde l'historique des tâches : auteur (nom conservé même si le compte est supprimé), action (création, modification, statut), liste des changements avant / après. Elle est supprimée avec la tâche.

| Table | Colonnes principales | Contraintes |
| --- | --- | --- |
| `users` | id, nom, prenom, email, password_hash, role (`ADMIN`/`CHEF_PROJET`/`EMPLOYE`), session_version, created_at, updated_at | e-mail unique (insensible à la casse), longueurs bornées |
| `projects` | id, nom, description, chef_id → users, dates | **nom unique** (insensible à la casse et aux espaces de bord), `chef_id` doit être un `CHEF_PROJET` (trigger), `ON DELETE RESTRICT` |
| `tasks` | id, project_id → projects, titre, description, statut, priorite, date_limite, assignee_id → users (nullable), dates | titre unique dans un projet, `assignee_id` doit être un `EMPLOYE` (trigger), `project_id ON DELETE RESTRICT` |

> La table `notifications` (migration `004_notifications.sql`) est un **ajout demandé par le client, hors cahier des charges** (le cahier ne prévoit pas de notifications ; il n'y a ni e-mail ni push, tout reste dans l'interface). Colonnes : user_id, type, message, task_id et project_id facultatifs (supprimés en cascade), dedup_key, lu, created_at. Les notifications d'action sont écrites dans la même transaction que l'action et jamais envoyées à leur auteur. Les rappels (échéance proche, retard, fin de projet proche ou dépassée) sont calculés à la consultation, avec une clé `dedup_key` unique par utilisateur (tâche + date) : un rappel n'est créé qu'une fois, un rappel non lu devenu faux est retiré, et un verrou consultatif évite les doublons entre onglets.

Énumérations PostgreSQL : `user_role`, `task_status` (`NON_COMMENCEE`, `EN_COURS`, `TERMINEE`), `task_priority` (`BASSE`, `MOYENNE`, `HAUTE`).

### Statut et avancement d'un projet

Le statut d'un projet **n'est jamais stocké**. La vue `project_overview` le calcule à chaque lecture à partir des tâches :

- toutes les tâches « Non commencée », ou aucune tâche → **Non commencé** ;
- toutes les tâches « Terminée » (et au moins une tâche) → **Terminé** ;
- sinon → **En cours**.

L'avancement vaut `tâches terminées / total` en pourcentage. Une tâche est **en retard** si elle n'est pas terminée et que sa date limite est passée. `CURRENT_DATE` utilise le fuseau `APP_TIMEZONE` (par défaut `Africa/Tunis`) pour que la base et l'application soient d'accord sur « aujourd'hui ».

### Triggers

| Trigger | Rôle |
| --- | --- |
| `projects_chef_role` | refuse un responsable de projet qui n'est pas `CHEF_PROJET` |
| `tasks_assignee_role` | refuse d'assigner une tâche à un non-`EMPLOYE` |
| `users_role_change` | refuse de changer le rôle d'un chef qui dirige des projets, ou d'un employé qui a des tâches |
| `users_delete_guard` | refuse de supprimer un employé qui a une tâche « En cours » |
| `*_touch` | met à jour `updated_at` |

Ces règles sont aussi contrôlées dans les services de l'API, avec un message clair. Les triggers garantissent l'intégrité même en cas d'accès concurrent ou d'accès direct à la base.

### Index

Index uniques ci-dessus, index sur les clés étrangères, sur `(statut)`, `(date_limite)`, et index trigramme (`pg_trgm` + `unaccent`) sur le titre des tâches pour la recherche. Le test de performance filtre 5 000 tâches en moins de 2 secondes.

## 3. Règles métier

| N° | Règle | Contrôle API | Garde-fou base de données |
| --- | --- | --- | --- |
| RG-01 | Statut du projet calculé automatiquement à partir des tâches | lecture via la vue | vue `project_overview` (rien n'est stocké) |
| RG-02 | Nom de projet obligatoire et unique (casse et espaces de bord ignorés) | 409 « Un projet porte déjà ce nom. » | index unique `projects_nom_unique` sur `lower(btrim(nom))` |
| RG-03 | Projet supprimable seulement s'il est vide ou terminé (aucune tâche en cours ni non commencée). Écart volontaire au cahier, demandé par le client : le cahier exigeait un projet sans tâche | 409 `PROJECT_NOT_FINISHED`, verrou `FOR UPDATE` sur le projet et ses tâches ; les tâches terminées sont supprimées avec le projet | `ON DELETE RESTRICT` sur `tasks.project_id` |
| RG-04 | Une tâche appartient toujours à un projet | 400 si absent | `project_id NOT NULL` |
| RG-05 | Une tâche n'est assignée qu'à un employé | 422 `INVALID_ASSIGNEE` | trigger `tasks_assignee_role` |
| RG-06 | Un employé ayant une tâche « En cours » ne peut pas être supprimé | 409 `USER_HAS_TASKS_IN_PROGRESS` dans une transaction verrouillée | trigger `users_delete_guard` |
| RG-07 | Un chef ne gère que ses projets et leurs tâches | 403 (rôle) / 404 (hors périmètre) | filtre `chef_id` dans chaque requête |
| RG-08 | Un employé ne modifie que le statut de ses propres tâches | route dédiée `PATCH /tasks/:id/status`, autres champs refusés | — |
| RG-09 | Une tâche est en retard si sa date limite est passée et qu'elle n'est pas terminée | calcul serveur | `date_limite < CURRENT_DATE` |
| RG-10 | Statut et priorité limités aux valeurs du cahier des charges | 400 | types `ENUM` |
| RG-11 | E-mail de connexion unique | 409 | index unique `users_email_unique` sur `lower(email)` |
| RG-12 | Un utilisateur ne peut pas supprimer son propre compte ; les comptes administrateurs ne se gèrent pas depuis l'interface | 403 | — |

Une session est en plus révoquée dès que le rôle ou le mot de passe change (`session_version`).

## 4. API REST

Toutes les routes sont préfixées par `/api`. Le corps et les réponses sont en JSON.

| Méthode | Route | Rôles | Description |
| --- | --- | --- | --- |
| POST | `/auth/login` | public | connexion (limitée à 10 essais échoués / 15 min par adresse IP et 20 par adresse e-mail) |
| POST | `/auth/logout` | public | supprime le cookie et révoque toutes les sessions de l'utilisateur |
| GET | `/auth/me` | connecté | utilisateur courant |
| GET | `/users/employees` | Admin, Chef | liste des employés (pour l'assignation et le filtre « membre ») |
| GET / POST | `/users` | Admin | lister (recherche, rôle, pagination) / créer |
| GET / PATCH / DELETE | `/users/:id` | Admin | consulter / modifier / supprimer |
| GET | `/users/email-available` | Admin | adresse déjà utilisée ? (`email`, `excludeId`) : vérification pendant la saisie |
| GET | `/users/:id/deletion-check` | Admin | conséquences d'une suppression (tâches en cours, tâches à désassigner, projets dirigés) |
| GET | `/projects` | tous (selon périmètre) | liste avec statut calculé, filtre par statut, recherche par nom |
| GET | `/projects/name-available` | Chef | nom déjà pris ? (`nom`, `excludeId`), casse et espaces ignorés |
| GET | `/projects/:id` | tous (selon périmètre) | détail |
| POST / PATCH / DELETE | `/projects[/:id]` | Chef (ses projets) | créer (`nom`, `description`, `dateDebut` ≥ aujourd'hui, `dateFin`) / modifier / supprimer (seulement s'il est vide ou terminé) |
| GET | `/tasks` | tous (selon périmètre) | liste filtrée : `q`, `projectId`, `statut`, `priorite`, `assigneeId` (ou `none`), `dateFrom`, `dateTo`, `overdue`, `dueSoon`, `sort`, `order`, `page`, `pageSize` |
| GET | `/tasks/summary/mine` | Employé | résumé « Mes tâches » |
| GET | `/tasks/export.csv` | tous (selon périmètre) | mêmes filtres que la liste, fichier CSV (séparateur `;`, UTF-8 avec BOM, 5 000 lignes max., en-tête `X-Export-Truncated`) |
| GET | `/tasks/title-available` | Chef (ses projets) | titre déjà pris dans ce projet ? (`projectId`, `titre`, `excludeId`) |
| GET | `/tasks/:id/history` | tous (selon périmètre) | historique de la tâche (200 entrées max.) |
| GET | `/tasks/:id` | tous (selon périmètre) | détail |
| POST / PATCH / DELETE | `/tasks[/:id]` | Chef (tâches de ses projets) | créer / modifier / supprimer |
| PATCH | `/tasks/:id/status` | Chef, Employé (ses tâches) | changer le statut |
| GET | `/dashboard` | Admin, Chef | statistiques du tableau de bord |
| GET | `/notifications` | tous | 50 dernières notifications de l'utilisateur et nombre de non lues (calcule d'abord les rappels) |
| POST | `/notifications/:id/lu` | tous (les siennes) | marquer une notification comme lue |
| POST | `/notifications/tout-lu` | tous | tout marquer comme lu |
| GET | `/health` | public | état de l'API et de la base |

Codes d'erreur : 400 (requête invalide), 401 (non connecté), 403 (rôle ou périmètre), 404 (absent ou hors périmètre), 409 (conflit métier), 415 (type de contenu), 422 (validation), 429 (trop d'essais), 500 (erreur interne, message générique).

## 5. Sécurité

- **Mots de passe** : bcrypt (coût 12 par défaut), 8 à 72 octets, au moins une lettre et un chiffre. Le hachage n'est jamais renvoyé par l'API.
- **Authentification** : JWT HS256 signé avec `JWT_SECRET` (≥ 32 caractères, vérifié au démarrage), durée 8 h, stocké dans un cookie `httpOnly`, `SameSite=Strict`, `Path=/api`, `Secure` en production. Le jeton n'est jamais accessible au JavaScript, ce qui le protège du vol par XSS. `SameSite=Strict` et l'exigence `application/json` protègent du CSRF. Les jetons `alg: none` ou expirés sont refusés (testé).
- **Énumération de comptes** : un hachage factice est comparé quand l'e-mail n'existe pas, pour que le temps de réponse soit le même. Le message d'erreur est identique dans les deux cas.
- **Injection SQL** : requêtes paramétrées uniquement, jokers `LIKE` échappés, tri limité à une liste blanche de colonnes. Des chaînes d'injection sont testées.
- **XSS** : React échappe toutes les valeurs affichées, aucun `dangerouslySetInnerHTML`, CSP stricte (`script-src 'self'`, le script du thème est un fichier externe).
- **Contrôle d'accès** : rôle vérifié par route, périmètre vérifié dans chaque requête SQL. Une ressource hors périmètre renvoie 404 pour ne pas révéler son existence.
- **Informations sensibles** : aucune donnée sensible dans le front ni dans les réponses (pas de hachage, pas de détails SQL, pas de pile d'appels). `.env` est exclu de Git. Les journaux masquent les cookies.
- **Sessions** : la déconnexion incrémente `session_version` : un jeton copié avant la déconnexion devient inutilisable. Un changement de mot de passe ou de rôle a le même effet.
- **Limites de débit** : 10 échecs de connexion / 15 min par IP, 20 par adresse e-mail (attaque répartie sur plusieurs IP), 600 requêtes / min par IP sur toute l'API (réponse 429 avec un message clair). `TRUST_PROXY` (0 par défaut) indique combien de proxys sont de confiance : sans proxy, l'en-tête `X-Forwarded-For` est ignoré et ne peut pas servir à contourner les limites.
- **En-têtes** : Helmet avec CSP stricte, `frame-ancestors 'none'` et `X-Frame-Options: DENY` (anti-clickjacking), `form-action 'self'`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` sur l'API.
- **Entrées** : le caractère NUL est refusé (400) dans le corps, les paramètres et l'URL ; les erreurs PostgreSQL d'encodage ou de date sont traduites en 400 avec un message clair au lieu d'une erreur 500.
- **Export CSV** : les cellules commençant par `=`, `+`, `-`, `@`, tabulation ou retour chariot sont préfixées d'une apostrophe, pour qu'un tableur ne les exécute pas comme formules.
- **Concurrence** : transactions avec `SELECT … FOR UPDATE / FOR SHARE` pour la suppression de projet, la suppression d'utilisateur et le changement de statut. Les contraintes en base restent la garantie finale.

## 6. Décisions sur les points non précisés par le cahier des charges

| N° | Question | Décision retenue |
| --- | --- | --- |
| A1 | Rôles | Trois rôles exactement : Administrateur, Chef de projet, Employé |
| A2 | « Projets auxquels l'employé participe » | Un employé participe à un projet s'il a au moins une tâche assignée dans ce projet |
| A3 | Supprimer un employé qui a des tâches non commencées ou terminées | Autorisé : ses tâches restantes sont désassignées (et la confirmation l'annonce) |
| A4 | Supprimer un chef qui dirige des projets | Refusé tant qu'il dirige des projets |
| A5 | Droits de l'administrateur sur les projets et tâches | Lecture seule (il supervise) ; il gère les utilisateurs |
| A6 | Champs d'un projet | Nom (3 à 100 caractères) et description (2 000 caractères max.) |
| A7 | Tableau de bord de l'employé | Non prévu par le cahier des charges : l'employé a un résumé « Mes tâches » |
| A8 | Transitions de statut d'une tâche | Libres, avec confirmation pour rouvrir une tâche terminée |
| A9 | Date limite | Obligatoire, pas dans le passé à la création ; une date passée peut être conservée lors d'une modification si elle n'est pas changée |
| A10 | Identifiant de connexion | L'adresse e-mail |
| A11 | Création des administrateurs | Par script (`db:create-admin`) ; l'interface gère les chefs et les employés ; un changement de rôle est refusé s'il casse des données |
| A12 | Mot de passe oublié | Pas d'e-mail (hors périmètre) : l'administrateur réinitialise le mot de passe |
| A13 | Image de fond | Aucun générateur d'images n'était disponible et les banques d'images étaient inaccessibles : fond en dégradé CSS, avec une photo optionnelle `frontend/public/background.jpg` |
| A17 | Période d'un projet (demandée par le client, absente du cahier des charges) | Dates de début et de fin obligatoires ; fin ≥ début ; fin pas dans le passé à la création ; la période doit toujours couvrir les dates limites des tâches ; « fin dépassée » signalée si le projet n'est pas terminé |
| A15 | Date limite trop lointaine | Refusée au-delà de 5 ans (faute de frappe sur l'année, par ex. 2062 au lieu de 2026) |
| A16 | Échéance proche | Tâche non terminée dont la date limite tombe aujourd'hui ou dans les 2 jours suivants |
| A14 | Interface | Version ordinateur uniquement (largeur ≥ 1200 px), à la demande du client |

## 7. Interface

- Thème « verre dépoli » rose et mauve : fond en dégradé flouté, barre latérale translucide groupée (Principal, Pilotage, Administration), pastille blanche pour l'onglet actif, bouton principal noir, filtres en segments, barres de progression colorées, graphique en anneau multicolore.
- Bouton **Réglages** (roue dentée, `components/Settings.tsx`) : apparence **Clair**, **Sombre** ou **Automatique** (suit le système), choix mémorisé, fondu des couleurs au changement.
- Animations : transition entre les pages, pastille de navigation qui glisse vers l'onglet actif, cartes et lignes qui apparaissent en cascade, chiffres du tableau de bord qui défilent jusqu'à leur valeur, barres de progression qui se remplissent, anneau animé, fenêtres et notifications animées, fond qui dérive lentement. Toutes sont désactivées si le système demande de réduire les animations (`prefers-reduced-motion`). Outils : `framer-motion` et animations CSS ; icônes `lucide-react`, graphiques `recharts`.
- Fonctionnalités de confort (compatibles avec le cahier des charges, sans nouvelle règle métier) : vue **Kanban** (glisser-déposer = changement de statut, mêmes droits que la liste), **Calendrier** des dates limites, **historique** de chaque tâche (table `task_history`, migration `002`), **échéances proches**, **charge par employé** sur le tableau de bord, recherche **Ctrl+K**, **export CSV** et impression / PDF du tableau de bord, **filtres enregistrés** (stockés dans le navigateur, par utilisateur).
- Prévention des erreurs : nom de projet, titre de tâche et e-mail déjà pris signalés pendant la saisie (le bouton d'envoi reste désactivé, le serveur revérifie toujours) ; date limite bornée entre aujourd'hui et 5 ans ; avertissement quand une tâche garde une date limite dépassée ; confirmation pour rouvrir une tâche terminée ; confirmation avant de fermer un formulaire modifié sans l'enregistrer ; bouton « Enregistrer » désactivé tant que rien n'a changé.
- Accessibilité : contrastes vérifiés (texte blanc sur fond assombri), focus visible, fenêtres modales avec piège de focus et fermeture par Échap, libellés sur tous les champs.
- Fichiers : `frontend/src/styles/tokens.css` (couleurs et rayons) et `frontend/src/styles/app.css` (composants).

## 8. Variables d'environnement

Voir [`backend/.env.example`](../backend/.env.example). Principales : `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRES_IN_HOURS`, `PORT`, `CORS_ORIGIN`, `APP_TIMEZONE`, `BCRYPT_COST`, `LOGIN_RATE_LIMIT`, `LOGIN_RATE_LIMIT_PER_EMAIL`, `API_RATE_LIMIT`, `TRUST_PROXY`, `WEB_DIST_DIR`, `LOG_LEVEL`. Pour les tests, `TEST_DATABASE_URL` pointe vers la base `gestion_projets_test`.
