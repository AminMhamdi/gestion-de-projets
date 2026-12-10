-- =====================================================================
-- Dates de début et de fin d'un projet (demandées par le client).
-- Les projets existants reçoivent une période qui couvre déjà leurs
-- tâches : début = plus ancienne date entre la création et les dates
-- limites, fin = plus lointaine date limite (au minimum la date de début).
-- =====================================================================
ALTER TABLE projects
  ADD COLUMN date_debut date,
  ADD COLUMN date_fin   date;

UPDATE projects p
   SET date_debut = LEAST(p.created_at::date, COALESCE(t.min_d, p.created_at::date)),
       date_fin   = GREATEST(p.created_at::date, COALESCE(t.max_d, p.created_at::date))
  FROM (SELECT p2.id, min(t2.date_limite) AS min_d, max(t2.date_limite) AS max_d
          FROM projects p2 LEFT JOIN tasks t2 ON t2.project_id = p2.id
         GROUP BY p2.id) t
 WHERE t.id = p.id;

-- Valeurs par défaut pour les insertions directes en SQL (scripts) ; l'API exige toujours les deux dates.
ALTER TABLE projects
  ALTER COLUMN date_debut SET DEFAULT CURRENT_DATE,
  ALTER COLUMN date_fin   SET DEFAULT (CURRENT_DATE + interval '1 year')::date,
  ALTER COLUMN date_debut SET NOT NULL,
  ALTER COLUMN date_fin   SET NOT NULL,
  ADD CONSTRAINT projects_dates_order CHECK (date_fin >= date_debut);

-- La vue expose les deux dates (ajoutées en fin de liste, comme l'exige CREATE OR REPLACE VIEW).
CREATE OR REPLACE VIEW project_overview AS
SELECT
  p.id,
  p.nom,
  p.description,
  p.chef_id,
  p.created_at,
  p.updated_at,
  count(t.id)::int                                                    AS total_taches,
  count(t.id) FILTER (WHERE t.statut = 'NON_COMMENCEE')::int          AS taches_non_commencees,
  count(t.id) FILTER (WHERE t.statut = 'EN_COURS')::int               AS taches_en_cours,
  count(t.id) FILTER (WHERE t.statut = 'TERMINEE')::int               AS taches_terminees,
  count(t.id) FILTER (WHERE t.statut <> 'TERMINEE'
                        AND t.date_limite < CURRENT_DATE)::int        AS taches_en_retard,
  CASE
    WHEN count(t.id) = count(t.id) FILTER (WHERE t.statut = 'NON_COMMENCEE') THEN 'NON_COMMENCE'
    WHEN count(t.id) = count(t.id) FILTER (WHERE t.statut = 'TERMINEE')      THEN 'TERMINE'
    ELSE 'EN_COURS'
  END                                                                 AS statut,
  CASE WHEN count(t.id) = 0 THEN 0
       ELSE round(100.0 * count(t.id) FILTER (WHERE t.statut = 'TERMINEE') / count(t.id))::int
  END                                                                 AS avancement,
  p.date_debut,
  p.date_fin
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id
GROUP BY p.id;
