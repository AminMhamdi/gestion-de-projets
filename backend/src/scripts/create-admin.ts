/**
 * Crée (ou réinitialise) un compte administrateur — décision A11 : les
 * administrateurs ne se créent pas depuis l'interface.
 * Usage : npm run db:create-admin -- --email admin@exemple.com --prenom Ali --nom Ben
 * Le mot de passe est lu dans ADMIN_PASSWORD (jamais en argument : il resterait dans l'historique).
 */
import { parseArgs } from 'node:util';
import { emailSchema, passwordSchema } from '@gp/shared';
import { pool } from '../db/pool.js';
import { hashPassword } from '../lib/password.js';

const { values } = parseArgs({
  options: { email: { type: 'string' }, prenom: { type: 'string' }, nom: { type: 'string' } },
});
const email = emailSchema.safeParse(values.email ?? '');
const password = passwordSchema.safeParse(process.env.ADMIN_PASSWORD ?? '');
const prenom = (values.prenom ?? 'Administrateur').trim();
const nom = (values.nom ?? 'Principal').trim();

if (!email.success) {
  console.error('E-mail invalide : --email prenom.nom@entreprise.com');
  process.exit(1);
}
if (!password.success) {
  console.error(`ADMIN_PASSWORD invalide : ${password.error.issues[0]?.message}`);
  process.exit(1);
}
const hash = await hashPassword(password.data);
const { rows } = await pool.query<{ inserted: boolean }>(
  `INSERT INTO users (prenom, nom, email, password_hash, role) VALUES ($1, $2, $3, $4, 'ADMIN')
   ON CONFLICT (lower(email)) DO UPDATE
     SET password_hash = EXCLUDED.password_hash, session_version = users.session_version + 1
     WHERE users.role = 'ADMIN'
   RETURNING (xmax = 0) AS inserted`,
  [prenom, nom, email.data, hash],
);
if (!rows[0]) {
  console.error('Cette adresse appartient déjà à un compte non administrateur.');
  process.exitCode = 1;
} else {
  console.log(rows[0].inserted ? `Administrateur créé : ${email.data}` : `Mot de passe administrateur réinitialisé : ${email.data}`);
}
await pool.end();
