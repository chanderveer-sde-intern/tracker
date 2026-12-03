import { prisma } from '../db';
import { HttpError } from '../errors';

// Resolves a public projectKey to a project and enforces the origin allowlist.
// Empty allowlist = any origin (convenient in development).
export async function authorizeProject(projectKey: string, origin: string | undefined) {
  const project = await prisma.project.findUnique({ where: { projectKey } });
  if (!project) throw new HttpError(401, 'Invalid projectKey');

  if (project.allowedOrigins.length > 0) {
    if (!origin || !project.allowedOrigins.includes(origin)) {
      throw new HttpError(403, 'Origin not allowed for this project');
    }
  }
  return project;
}
