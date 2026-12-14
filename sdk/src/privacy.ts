// Privacy rules are applied in the visitor's browser, BEFORE anything is sent.
// Masked or blocked content never reaches the API or the database.

export type InputKind =
  | 'color'
  | 'date'
  | 'datetime-local'
  | 'email'
  | 'month'
  | 'number'
  | 'range'
  | 'search'
  | 'tel'
  | 'text'
  | 'time'
  | 'url'
  | 'week'
  | 'textarea'
  | 'select'
  | 'password';
export type MaskInputOptions = Partial<Record<InputKind, boolean>>;

export interface PrivacyOptions {
  /** Replace what is typed into ALL inputs, textareas and selects with ***. Default: true */
  maskAllInputs?: boolean;
  /** Fine control when maskAllInputs is false, e.g. { email: true, tel: true }. Passwords are ALWAYS masked. */
  maskInputOptions?: MaskInputOptions;
  /** Replace ALL text on the page with ***. Default: false */
  maskAllText?: boolean;
  /** CSS selector of extra elements to hide completely (shown as an empty grey box in the replay) */
  blockSelector?: string;
  /** CSS selector of extra elements whose text is replaced with *** */
  maskTextSelector?: string;
  /** Remove ?query=strings from recorded URLs (they often carry tokens and IDs). Default: true */
  stripUrlQuery?: boolean;
}

// Built-in rules that need no configuration:
//   <div data-tracker-block>   hidden completely
//   <p data-tracker-mask>      text replaced with ***
// Card numbers, one-time codes and new/current passwords are blocked by their autocomplete attribute.
const DEFAULT_BLOCK = [
  '[data-tracker-block]',
  'input[autocomplete^="cc-"]',
  'input[autocomplete="one-time-code"]',
  'input[autocomplete$="-password"]',
];
const DEFAULT_MASK = '[data-tracker-mask]';

function join(...parts: Array<string | false | undefined>): string {
  return parts.filter(Boolean).join(',');
}

export function resolvePrivacy(p: PrivacyOptions = {}) {
  return {
    maskAllInputs: p.maskAllInputs ?? true,
    // rrweb ignores its own default (password: true) as soon as you pass options,
    // so password is forced on here: it can never be switched off by mistake.
    maskInputOptions: { ...p.maskInputOptions, password: true } as MaskInputOptions,
    blockSelector: join(...DEFAULT_BLOCK, p.blockSelector),
    maskTextSelector: join(DEFAULT_MASK, p.maskAllText && '*', p.maskTextSelector),
    stripUrlQuery: p.stripUrlQuery ?? true,
  };
}

export type ResolvedPrivacy = ReturnType<typeof resolvePrivacy>;

// http://site.com/pay?token=abc#/step2  ->  http://site.com/pay#/step2
// The #hash is kept because many apps use it for routing (#/pricing).
export function cleanUrl(url: string, stripQuery: boolean): string {
  if (!stripQuery) return url;
  try {
    const u = new URL(url);
    return u.origin + u.pathname + u.hash;
  } catch {
    return url;
  }
}

