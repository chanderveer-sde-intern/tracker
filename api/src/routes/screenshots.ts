import { Router } from 'express';
import { randomUUID } from 'crypto';
import { z } from 'zod';
import { config } from '../config';
import { prisma } from '../db';
import { HttpError } from '../errors';
import { pathParam } from '../utils/params';
import { requireAdmin } from '../middleware/auth';
import { authorizeProject } from '../services/projectAuth';
import { ensureSession } from '../services/sessionService';
import { storage } from '../services/storage';

export const screenshotsRouter = Router();

const EXTENSIONS = { 'image/jpeg': 'jpg', 'image/png': 'png' } as const;
// First bytes of a real file of each type. We never trust the type the client claims.
const MAGIC: Record<keyof typeof EXTENSIONS, number[]> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47],
};

const bodySchema = z.object({
  projectKey: z.string().min(1).max(100),
  sessionId: z.string().min(8).max(100),
  url: z.string().max(2048),
  label: z.string().max(100).optional(),
  capturedAt: z.number().positive().optional(), // epoch ms, visitor's clock
  width: z.number().int().positive().max(10_000),
  height: z.number().int().positive().max(20_000),
  mimeType: z.enum(['image/jpeg', 'image/png']),
  data: z.string().min(1), // base64 image bytes
});

// POST /screenshots  (called by the SDK, so it is public like /events/batch)
screenshotsRouter.post('/', async (req, res) => {
  const body = bodySchema.parse(req.body);

  // Base64 is about 4/3 the size of the bytes it carries: reject early, before decoding
  if (body.data.length > Math.ceil(config.screenshotMaxBytes * 1.4)) {
    throw new HttpError(413, 'Screenshot too large');
  }

  const project = await authorizeProject(body.projectKey, req.get('origin'));
  const session = await ensureSession(project.id, body.sessionId);

  const bytes = Buffer.from(body.data, 'base64');
  if (bytes.length === 0 || bytes.length > config.screenshotMaxBytes) {
    throw new HttpError(413, 'Screenshot too large');
  }
  if (!MAGIC[body.mimeType].every((b, i) => bytes[i] === b)) {
    throw new HttpError(400, 'File content does not match its declared type');
  }

  const existing = await prisma.screenshot.count({ where: { sessionId: session.id } });
  if (existing >= config.maxScreenshotsPerSession) {
    throw new HttpError(429, 'Screenshot limit reached for this session');
  }

  // The file name is generated here. Nothing the client sent ends up in the path.
  const id = randomUUID();
  const objectKey = `${project.id}/${id}.${EXTENSIONS[body.mimeType]}`;
  // The driver returns the reference to keep: the same path for a local file, "ik:<fileId>:<path>" for ImageKit
  const storageKey = await storage.put(objectKey, bytes, body.mimeType);

  try {
    await prisma.screenshot.create({
      data: {
        id,
        sessionId: session.id,
        url: body.url,
        label: body.label,
        mimeType: body.mimeType,
        sizeBytes: bytes.length,
        width: body.width,
        height: body.height,
        storageKey,
        capturedAt: new Date(body.capturedAt ?? Date.now()),
      },
    });
  } catch (err) {
    await storage.delete(storageKey).catch(() => undefined); // don't leave an orphan file
    throw err;
  }

  req.log.info({ screenshotId: id, sessionId: session.id, bytes: bytes.length }, 'screenshot stored');
  res.status(201).json({ id });
});

// GET /screenshots/:id/image  (admin only)
screenshotsRouter.get('/:id/image', requireAdmin, async (req, res) => {
  const shot = await prisma.screenshot.findUnique({ where: { id: pathParam(req.params.id) } });
  if (!shot) throw new HttpError(404, 'Screenshot not found');

  let data: Buffer;
  try {
    data = await storage.get(shot.storageKey);
  } catch (err) {
    req.log.warn({ err, screenshotId: shot.id }, 'could not read screenshot from storage');
    throw new HttpError(404, 'Image file is missing');
  }
  res.set({
    'Content-Type': shot.mimeType,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=3600',
  });
  res.send(data);
});
