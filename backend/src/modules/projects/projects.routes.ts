import { Router } from 'express';
import { z } from 'zod';
import { LIMITS, normalizeLabel, projectCreateSchema, projectUpdateSchema } from '@gp/shared';
import { pool } from '../../db/pool.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { parse, parseId } from '../../middleware/validate.js';
import * as service from './projects.service.js';

export const projectsRouter = Router();
projectsRouter.use(requireAuth);

const listQuery = z.object({ q: z.string().trim().max(LIMITS.search.max).optional() });

projectsRouter.get('/', async (req, res) => {
  const { q } = parse(listQuery, req.query);
  res.json({ items: await service.listProjects(currentUser(req), q) });
});

const availabilityQuery = z.object({
  nom: z.string().max(LIMITS.projectName.max + 50),
  excludeId: z.string().uuid().optional(),
});

/**
 * Vérification préalable (avant envoi du formulaire) : le nom est-il libre ?
 * Le nom doit être unique dans toute la plateforme (RG-02) ; la réponse ne
 * révèle rien d'autre que « libre / déjà pris ». La contrainte en base reste la garantie.
 */
projectsRouter.get('/name-available', requireRole('CHEF_PROJET'), async (req, res) => {
  const { nom, excludeId } = parse(availabilityQuery, req.query);
  const clean = normalizeLabel(nom);
  if (clean.length < LIMITS.projectName.min) return res.json({ available: true });
  const { rows } = await pool.query<{ taken: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM projects WHERE lower(btrim(nom)) = lower($1) AND ($2::uuid IS NULL OR id <> $2)) AS taken`,
    [clean, excludeId ?? null],
  );
  res.json({ available: !rows[0]!.taken });
});

projectsRouter.get('/:id', async (req, res) => {
  res.json({ project: await service.getProject(currentUser(req), parseId(req.params.id, 'Projet')) });
});

projectsRouter.post('/', requireRole('CHEF_PROJET'), async (req, res) => {
  res.status(201).json({ project: await service.createProject(currentUser(req), parse(projectCreateSchema, req.body)) });
});

projectsRouter.patch('/:id', requireRole('CHEF_PROJET'), async (req, res) => {
  const id = parseId(req.params.id, 'Projet');
  res.json({ project: await service.updateProject(currentUser(req), id, parse(projectUpdateSchema, req.body)) });
});

projectsRouter.delete('/:id', requireRole('CHEF_PROJET'), async (req, res) => {
  await service.deleteProject(currentUser(req), parseId(req.params.id, 'Projet'));
  res.status(204).end();
});
