import type { Express } from 'express';
import { z } from 'zod';
import type { SkillSource } from '../../shared/types.js';
import { skillSources } from '../agent/skills.js';
import { HttpError } from '../httpError.js';
import { addSkills, parseRepoLink, previewSkills, removeSkills, type RepoLink } from '../hub/githubSkills.js';

function readLink(body: unknown): RepoLink {
  const { link } = z.object({ link: z.string() }).parse(body);
  try {
    return parseRepoLink(link);
  } catch (error) {
    throw new HttpError(400, (error as Error).message);
  }
}

/** Lists, adds and removes the skills that the model can use. */
export function addSkillRoutes(app: Express): void {
  app.get('/api/skills', (_req, res) => {
    res.json(skillSources().map(({ id, name, url, skills }): SkillSource => ({ id, name, url, skills })));
  });
  app.post('/api/skills/find', async (req, res) => void res.json(await previewSkills(readLink(req.body))));
  /** The window shows what is in the repository and asks before it calls this. */
  app.post('/api/skills', async (req, res) => void res.status(201).json({ id: await addSkills(readLink(req.body)) }));
  app.delete('/api/skills/:id', async (req, res) => {
    await removeSkills(req.params.id);
    res.status(204).end();
  });
}
