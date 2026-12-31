import type { QaLogin } from '../../types/qaInfo';

export const QA_INVALID_URL_MESSAGE =
  'That address is not valid. Use an http or https address.';

export const QA_INVALID_PROFILE_MESSAGE =
  'QA info could not be saved. Give each address a name, each test user a label and each fake service a name.';

export type QaEnvironmentDraft = {
  key: string;
  name: string;
  url: string;
  notes: string;
  kind: 'test' | 'live';
  observerApp: string;
};

export type QaUserDraft = {
  key: string;
  label: string;
  email: string;
  howToSignIn: string;
  notes: string;
  /** Key of the address the login belongs to. Empty picks the first test address. */
  envKey: string;
  /** Typed password. Component state only. */
  password: string;
  /** Saved password, once "Show" has read it. */
  shown: string | null;
  login: QaLogin | null;
};

export type QaFakeDraft = {
  key: string;
  service: string;
  url: string;
  covers: string;
  resetUrl: string;
};

export function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function emptyEnvironmentDraft(key: string): QaEnvironmentDraft {
  return { key, name: '', url: '', notes: '', kind: 'live', observerApp: '' };
}

export function emptyUserDraft(key: string): QaUserDraft {
  return {
    key,
    label: '',
    email: '',
    howToSignIn: '',
    notes: '',
    envKey: '',
    password: '',
    shown: null,
    login: null,
  };
}

export function emptyFakeDraft(key: string): QaFakeDraft {
  return { key, service: '', url: '', covers: '', resetUrl: '' };
}

export function validateQaDraft(input: {
  environments: QaEnvironmentDraft[];
  users: QaUserDraft[];
  fakes?: QaFakeDraft[];
}): string | null {
  for (const item of input.environments) {
    const name = item.name.trim();
    const url = item.url.trim();
    const notes = item.notes.trim();
    if (!name && !url && !notes && !item.observerApp.trim()) {
      continue;
    }
    if (!name) {
      return QA_INVALID_PROFILE_MESSAGE;
    }
    if (!isHttpUrl(url)) {
      return QA_INVALID_URL_MESSAGE;
    }
  }
  for (const item of input.users) {
    const label = item.label.trim();
    const email = item.email.trim();
    const howToSignIn = item.howToSignIn.trim();
    const notes = item.notes.trim();
    if (!label && !email && !howToSignIn && !notes) {
      continue;
    }
    if (!label) {
      return QA_INVALID_PROFILE_MESSAGE;
    }
  }
  for (const item of input.fakes ?? []) {
    const service = item.service.trim();
    const url = item.url.trim();
    const resetUrl = item.resetUrl.trim();
    if (!service && !url && !resetUrl && !item.covers.trim()) {
      continue;
    }
    if (!service) {
      return QA_INVALID_PROFILE_MESSAGE;
    }
    if (!isHttpUrl(url) || (resetUrl && !isHttpUrl(resetUrl))) {
      return QA_INVALID_URL_MESSAGE;
    }
  }
  return null;
}
