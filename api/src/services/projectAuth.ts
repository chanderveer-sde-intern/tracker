import { prisma } from '../db';
import { config } from '../config';
import { HttpError } from '../errors';

// Resolves a public projectKey to a project and enforces the origin allowlist.
// In development an empty allowlist means "any origin". In production it is an error,
// so a project can never be left wide open by accident.
export async function authorizeProject(projectKey: string, origin: string | undefined) {
  const project = await prisma.project.findUnique({ where: { projectKey } });
  if (!project) throw new HttpError(401, 'Invalid projectKey');

  if (project.allowedOrigins.length === 0) {
    if (config.requireOriginAllowlist) {
      throw new HttpError(403, 'This project has no allowed origins configured');
    }
  } else if (!origin || !project.allowedOrigins.includes(origin)) {
    throw new HttpError(403, 'Origin not allowed for this project');
  }
  return project;
}
