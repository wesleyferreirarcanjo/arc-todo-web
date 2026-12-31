import type { ProjectQaInfo, QaLogin } from '../../types/qaInfo';
import {
  emptyUserDraft,
  type QaEnvironmentDraft,
  type QaFakeDraft,
  type QaUserDraft,
} from './validate';

const loginKey = (environment: string, label: string) =>
  JSON.stringify([environment, label]);

export function profileToDrafts(
  profile: ProjectQaInfo,
  nextKey: () => string,
): {
  environments: QaEnvironmentDraft[];
  users: QaUserDraft[];
  fakes: QaFakeDraft[];
  notes: string;
} {
  const environments: QaEnvironmentDraft[] = profile.environments.map((item) => ({
    key: nextKey(),
    name: item.name,
    url: item.url,
    notes: item.notes ?? '',
    kind: item.kind === 'test' ? 'test' : 'live',
    observerApp: item.observerApp ?? '',
  }));
  const unclaimed = [...(profile.logins ?? [])];
  const withLogin = (row: QaUserDraft, login: QaLogin): QaUserDraft => ({
    ...row,
    login,
    email: login.username,
    envKey: environments.find((item) => item.name === login.environment)?.key ?? '',
  });
  const users = profile.users.map((item) => {
    const row: QaUserDraft = {
      ...emptyUserDraft(nextKey()),
      label: item.label,
      email: item.email ?? '',
      howToSignIn: item.howToSignIn ?? '',
      notes: item.notes ?? '',
    };
    const at = unclaimed.findIndex((login) => login.label === item.label);
    return at < 0 ? row : withLogin(row, unclaimed.splice(at, 1)[0]);
  });
  // A login without a user row still gets one, so it can be seen and removed.
  for (const login of unclaimed) {
    users.push(withLogin({ ...emptyUserDraft(nextKey()), label: login.label }, login));
  }
  return {
    environments,
    users,
    fakes: (profile.fakes ?? []).map((item) => ({
      key: nextKey(),
      service: item.service,
      url: item.url,
      covers: item.covers ?? '',
      resetUrl: item.resetUrl ?? '',
    })),
    notes: profile.notes ?? '',
  };
}

/** Undefined for a saved login whose address no longer exists. */
export function rowEnvironment(
  row: QaUserDraft,
  environments: QaEnvironmentDraft[],
): QaEnvironmentDraft | undefined {
  const chosen = environments.find((item) => item.key === row.envKey);
  if (chosen) return chosen;
  const { login } = row;
  if (login) return environments.find((item) => item.name.trim() === login.environment);
  return environments.find((item) => item.kind === 'test') ?? environments[0];
}

/** True when the saved password still belongs to this label and address. */
export function loginMatches(
  row: QaUserDraft,
  environment: QaEnvironmentDraft | undefined,
): boolean {
  return (
    !!row.login &&
    !!environment &&
    loginKey(row.login.environment, row.login.label) ===
      loginKey(environment.name.trim(), row.label.trim())
  );
}

export type LoginPlan = {
  saves: { environment: string; label: string; username: string; password: string }[];
  deletes: string[];
};

/**
 * What to send after the profile. A login lives under (address name, label), so
 * one that no row keeps is deleted. A row whose address is gone keeps its login:
 * the API does too, until the person removes the row. Returns an error message
 * when saving would lose a password.
 */
export function planLogins(
  users: QaUserDraft[],
  environments: QaEnvironmentDraft[],
  logins: QaLogin[],
): LoginPlan | string {
  const saves: LoginPlan['saves'] = [];
  const kept = new Set<string>();
  for (const row of users) {
    const environment = rowEnvironment(row, environments);
    const label = row.label.trim();
    if (row.login && !environment) {
      kept.add(loginKey(row.login.environment, row.login.label));
      continue;
    }
    if (environment?.kind !== 'test' || !label || (!row.login && !row.password)) {
      continue;
    }
    const name = environment.name.trim();
    const username = row.email.trim();
    const matches = loginMatches(row, environment);
    if (!matches && !row.password) {
      return `Type the password again for ${label}. The saved one belongs to the old label or address.`;
    }
    const key = loginKey(name, label);
    if (kept.has(key)) {
      return `Two test users on ${name} are labelled ${label}. Change one label.`;
    }
    kept.add(key);
    if (!username) {
      return `Give ${label} a user to keep the password.`;
    }
    if (row.password || username !== row.login?.username) {
      // An empty password keeps the saved one.
      saves.push({ environment: name, label, username, password: row.password });
    }
  }
  return {
    saves,
    deletes: logins
      .filter((login) => !kept.has(loginKey(login.environment, login.label)))
      .map((login) => login.id),
  };
}
