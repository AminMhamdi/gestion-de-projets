-- Historique des changements d'une tâche (qui, quand, quoi).
-- L'auteur est conservé en texte (auteur_label) pour que l'historique reste lisible
-- même si le compte est supprimé plus tard.
CREATE TYPE task_history_action AS ENUM ('CREATION', 'MODIFICATION', 'STATUT');

CREATE TABLE task_history (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id      uuid NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  auteur_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  auteur_label text NOT NULL CHECK (char_length(auteur_label) BETWEEN 1 AND 200),
  action       task_history_action NOT NULL,
  changements  jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(changements) = 'array'),
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX task_history_task_idx ON task_history (task_id, created_at DESC);
