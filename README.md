# Gestion de projets — Plateforme web de gestion de projets et de tâches

Application réalisée d'après le cahier des charges « Plateforme Web de Gestion de Projets et de Tâches » (ISSAT Kasserine, TP Software Development, 3 GLSI).

- **Frontend** : React + TypeScript (SPA, Vite), interface « Liquid Glass » pour ordinateur.
- **Backend** : Node.js + Express (API REST JSON), TypeScript.
- **Base de données** : PostgreSQL 16.
- **Sécurité** : authentification JWT en cookie httpOnly, mots de passe hachés avec bcrypt, requêtes SQL paramétrées, contrôle des rôles sur chaque route.

![Tableau de bord](docs/captures/tableau-de-bord-admin.png)

## Documentation

| Document | Contenu |
| --- | --- |
| [docs/DOCUMENTATION_TECHNIQUE.md](docs/DOCUMENTATION_TECHNIQUE.md) | Architecture, modèle de données, règles métier, API, sécurité, choix et décisions |
| [docs/GUIDE_UTILISATEUR.md](docs/GUIDE_UTILISATEUR.md) | Utilisation de l'application par rôle |
| [docs/RAPPORT_TESTS.md](docs/RAPPORT_TESTS.md) | Stratégie et résultats des tests |
| [database/](database/) | Script SQL de création et jeu de données de test |

## Prérequis

- **Node.js 20 ou plus** (testé avec Node 22) et npm.
- **PostgreSQL 16** : soit installé sur la machine, soit via Docker Desktop (`docker-compose.yml` fourni).
- Un navigateur récent (Chrome, Edge, Firefox, Safari). L'interface est conçue pour ordinateur (largeur ≥ 1200 px).

## Démarrage rapide (Windows, avec Docker Desktop)

Ouvrez Docker Desktop, puis dans PowerShell, depuis le dossier du projet :

```powershell
npm install
npm run dev
```

`npm run dev` fait tout, dans l'ordre :

1. crée `backend/.env` à partir de `backend/.env.example` s'il n'existe pas, avec un `JWT_SECRET` aléatoire ;
2. démarre PostgreSQL 16 dans Docker (bases `gestion_projets` et `gestion_projets_test`, utilisateur `postgres`, mot de passe `postgres`, port 5432) ;
3. crée ou met à jour les tables (migrations) ;
4. lance le **backend** (API sur http://localhost:4000) et le **frontend** (interface sur http://localhost:5173) dans le même terminal.

Ouvrez http://localhost:5173. `Ctrl+C` arrête les deux serveurs. PostgreSQL continue de tourner dans Docker (`docker compose down` pour l'arrêter ; les données sont conservées).

La base est vide au premier lancement. Pour essayer l'application, chargez le jeu de données de démonstration (une seule fois, sur une base vide) :

```powershell
npm run db:seed-demo
```

Comptes de démonstration (mot de passe commun `Demo2026!`) : `admin@demo.local`, `chef1@demo.local`, `chef2@demo.local`, `emp1@demo.local` à `emp4@demo.local`. Ce sont des données fictives. La commande refuse de s'exécuter en production ou si des projets existent déjà.

## Sans Docker

Installez PostgreSQL 16, créez les bases `gestion_projets` et `gestion_projets_test` (pgAdmin ou `psql`), puis indiquez votre connexion dans `backend/.env` (`DATABASE_URL`). `npm run dev` détecte l'absence de Docker et utilise cette base.

Toutes les variables sont décrites dans `backend/.env.example`. L'API refuse de démarrer si une valeur est invalide et dit laquelle.

## Créer un vrai administrateur

Les comptes administrateurs ne se créent pas depuis l'interface. Le mot de passe est lu dans la variable `ADMIN_PASSWORD`, pour ne pas rester dans l'historique des commandes.

PowerShell :

```powershell
$env:ADMIN_PASSWORD="ChoisissezUnMotDePasse1"
npm run db:create-admin -- --email admin@entreprise.com --prenom Prénom --nom Nom
Remove-Item Env:ADMIN_PASSWORD
```

Bash :

```bash
ADMIN_PASSWORD='ChoisissezUnMotDePasse1' npm run db:create-admin -- --email admin@entreprise.com --prenom Prénom --nom Nom
```

Relancer la commande avec la même adresse réinitialise le mot de passe de cet administrateur.

## Autres commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev:backend` | lance uniquement l'API |
| `npm run dev:frontend` | lance uniquement l'interface |
| `npm run db:up` | démarre uniquement PostgreSQL (Docker) |
| `npm run db:migrate` | applique les migrations |
| `npm run db:seed-test` | charge un jeu d'essai complet (23 comptes aux noms arabes fictifs, 8 projets, 48 tâches) dans une base vide ; ajoutez `-- --reset` pour **effacer** les données existantes avant. Mot de passe : `Essai2026!` |

### Tester plusieurs rôles dans le même navigateur

La session est un cookie propre à chaque adresse. Ouvrez chaque rôle sur une adresse différente, par exemple http://admin.localhost:5173, http://chef.localhost:5173 et http://employe.localhost:5173 (Chrome et Edge envoient automatiquement `*.localhost` vers votre ordinateur). Chaque onglet garde alors son propre compte.

## Lancer en production

```bash
npm run build
```

Puis dans `backend/.env` : `NODE_ENV=production` et `WEB_DIST_DIR=../frontend/dist`. Ensuite :

```bash
npm run db:migrate:prod -w @gp/backend
npm start
```

L'API sert alors l'interface sur le même port (http://localhost:4000). En production, le cookie de session est marqué `Secure` : l'application doit être servie en HTTPS (derrière un proxy comme Nginx ou Caddy), ou ouverte sur `localhost`. Derrière un proxy, réglez `TRUST_PROXY=1` (nombre de proxys de confiance) pour que les limites de tentatives s'appliquent à la vraie adresse IP des visiteurs.

## Tests

```bash
npm test            # tests unitaires et d'API (shared, backend, frontend)
npm run test:e2e    # parcours dans le navigateur (voir docs/RAPPORT_TESTS.md)
npm run typecheck   # vérification TypeScript
```

Les tests d'API utilisent la base `gestion_projets_test`, entièrement vidée et recréée à chaque lancement. Pour une autre base : variable `TEST_DATABASE_URL`.

## Image d'arrière-plan

L'interface affiche un fond flouté rose et mauve généré en CSS. Pour utiliser une photo, déposez un fichier `frontend/public/background.jpg` : il est flouté et voilé automatiquement pour préserver la lisibilité. Sans ce fichier, le fond dégradé reste affiché.

## Structure

```
backend/      API Express : modules auth, users, projects, tasks, dashboard
  migrations/   scripts SQL versionnés
  test/         tests d'API contre PostgreSQL
frontend/     SPA React : pages, composants, formulaires
  e2e/          parcours navigateur (Playwright)
shared/       règles métier et schémas de validation communs au backend et au frontend
scripts/      préparation automatique avant `npm run dev`
database/     schema.sql, seed-demo.sql
docs/         documentation technique, guide utilisateur, rapport de tests
```

Le dossier `shared/` contient une seule copie des règles de validation (longueurs, formats, statuts). Le frontend s'en sert pour guider la saisie, le backend pour revalider chaque requête : les deux appliquent donc toujours exactement les mêmes règles.
