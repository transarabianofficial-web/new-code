import type { BrowserChallenge, DetectedBrowserChallenge } from "@opencrew/contracts";

export const CHALLENGE_WAIT_MS = 15_000;
export const CHALLENGE_POLL_MS = 1_000;
export const CHALLENGE_CLICK_WAIT_MS = 6_000;
export const TURNSTILE_SELF_PASS_MS = 3_000;

/** Local, best-effort page signals; detection is not proof of server-side verification. */
export const CHALLENGE_EVAL_SCRIPT = `(() => {
  const title = String(document.title || '').toLowerCase();
  const text = String(document.body?.innerText || '').toLowerCase();
  const small = text.length < 1500;
  const hasText = (part) => text.includes(part) || title.includes(part);
  const viewport = {width: innerWidth, height: innerHeight};
  const output = (vendor, kind, signal, extra = {}) => ({ vendor, kind, signal, checkbox: null, puzzle: false, turnstileField: false, viewport, ...extra });
  const visible = (node) => {
    const rect = node.getBoundingClientRect();
    const style = getComputedStyle(node);
    return rect.width >= 20 && rect.height >= 20 && style.display !== 'none' && style.visibility !== 'hidden';
  };
  const frames = Array.from(document.querySelectorAll('iframe')).filter(visible);
  const findFrame = (markers) => frames.find(node => {
    const src = String(node.getAttribute('src') || '').toLowerCase();
    return markers.some(marker => src.includes(marker));
  });
  const responsePresent = (selector) => {
    const node = document.querySelector(selector);
    return Boolean(node && typeof node.value === 'string' && node.value.length);
  };
  if (small && (hasText('access denied') || hasText('request blocked'))) return output('generic', 'block', 'access-denied');
  if ((small && (hasText('checking your browser') || hasText('checking if the site connection is secure'))) || title === 'just a moment...') return output('generic', 'non-interactive', 'checking');
  const puzzle = frames.some(node => /recaptcha challenge/i.test(node.title || ''));
  const turnstile = document.querySelector("input[name='cf-turnstile-response']");
  const turnstileFrame = findFrame(['challenges.cloudflare.com']);
  if (turnstileFrame || (turnstile && small)) {
    if (!turnstile?.value || puzzle) {
      const rect = turnstileFrame && !puzzle ? turnstileFrame.getBoundingClientRect() : null;
      const inView = rect && rect.width >= 200 && rect.height >= 50 && rect.left >= 0 && rect.top >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight;
      const checkbox = inView ? {x: Math.round(rect.left + 28), y: Math.round(rect.top + rect.height / 2)} : null;
      return output('turnstile', 'interactive', 'turnstile-visible', {checkbox, puzzle, turnstileField: !!turnstile && !checkbox && !puzzle});
    }
  }
  if (findFrame(['google.com/recaptcha/', 'recaptcha.net/recaptcha/']) && !responsePresent("textarea[name='g-recaptcha-response']")) return output('recaptcha', 'interactive', 'recaptcha-visible', {puzzle});
  if (findFrame(['hcaptcha.com']) && !responsePresent("textarea[name='h-captcha-response']")) return output('hcaptcha', 'interactive', 'hcaptcha-visible');
  if (findFrame(['captcha-delivery.com'])) return output('datadome', 'interactive', 'datadome-visible');
  const px = document.querySelector('#px-captcha');
  if (px && visible(px)) return output('perimeterx', 'interactive', 'perimeterx-visible');
  if (findFrame(['geetest.com', 'geetest.net'])) return output('geetest', 'interactive', 'geetest-visible');
  if (small && document.querySelector("script[src*='awswaf.com']") && document.querySelector('#captcha-container')) return output('aws-waf', 'interactive', 'aws-waf-visible');
  const verify = small && (hasText('verify you are human') || hasText('verify that you are human') || hasText('are you a robot') || hasText('complete the security check'));
  if (verify && !turnstile?.value) return output('generic', 'interactive', 'verification');
  return null;
})()`;

export interface RawChallengeEvaluation {
  detected: DetectedBrowserChallenge | null;
  turnstileField: boolean;
  viewport: { width: number; height: number } | null;
}

export function parseChallengeEvaluation(raw: unknown): RawChallengeEvaluation {
  const empty: RawChallengeEvaluation = { detected: null, turnstileField: false, viewport: null };
  if (!raw || typeof raw !== "object") return empty;
  const value = raw as Record<string, unknown>;
  if (typeof value.vendor !== "string" || typeof value.signal !== "string" || !["block", "interactive", "non-interactive"].includes(String(value.kind))) return empty;
  const point = value.checkbox && typeof value.checkbox === "object" ? value.checkbox as Record<string, unknown> : {};
  const box = value.viewport && typeof value.viewport === "object" ? value.viewport as Record<string, unknown> : {};
  const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  const checkbox = finite(point.x) && finite(point.y) && point.x >= 0 && point.y >= 0 ? { x: Math.round(point.x), y: Math.round(point.y) } : null;
  const viewport = finite(box.width) && finite(box.height) && box.width > 0 && box.height > 0 ? { width: box.width, height: box.height } : null;
  return { detected: { vendor: value.vendor, kind: value.kind as DetectedBrowserChallenge["kind"], signal: value.signal, checkbox, puzzle: value.puzzle === true }, turnstileField: value.turnstileField === true, viewport };
}

export function computeWidgetCheckbox(box: { left: number; top: number; width: number; height: number }, viewport: { width: number; height: number } | null): { x: number; y: number } | null {
  if (!viewport || Object.values(box).some(v => !Number.isFinite(v)) || box.width < 200 || box.width > 420 || box.height < 50 || box.height > 100 || box.left < 0 || box.top < 0 || box.left + box.width > viewport.width || box.top + box.height > viewport.height) return null;
  const centerY = box.top + 0.5 * box.height;
  return { x: Math.round(28 + box.left), y: Math.round(centerY) };
}

export function describeChallenge(detected: DetectedBrowserChallenge | null, clearedVendor: string | null, waitedMs: number, checking = false, clickOnce: { x: number; y: number } | null = null, afterTakeover = false): BrowserChallenge | undefined {
  if (!detected) return clearedVendor ? { vendor: clearedVendor, status: "cleared", waitedMs, next: "The check is no longer visible; inspect the page before proceeding." } : undefined;
  const common = { vendor: detected.vendor, signal: detected.signal, waitedMs };
  if (detected.kind === "block" || afterTakeover) return { ...common, status: "blocked", next: "The site is blocking access. Stop and explain the situation to the user." };
  if (detected.kind === "non-interactive" && checking) return { ...common, status: "checking", next: "The page is checking access. Wait and read the page again without reloading." };
  if (clickOnce) return { ...common, status: "click-once", target: { kind: "point", ...clickOnce }, next: "A check may require interaction. Inspect it and read the page again after one click." };
  return { ...common, status: "needs-user", next: "Inspect using browser_screenshot. If the check remains after 3 tries or cannot be viewed, use browser_request_takeover. Never enter credentials or send page contents to a third-party solver." };
}
