import { createHmac } from 'crypto';
import { mkdir, readFile, rm, writeFile } from 'fs/promises';
import path from 'path';
import { config } from '../config';

// Where screenshot files live. Pick the driver with STORAGE_DRIVER in api/.env:
//   local     a folder on this machine (default, good for development)
//   imagekit  ImageKit cloud storage (files are uploaded as PRIVATE)
//
// put() returns the reference that is saved in the database (screenshots.storage_key):
//   local     "<projectId>/<id>.jpg"
//   imagekit  "ik:<fileId>:<filePath>"
// get() and delete() look at the reference itself, so screenshots saved earlier in the local
// folder keep working after you switch to ImageKit.
export interface StorageDriver {
  put(key: string, data: Buffer, mimeType: string): Promise<string>;
  get(ref: string): Promise<Buffer>;
  delete(ref: string): Promise<void>;
}

// ---------------------------------------------------------------------------------------
// Local folder
// ---------------------------------------------------------------------------------------

// Refuse any key that would escape the storage folder (for example "../../etc/passwd")
function resolveSafe(key: string): string {
  const full = path.resolve(config.storageDir, key);
  if (!full.startsWith(config.storageDir + path.sep)) throw new Error('Invalid storage key');
  return full;
}

const localDriver: StorageDriver = {
  async put(key, data) {
    const full = resolveSafe(key);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
    return key;
  },
  async get(ref) {
    return readFile(resolveSafe(ref));
  },
  async delete(ref) {
    await rm(resolveSafe(ref), { force: true });
  },
};

// ---------------------------------------------------------------------------------------
// ImageKit
// ---------------------------------------------------------------------------------------

const IK_PREFIX = 'ik:';

function looksLikeJpegOrPng(b: Buffer): boolean {
  const jpeg = b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  const png = b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
  return jpeg || png;
}

function createImageKitDriver(): StorageDriver {
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY ?? '';
  const urlEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT ?? '').replace(/\/+$/, '');
  if (!privateKey || !urlEndpoint) {
    throw new Error(
      'ImageKit is not configured: set IMAGEKIT_PRIVATE_KEY and IMAGEKIT_URL_ENDPOINT in api/.env',
    );
  }

  // All screenshots go below this folder in your ImageKit media library
  const folderRoot = ('/' + (process.env.IMAGEKIT_FOLDER ?? '/tracker-screenshots').replace(/^\/+|\/+$/g, '')).replace(/\/$/, '');
  // Overridable so the driver can be tested against a local fake server
  const uploadUrl = process.env.IMAGEKIT_UPLOAD_URL ?? 'https://upload.imagekit.io/api/v1/files/upload';
  const apiUrl = (process.env.IMAGEKIT_API_URL ?? 'https://api.imagekit.io').replace(/\/+$/, '');

  // Upload and delete use HTTP Basic auth: private key as the user name, empty password
  const authorization = `Basic ${Buffer.from(`${privateKey}:`).toString('base64')}`;

  function parse(ref: string) {
    const parts = ref.split(':');
    if (parts[0] !== 'ik' || parts.length < 3) throw new Error('Invalid ImageKit reference');
    return { fileId: parts[1], filePath: parts.slice(2).join(':') };
  }

  // Private files can only be read through a signed URL:
  //   signature = HMAC-SHA1(privateKey, <path after the endpoint> + <expiry seconds>), as hex
  // This URL is used only by this API, lives for 5 minutes, and is never sent to a browser.
  function signedUrl(filePath: string): string {
    const relative = filePath.replace(/^\/+/, '');
    const expiry = Math.floor(Date.now() / 1000) + 300;
    const signature = createHmac('sha1', privateKey).update(`${relative}${expiry}`).digest('hex');
    return `${urlEndpoint}/${relative}?ik-t=${expiry}&ik-s=${signature}`;
  }

  return {
    async put(key, data, mimeType) {
      const fileName = path.posix.basename(key);
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(data)], { type: mimeType }), fileName);
      form.append('fileName', fileName);
      form.append('folder', `${folderRoot}/${path.posix.dirname(key)}`);
      form.append('useUniqueFileName', 'false'); // keep our own random name
      form.append('isPrivateFile', 'true'); // never reachable by a plain link

      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: { Authorization: authorization },
        body: form,
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        throw new Error(`ImageKit upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
      }
      const body = (await res.json()) as { fileId?: string; filePath?: string };
      if (!body.fileId || !body.filePath) throw new Error('ImageKit upload returned no fileId');
      return `${IK_PREFIX}${body.fileId}:${body.filePath}`;
    },

    async get(ref) {
      const { filePath } = parse(ref);
      // Ask for JPEG/PNG so ImageKit does not convert the original to another format
      const res = await fetch(signedUrl(filePath), {
        headers: { Accept: 'image/jpeg,image/png' },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new Error(`ImageKit download failed (${res.status})`);
      const data = Buffer.from(await res.arrayBuffer());
      if (!looksLikeJpegOrPng(data)) {
        throw new Error(
          'ImageKit returned an unexpected image format. Check the automatic format conversion setting in your ImageKit dashboard.',
        );
      }
      return data;
    },

    async delete(ref) {
      const { fileId } = parse(ref);
      const res = await fetch(`${apiUrl}/v1/files/${encodeURIComponent(fileId)}`, {
        method: 'DELETE',
        headers: { Authorization: authorization },
        signal: AbortSignal.timeout(15_000),
      });
      if (res.status === 404) return; // already gone
      if (!res.ok) throw new Error(`ImageKit delete failed (${res.status})`);
    },
  };
}

// ---------------------------------------------------------------------------------------
// Choosing the driver
// ---------------------------------------------------------------------------------------

const driverName = (process.env.STORAGE_DRIVER ?? 'local').toLowerCase();
if (driverName !== 'local' && driverName !== 'imagekit') {
  console.error(`STORAGE_DRIVER must be "local" or "imagekit" (got "${driverName}")`);
  process.exit(1);
}

let imagekit: StorageDriver | null = null;
function getImageKit(): StorageDriver {
  imagekit ??= createImageKitDriver();
  return imagekit;
}

// Fail at startup, not on the first upload, when ImageKit is selected but not configured
if (driverName === 'imagekit') {
  try {
    getImageKit();
  } catch (err) {
    console.error((err as Error).message);
    process.exit(1);
  }
}

export const storage: StorageDriver = {
  async put(key, data, mimeType) {
    return (driverName === 'imagekit' ? getImageKit() : localDriver).put(key, data, mimeType);
  },
  async get(ref) {
    return (ref.startsWith(IK_PREFIX) ? getImageKit() : localDriver).get(ref);
  },
  async delete(ref) {
    return (ref.startsWith(IK_PREFIX) ? getImageKit() : localDriver).delete(ref);
  },
};
