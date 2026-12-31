export type Availability = 'available' | 'taken' | 'unknown';
export type CandidateSource = 'human' | 'chatbot' | 'mcp';
export type CandidateStatus =
  | 'active'
  | 'rejected'
  | 'recommended'
  | 'runner_up';
export type NamingGoal =
  | 'public_product'
  | 'company'
  | 'feature'
  | 'api'
  | 'internal_codename'
  | 'campaign';
export type BrandResult = 'clear' | 'collision' | 'unknown';
export type HistoryStatus = 'history_found' | 'no_history_found' | 'unknown';
export type IncumbencyGrade =
  | 'dormant'
  | 'lightly_active'
  | 'clearly_active'
  | 'unknown';
export type ParkingSignal = 'parked' | 'content' | 'unknown';

export interface ProductDescription {
  whatItIs?: string;
  problem?: string;
  audience?: string;
  platform?: string;
  benefits?: string;
  personality?: string;
  countries?: string;
  languages?: string;
  competitors?: string;
  includeWords?: string;
  excludeWords?: string;
  preferredLength?: string;
  oneLine?: string;
  short?: string;
  full?: string;
}

export interface NameLane {
  id: string;
  title: string;
  namingGoal: NamingGoal | null;
  familySelections?: string[];
  createdAt: string;
}

export interface DomainCheck {
  host: string;
  tld: string;
  dnsStatus: Availability;
  rdapStatus: Availability;
  availability: Availability;
  checkedAt: string;
}

export interface BrandCheck {
  source: string;
  result: BrandResult;
  note: string;
  queryUrl: string;
  checkedAt: string;
}

export interface DomainHistory {
  host: string;
  status: HistoryStatus;
  wayback: {
    status: HistoryStatus;
    firstCapture: string | null;
    lastCapture: string | null;
    captureCount: number | null;
  };
  ct: {
    status: HistoryStatus;
    latest: string | null;
    count: number | null;
  };
  googleSiteUrl: string;
  checkedAt: string;
}

export interface VisualConcerns {
  flags: string[];
  note: string;
}

export interface NameMessaging {
  categoryDescriptor?: string;
  positioning?: string;
  taglines?: string[];
  selectedTagline?: string;
  appStoreSubtitle?: string;
  searchTitle?: string;
  searchDescription?: string;
  whatIs?: string;
  sentences?: string[];
  marks?: Record<string, 'clear' | 'needs_work'>;
}

export interface LanguageManualCheck {
  language: string;
  result: 'clear' | 'concern' | 'unknown';
  note: string;
}

export interface LanguageChecks {
  aiAssisted?: { text: string; languages: string[]; checkedAt: string } | null;
  manual?: LanguageManualCheck[];
}

export interface Pronunciation {
  heardSpelling?: string;
  mismatch?: boolean;
  note?: string;
  speechUnsupported?: boolean;
}

export type CandidateReaction = 'passed' | 'liked' | 'loved';
export type NameDecisionPhase = 'ballot' | 'results' | 'faceoff';
export type ParticipationMode = 'solo' | 'team';

export interface ParticipationProgress {
  submittedCount: number;
  eligibleCount: number;
}

export type NameBatchStatus = 'open' | 'decided';

export interface CandidateRatings {
  brandFit?: number;
  easyToSay?: number;
  memorable?: number;
  /** Solo 1–10 overall on the shortlist (BR-NAME-25). */
  overall?: number;
}

export interface NameUserRating {
  overall?: number;
  notes?: string;
  reaction?: CandidateReaction;
  reactedAt?: string;
  favorited?: boolean;
  updatedAt?: string;
}

export interface MemberShortlistLiked {
  candidateId: string;
  name: string;
  reaction: Extract<CandidateReaction, 'liked' | 'loved'>;
}

export interface MemberShortlistRating {
  candidateId: string;
  name: string;
  overall: number;
  notes?: string;
}

/** Team GET only. Other members' Like/Love and 1–10, not ballots or userRatings maps. */
export interface MemberShortlist {
  userId: string;
  displayName: string;
  likedLoved: MemberShortlistLiked[];
  ratings: MemberShortlistRating[];
}

export interface NameBatch {
  number: number;
  candidateIds: string[];
  status: NameBatchStatus;
  winnerCandidateId: string | null;
  decisionNote: string | null;
  roundId: string | null;
  finalistCandidateIds: string[];
  createdAt: string;
  decidedAt: string | null;
}

export interface ComIncumbency {
  grade: IncumbencyGrade;
  parking: ParkingSignal;
  gradedAt: string;
}

export type AutocompleteStatus = 'established' | 'no_hit' | 'unknown';
export type OrganicStatus = 'crowded' | 'quiet' | 'unknown';
export type HandlePlatform =
  | 'instagram'
  | 'facebook'
  | 'tiktok'
  | 'youtube'
  | 'x';

export interface AutocompleteEvidence {
  status: AutocompleteStatus;
  suggestions: string[];
  checkedAt: string;
}

export interface OrganicCompetition {
  status: OrganicStatus;
  autocomplete: AutocompleteEvidence;
  checkedAt: string;
}

export interface HandleCheck {
  platform: HandlePlatform;
  handle: string;
  profileUrl: string;
  availability: Availability;
  checkedAt: string;
}

export interface NameCandidate {
  id: string;
  name: string;
  status: CandidateStatus;
  sources: CandidateSource[];
  family?: string | null;
  laneId?: string | null;
  namingGoal?: NamingGoal | string | null;
  derivedFromCandidateId?: string | null;
  rationale?: string;
  notes?: string;
  domainChecks: DomainCheck[];
  googleQueryUrl: string;
  brandChecks?: BrandCheck[];
  domainHistory?: DomainHistory[];
  takenEndingCount?: number;
  comIncumbency?: ComIncumbency | null;
  organicCompetition?: OrganicCompetition | null;
  handleChecks?: HandleCheck[];
  visualConcerns?: VisualConcerns;
  messaging?: NameMessaging;
  languageChecks?: LanguageChecks;
  pronunciation?: Pronunciation;
  ratings?: CandidateRatings;
  /**
   * Present only on writes. GET projects the caller's row onto `ratings.overall`,
   * `notes`, `reaction`, `reactedAt`, and `favorited`, and omits the map.
   */
  userRatings?: Record<string, NameUserRating>;
  /** GET projection of the caller's Pass / Like / Love. */
  reaction?: CandidateReaction;
  reactedAt?: string;
  /** GET projection of the caller's personal-favorite heart. */
  favorited?: boolean;
  /** Missing means the candidate belongs to batch 1. Do not default in the type. */
  batchNumber?: number;
}

export interface FeedbackMine {
  candidateId: string;
  reaction?: CandidateReaction | null;
  firstImpression: string;
  rememberedSpelling: string;
  perceivedPurpose: string;
  ratings: Record<string, number>;
  concern: string;
  updatedAt: string;
}

export interface FeedbackAggregate {
  participantCount: number;
  byCandidate: Record<
    string,
    {
      responses: number;
      easyToSay: number | null;
      memorable: number | null;
      fitsProduct: number | null;
      repeatedConcerns: string[];
      reactions?: { passed: number; liked: number; loved: number };
      points?: number;
    }
  >;
}

export interface FeedbackRoundView {
  id: string;
  candidateIds: string[];
  status: 'open' | 'closed';
  createdAt: string;
  closedAt: string | null;
  order: string[];
  mine: FeedbackMine[];
  aggregate: FeedbackAggregate | null;
}

export interface ProjectNameSessionSummary {
  id: string;
  title: string;
  namingGoal: NamingGoal | string | null;
  participationMode?: ParticipationMode;
  recommendedName: string | null;
  candidateCount: number;
  projectId?: string | null;
  /** The caller created it. */
  mine?: boolean;
  /** Names the caller hearted. */
  keptCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectNameSession {
  id: string;
  projectId: string | null;
  title: string;
  brief: string;
  namingGoal: NamingGoal | string | null;
  participationMode?: ParticipationMode;
  participationProgress?: ParticipationProgress | null;
  memberShortlists?: MemberShortlist[];
  productDescription: ProductDescription;
  lanes: NameLane[];
  candidates: NameCandidate[];
  shortlistIds: string[];
  recommendedCandidateId: string | null;
  runnerUpCandidateId: string | null;
  decisionNote: string | null;
  batches?: NameBatch[];
  decisionPhase?: NameDecisionPhase;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  canManageFeedback: boolean;
  feedback: FeedbackRoundView[];
}

export interface CreateNameSessionInput {
  title: string;
  brief?: string;
  namingGoal?: string;
  participationMode?: ParticipationMode;
  productDescription?: ProductDescription;
}

export interface UpdateNameSessionInput {
  title?: string;
  brief?: string;
  namingGoal?: string | null;
  participationMode?: ParticipationMode;
  productDescription?: ProductDescription;
  lanes?: NameLane[];
  candidates?: NameCandidate[];
  shortlistIds?: string[];
  runnerUpCandidateId?: string | null;
  decisionNote?: string | null;
}
