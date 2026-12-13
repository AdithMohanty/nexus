// Shared domain types for the verification engine. See docs/SPEC.md §7.

export type FieldKind = "alnum" | "numeric" | "edited";

export type Field = {
  name: string;
  /** 1-based start column within the record */
  start: number;
  length: number;
  pic: string;
  kind: FieldKind;
  /** digits after the implied (V) or actual (.) decimal point */
  scale: number;
  signed: boolean;
};

export type Layout = {
  recordName: string;
  recordLength: number;
  fields: Field[];
  inferredBy: "parser" | "ai";
};

export type CaseSource = "boundary" | "adversarial" | "sample";

export type Case = {
  id: number;
  record: string;
  source: CaseSource;
  reason: string;
};

export type DroppedCase = { record: string; source: CaseSource; why: string };

export type VersionResult = {
  compiled: boolean;
  compileLog: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  output: string[];
  ms: number;
  sha256: string;
};

export type Outcome =
  | "match"
  | "value_diff"
  | "missing_line"
  | "extra_line"
  | "crash"
  | "compile_error";

export type DiffClass =
  | "rounding"
  | "truncation"
  | "sign_lost"
  | "overflow"
  | "scale_shift"
  | "format_only"
  | "other";

export type FieldDiff = {
  field: string;
  expected: string;
  actual: string;
  diffClass: DiffClass;
  /** actual - expected, for numeric fields */
  delta?: number;
  detail?: string;
};

export type CaseResult = {
  caseId: number;
  input: string;
  expected: string;
  actual: string;
  outcome: Outcome;
  diffs: FieldDiff[];
};

export type ImpactAssumptions = {
  /** minutes for each manual step; defaults in impact.ts */
  manualSteps: Record<string, number>;
  engineerRatePerHour: number;
  changesPerMonth: number;
  accounts: number;
  runsPerYear: number;
};

export type Impact = {
  manualMinutes: number;
  runMs: number;
  timeSavedMinutes: number;
  percentFaster: number;
  manualCostUsd: number;
  runCostUsd: number;
  moneySavedUsd: number;
  annualSavedUsd: number;
  /**
   * Only on FAIL with a numeric money difference. "systematic" (rounding/truncation)
   * is annualized; "corruption" (overflow, sign, scale) reports the worst per-record error.
   */
  atRisk?: { kind: "systematic" | "corruption"; perRecordUsd: number; perYearUsd?: number; formula?: string };
  assumptions: ImpactAssumptions;
};

export type Verdict = "PASS" | "FAIL";

export type Run = {
  id: string;
  program: string;
  createdAt: string;
  parentRunId?: string;
  inputLayout: Layout;
  outputLayout: Layout;
  cases: Case[];
  dropped: DroppedCase[];
  original: VersionResult;
  modified: VersionResult;
  results: CaseResult[];
  verdict: Verdict;
  summary: { total: number; failed: number; byClass: Partial<Record<DiffClass | Outcome, number>> };
  explanation?: string;
  impact: Impact;
  env: { compiler: string; flags: string[]; inputSha256: string; executor: string };
  /** program sources as verified (for the report's code diff) */
  sources: { original: string; modified: string };
  warnings: string[];
  signoff?: {
    status: "approved" | "rejected" | "changes_requested";
    by: string;
    at: string;
    comment?: string;
    /** SHA-256 of the run JSON (without signoff) at the moment of sign-off */
    reportSha256: string;
  };
};
