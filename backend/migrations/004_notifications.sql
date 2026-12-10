-- Notifications dans l'application (ajout demandé par le client, hors cahier des charges).
-- Pas d'e-mail ni de notification push : tout reste dans l'interface.

CREATE TYPE notification_type AS ENUM (
  'TACHE_ASSIGNEE',
  'TACHE_RETIREE',
  'TACHE_MODIFIEE',
  'TACHE_SUPPRIMEE',
  'STATUT_CHANGE',
  'PROJET_TERMINE',
  'ECHEANCE_PROCHE',
  'TACHE_EN_RETARD',
  'FIN_PROJET_PROCHE',
  'FIN_PROJET_DEPASSEE',
  'PROJET_CREE',
  'PROJET_SUPPRIME',
  'TACHE_SANS_RESPONSABLE'
);

CREATE TABLE notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        notification_type NOT NULL,
  message     text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 500),
  -- liens facultatifs : une notification disparaît avec sa tâche ou son projet
  task_id     uuid REFERENCES tasks(id) ON DELETE CASCADE,
  project_id  uuid REFERENCES projects(id) ON DELETE CASCADE,
  -- les rappels d'échéance ne sont créés qu'une fois par tâche et par date
  dedup_key   text,
  lu          boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX notifications_dedup ON notifications (user_id, dedup_key) WHERE dedup_key IS NOT NULL;
CREATE INDEX notifications_user_idx ON notifications (user_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (user_id) WHERE NOT lu;
