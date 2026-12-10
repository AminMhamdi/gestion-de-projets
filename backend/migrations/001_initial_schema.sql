-- =====================================================================
-- Plateforme de gestion de projets et de tâches — schéma initial
-- PostgreSQL 16. Chaque règle d'intégrité du cahier des charges est
-- doublée ici par une contrainte, pour qu'aucune donnée incohérente
-- ne puisse être enregistrée, même en contournant l'API.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS pg_trgm;   -- recherche partielle sur les titres
CREATE EXTENSION IF NOT EXISTS unaccent;  -- recherche insensible aux accents

-- unaccent() n'est pas IMMUTABLE : enveloppe utilisable dans un index.
CREATE OR REPLACE FUNCTION f_unaccent(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT public.unaccent('public.unaccent'::regdictionary, $1) $$;

CREATE TYPE user_role     AS ENUM ('ADMIN', 'CHEF_PROJET', 'EMPLOYE');
CREATE TYPE task_status   AS ENUM ('NON_COMMENCEE', 'EN_COURS', 'TERMINEE');
CREATE TYPE task_priority AS ENUM ('FAIBLE', 'MOYENNE', 'HAUTE');

-- ------------------------------------------------------------- users
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  prenom        varchar(60)  NOT NULL CHECK (btrim(prenom) <> ''),
  nom           varchar(60)  NOT NULL CHECK (btrim(nom) <> ''),
  email         varchar(254) NOT NULL CHECK (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND email = lower(btrim(email))),
  password_hash char(60)     NOT NULL CHECK (password_hash LIKE '$2%'),
  role          user_role    NOT NULL,
  -- Incrémenté à chaque changement de mot de passe ou de rôle :
  -- invalide immédiatement les sessions (JWT) déjà émises.
  session_version integer    NOT NULL DEFAULT 0,
  created_at    timestamptz  NOT NULL DEFAULT now(),
  updated_at    timestamptz  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_unique ON users (lower(email));
CREATE INDEX users_role_idx ON users (role);

-- ---------------------------------------------------------- projects
CREATE TABLE projects (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nom         varchar(100)  NOT NULL CHECK (char_length(btrim(nom)) BETWEEN 3 AND 100),
  description varchar(2000),
  chef_id     uuid NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
-- RG-02 : nom unique, sans tenir compte de la casse ni des espaces.
CREATE UNIQUE INDEX projects_nom_unique ON projects (lower(btrim(nom)));
CREATE INDEX projects_chef_idx ON projects (chef_id);

-- ------------------------------------------------------------- tasks
CREATE TABLE tasks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- RG-04 : une tâche appartient obligatoirement à un projet.
  -- RG-03 : RESTRICT interdit de supprimer un projet qui contient des tâches.
  project_id  uuid NOT NULL REFERENCES projects (id) ON DELETE RESTRICT,
  titre       varchar(150) NOT NULL CHECK (char_length(btrim(titre)) BETWEEN 3 AND 150),
  description varchar(2000),
  statut      task_status   NOT NULL DEFAULT 'NON_COMMENCEE',
  priorite    task_priority NOT NULL DEFAULT 'MOYENNE',
  date_limite date NOT NULL,
  assignee_id uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
-- Prévention des doublons : un même titre une seule fois par projet.
CREATE UNIQUE INDEX tasks_titre_unique_per_project ON tasks (project_id, lower(btrim(titre)));
CREATE INDEX tasks_project_statut_idx  ON tasks (project_id, statut);
CREATE INDEX tasks_assignee_statut_idx ON tasks (assignee_id, statut);
CREATE INDEX tasks_date_limite_idx     ON tasks (date_limite);
CREATE INDEX tasks_priorite_idx        ON tasks (priorite);
CREATE INDEX tasks_titre_trgm_idx      ON tasks USING gin (f_unaccent(lower(titre)) gin_trgm_ops);

-- ------------------------------------------- contrôles de rôle (triggers)
-- RG : le chef d'un projet doit avoir le rôle CHEF_PROJET.
CREATE OR REPLACE FUNCTION check_project_chef_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.chef_id AND role = 'CHEF_PROJET') THEN
    RAISE EXCEPTION 'Le responsable du projet doit être un chef de projet'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'projects_chef_role';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER projects_chef_role BEFORE INSERT OR UPDATE OF chef_id ON projects
  FOR EACH ROW EXECUTE FUNCTION check_project_chef_role();

-- RG-05 : une tâche ne peut être assignée qu'à un employé.
CREATE OR REPLACE FUNCTION check_task_assignee_role() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.assignee_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.assignee_id AND role = 'EMPLOYE') THEN
    RAISE EXCEPTION 'Une tâche ne peut être assignée qu''à un employé'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'tasks_assignee_role';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER tasks_assignee_role BEFORE INSERT OR UPDATE OF assignee_id ON tasks
  FOR EACH ROW EXECUTE FUNCTION check_task_assignee_role();

-- Changement de rôle interdit s'il casse une donnée existante (décision A11).
CREATE OR REPLACE FUNCTION check_user_role_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role <> OLD.role THEN
    IF OLD.role = 'CHEF_PROJET' AND EXISTS (SELECT 1 FROM projects WHERE chef_id = OLD.id) THEN
      RAISE EXCEPTION 'Ce chef de projet dirige encore des projets'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'users_role_change_chef';
    END IF;
    IF OLD.role = 'EMPLOYE' AND EXISTS (SELECT 1 FROM tasks WHERE assignee_id = OLD.id) THEN
      RAISE EXCEPTION 'Cet employé a encore des tâches assignées'
        USING ERRCODE = 'check_violation', CONSTRAINT = 'users_role_change_employe';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER users_role_change BEFORE UPDATE OF role ON users
  FOR EACH ROW EXECUTE FUNCTION check_user_role_change();

-- RG-06 : impossible de supprimer un employé ayant des tâches « En cours ».
CREATE OR REPLACE FUNCTION check_user_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM tasks WHERE assignee_id = OLD.id AND statut = 'EN_COURS') THEN
    RAISE EXCEPTION 'Cet employé a des tâches en cours'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'users_delete_tasks_in_progress';
  END IF;
  RETURN OLD;
END $$;
CREATE TRIGGER users_delete_guard BEFORE DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION check_user_delete();

-- --------------------------------------------- horodatage automatique
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER users_touch    BEFORE UPDATE ON users    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER projects_touch BEFORE UPDATE ON projects FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER tasks_touch    BEFORE UPDATE ON tasks    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

-- ------------------------------------------------ vue de synthèse projet
-- RG-01 : le statut d'un projet est calculé, jamais stocké.
-- RG-09 : en retard = date limite passée et tâche non terminée.
-- CURRENT_DATE suit le fuseau de la session (fixé par l'application).
CREATE VIEW project_overview AS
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
  END                                                                 AS avancement
FROM projects p
LEFT JOIN tasks t ON t.project_id = p.id
GROUP BY p.id;
