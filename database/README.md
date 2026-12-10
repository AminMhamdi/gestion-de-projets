# Base de données

| Fichier | Contenu |
| --- | --- |
| `schema.sql` | Script SQL complet de création (types, tables, contraintes, triggers, vue). Concaténation des migrations `backend/migrations/001` à `004` (schéma initial, historique des tâches, dates des projets, notifications). |
| `seed-demo.sql` | Jeu de données de **test** (comptes `@demo.local`). Ne jamais charger en production. |

En pratique, utilisez plutôt les commandes de l'application, qui tiennent un historique des migrations :

```bash
npm run db:migrate        # crée / met à jour le schéma
npm run db:seed-demo      # (facultatif) données de test, dates relatives à aujourd'hui
```

Chargement manuel avec `psql` (base vide) :

```bash
psql -U postgres -d gestion_projets -f database/schema.sql
psql -U postgres -d gestion_projets -f database/seed-demo.sql
```
