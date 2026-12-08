import type { ResolvedPrivacy } from './privacy';

export interface ScreenshotOptions {
  /** CSS selector of the element to capture. Default: the whole page. */
  selector?: string;
  /** Crop to this area, in CSS pixels, relative to the captured element (or page). */
  region?: { x: number; y: number; width: number; height: number };
  /** Optional name shown in the dashboard, e.g. "Checkout". */
  label?: string;
  /** Downscale wider images to this width. Default 1280. */
  maxWidth?: number;
  /** Cut off anything taller than this many CSS pixels. Default 4000. */
  maxHeight?: number;
  /** JPEG quality 0 to 1. Default 0.7. */
  quality?: number;
}

export interface ScreenshotContext {
  endpoint: string;
  projectKey: string;
  sessionId: string;
  privacy: ResolvedPrivacy;
  clean: (url: string) => string;
  debug: boolean;
}

function safeMatches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    return false;
  }
}

// html2canvas works on a COPY of the page. Privacy rules are applied to that copy,
// so the visitor's real page is never touched.
function applyPrivacyToClone(doc: Document, privacy: ResolvedPrivacy) {
  doc.querySelectorAll('input, textarea').forEach((el) => {
    const input = el as HTMLInputElement | HTMLTextAreaElement;
    const type = (input as HTMLInputElement).type?.toLowerCase() ?? 'textarea';
    const masked =
      privacy.maskAllInputs ||
      type === 'password' ||
      (privacy.maskInputOptions as Record<string, boolean | undefined>)[type] === true;
    if (masked && input.value) {
      const stars = '*'.repeat(Math.min(input.value.length, 12));
      input.value = stars;
      input.setAttribute('value', stars);
    }
  });

  if (privacy.maskTextSelector) {
    doc.querySelectorAll(privacy.maskTextSelector).forEach((el) => {
      const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        node.nodeValue = (node.nodeValue ?? '').replace(/\S/g, '*');
      }
    });
  }
}

function cropAndScale(source: HTMLCanvasElement, opts: ScreenshotOptions): HTMLCanvasElement {
  const maxWidth = opts.maxWidth ?? 1280;
  const maxHeight = opts.maxHeight ?? 4000;
  const r = opts.region;

  const sx = Math.max(0, Math.min(r?.x ?? 0, source.width - 1));
  const sy = Math.max(0, Math.min(r?.y ?? 0, source.height - 1));
  const sw = Math.max(1, Math.min(r?.width ?? source.width, source.width - sx));
  const sh = Math.max(1, Math.min(r?.height ?? source.height, source.height - sy, maxHeight));

  const scale = Math.min(1, maxWidth / sw);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(sw * scale));
  out.height = Math.max(1, Math.round(sh * scale));
  out.getContext('2d')?.drawImage(source, sx, sy, sw, sh, 0, 0, out.width, out.height);
  return out;
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// Takes the screenshot and uploads it. Returns true when the server accepted it.
export async function captureAndUpload(
  ctx: ScreenshotContext,
  opts: ScreenshotOptions = {},
): Promise<boolean> {
  try {
    // Loaded only when a screenshot is requested, so pages that never use it don't download it
    const { default: html2canvas } = await import('html2canvas');

    const target = opts.selector
      ? document.querySelector<HTMLElement>(opts.selector)
      : document.documentElement;
    if (!target) {
      if (ctx.debug) console.warn('[tracker] screenshot: element not found', opts.selector);
      return false;
    }

    const full = await html2canvas(target, {
      scale: 1, // 1 canvas pixel = 1 CSS pixel, which keeps region coordinates simple
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff',
      ignoreElements: (el) => !!ctx.privacy.blockSelector && safeMatches(el, ctx.privacy.blockSelector),
      onclone: (doc) => applyPrivacyToClone(doc, ctx.privacy),
    });

    const canvas = cropAndScale(full, opts);
    const blob = await toBlob(canvas, opts.quality ?? 0.7);
    if (!blob) return false;

    const res = await fetch(`${ctx.endpoint}/screenshots`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectKey: ctx.projectKey,
        sessionId: ctx.sessionId,
        url: ctx.clean(location.href),
        label: opts.label,
        capturedAt: Date.now(),
        width: canvas.width,
        height: canvas.height,
        mimeType: 'image/jpeg',
        data: await blobToBase64(blob),
      }),
    });
    if (!res.ok && ctx.debug) console.warn('[tracker] screenshot rejected, status', res.status);
    return res.ok;
  } catch (err) {
    if (ctx.debug) console.warn('[tracker] screenshot failed', err);
    return false;
  }
}
