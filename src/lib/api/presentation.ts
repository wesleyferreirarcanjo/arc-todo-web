// Anonymous presentation API (/public/presentations/:token). Deliberately
// independent of ./client: that client attaches the member token and
// redirects to /login on 401, neither of which may happen for an outside
// viewer.

const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';

export class PresentationError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface PresentationSession {
  access: string;
  title: string;
  slide_count: number;
  allow_pdf: boolean;
  expires_at: string;
}

export interface PresentationSlide {
  n: number;
  w: number;
  h: number;
  caption: string | null;
}

function url(token: string, path: string): string {
  return `${API_BASE_URL}/public/presentations/${encodeURIComponent(token)}${path}`;
}

async function check(response: Response): Promise<Response> {
  if (response.ok) return response;
  let message = `Request failed (${response.status})`;
  try {
    const data = (await response.json()) as { message?: string };
    if (typeof data.message === 'string') message = data.message;
  } catch {
    // Body is not JSON; keep the status message.
  }
  throw new PresentationError(message, response.status);
}

function authed(access: string): RequestInit {
  return { headers: { Authorization: `Bearer ${access}` }, credentials: 'omit' };
}

export async function unlockPresentation(
  token: string,
  password: string,
): Promise<PresentationSession> {
  const response = await fetch(url(token, '/unlock'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    body: JSON.stringify({ password }),
  });
  return (await check(response)).json() as Promise<PresentationSession>;
}

export async function listPresentationSlides(
  token: string,
  access: string,
): Promise<PresentationSlide[]> {
  const response = await fetch(url(token, '/slides'), authed(access));
  return (await check(response)).json() as Promise<PresentationSlide[]>;
}

export async function fetchPresentationSlide(
  token: string,
  access: string,
  n: number,
): Promise<Blob> {
  const response = await fetch(url(token, `/slides/${n}`), authed(access));
  return (await check(response)).blob();
}

export async function fetchPresentationPdf(token: string, access: string): Promise<Blob> {
  const response = await fetch(url(token, '/pdf'), authed(access));
  return (await check(response)).blob();
}
