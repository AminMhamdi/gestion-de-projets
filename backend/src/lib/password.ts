import bcrypt from 'bcrypt';
import { config } from '../config.js';

export const hashPassword = (plain: string) => bcrypt.hash(plain, config.BCRYPT_COST);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

// Hachage factice : la vérification prend le même temps qu'un compte existe ou non
// (empêche de deviner les adresses e-mail enregistrées par mesure du temps de réponse).
let dummyHash: Promise<string> | null = null;
export const getDummyHash = () => (dummyHash ??= bcrypt.hash('mot-de-passe-factice-0', config.BCRYPT_COST));
