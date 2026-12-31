export type QaEnvironment = {
  name: string;
  url: string;
  notes?: string;
  /** Missing reads as `live`: only test addresses keep a password. */
  kind?: 'test' | 'live';
  /** The app's name in the Observer, for reading its errors. */
  observerApp?: string;
};

export type QaFake = {
  service: string;
  url: string;
  covers: string;
  resetUrl?: string;
};

/** A saved test login. The password is never part of the profile. */
export type QaLogin = {
  id: string;
  environment: string;
  label: string;
  username: string;
  hasPassword?: boolean;
};

export type QaUser = {
  label: string;
  email?: string;
  howToSignIn?: string;
  notes?: string;
};

export type ProjectQaInfo = {
  id: string | null;
  projectId: string;
  environments: QaEnvironment[];
  users: QaUser[];
  fakes?: QaFake[];
  logins?: QaLogin[];
  notes: string | null;
  liveErrors?: boolean;
  updatedById: string | null;
  createdAt: string | null;
  updatedAt: string | null;
};

export type UpdateProjectQaInfoInput = {
  environments?: QaEnvironment[];
  users?: QaUser[];
  fakes?: QaFake[];
  notes?: string | null;
  liveErrors?: boolean;
};
