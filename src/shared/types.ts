export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'MEMBER' | 'VIEWER';

export type IssueStatus = 'NEW' | 'UNRESOLVED' | 'RESOLVED' | 'IGNORED';

export type InvestigationStatus = 'OPEN' | 'IN_PROGRESS' | 'MITIGATED' | 'CLOSED';

export type EventSeverity = 'fatal' | 'error' | 'warning' | 'info';

export type ProjectEnvironment = 'production' | 'staging' | 'development';

export type TimeRange = '1h' | '24h' | '7d' | '30d' | 'all';

export interface StackFrame {
  filename: string;
  functionName: string;
  line: number | null;
  column: number | null;
  inApp: boolean;
  raw?: string;
}

export interface UserDto {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface WorkspaceDto {
  id: string;
  name: string;
  slug: string;
  role: WorkspaceRole;
  projectCount: number;
  memberCount: number;
  createdAt: string;
}

export interface MembershipDto {
  id: string;
  userId: string;
  email: string;
  name: string;
  role: WorkspaceRole;
  createdAt: string;
}

export interface ProjectDto {
  id: string;
  workspaceId: string;
  name: string;
  slug: string;
  environment: ProjectEnvironment;
  platform: string;
  openIssueCount: number;
  totalEventCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ApiKeyDto {
  id: string;
  projectId: string;
  workspaceId: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface ApiKeyCreatedDto {
  apiKey: ApiKeyDto;
  plaintextKey: string;
}

export interface ErrorGroupDto {
  id: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  projectEnvironment: ProjectEnvironment;
  fingerprint: string;
  title: string;
  exceptionType: string | null;
  severity: EventSeverity;
  status: IssueStatus;
  occurrenceCount: number;
  firstSeenAt: string;
  lastSeenAt: string;
  representativeEventId: string | null;
}

export interface LogEventDto {
  id: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  projectEnvironment: ProjectEnvironment;
  errorGroupId: string;
  issueTitle: string;
  eventType: string;
  severity: EventSeverity;
  message: string;
  exceptionType: string | null;
  stackTraceRaw: string | null;
  stackFrames: StackFrame[];
  metadata: Record<string, unknown>;
  context: Record<string, unknown>;
  tags: Record<string, string>;
  environment: string;
  fingerprint: string;
  timestamp: string;
  receivedAt: string;
}

export interface InvestigationDto {
  id: string;
  errorGroupId: string;
  workspaceId: string;
  status: InvestigationStatus;
  summary: string;
  rootCause: string;
  resolutionNotes: string;
  updatedByName: string | null;
  updatedAt: string;
}

export interface ActivityRecordDto {
  id: string;
  workspaceId: string;
  resourceType: 'ISSUE' | 'INVESTIGATION' | 'PROJECT' | 'API_KEY' | 'WORKSPACE' | 'MEMBER';
  resourceId: string;
  actorName: string;
  action: string;
  detail: string;
  createdAt: string;
}

export interface OccurrenceBucket {
  bucketStart: string;
  label: string;
  total: number;
  errors: number;
}

export interface IssueDetailDto {
  issue: ErrorGroupDto;
  representativeEvent: LogEventDto | null;
  recentEvents: LogEventDto[];
  timeline: OccurrenceBucket[];
  investigation: InvestigationDto | null;
  activities: ActivityRecordDto[];
}

export interface SeverityBreakdown {
  severity: EventSeverity;
  count: number;
}

export interface ProjectSummaryDto {
  projectId: string;
  name: string;
  environment: ProjectEnvironment;
  platform: string;
  eventCount: number;
  unresolvedIssues: number;
}

export interface DashboardSummaryDto {
  timeRange: TimeRange;
  metrics: {
    totalEvents: number;
    errorOccurrences: number;
    unresolvedIssues: number;
    newlyCreatedIssues: number;
  };
  eventVolume: OccurrenceBucket[];
  severityDistribution: SeverityBreakdown[];
  recentIssues: ErrorGroupDto[];
  recentEvents: LogEventDto[];
  projectSummaries: ProjectSummaryDto[];
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: Record<string, string[]>;
    requestId: string;
  };
}

export interface AuthSessionResponse {
  token: string;
  user: UserDto;
  workspaces: WorkspaceDto[];
}

export interface IngestionResponse {
  accepted: boolean;
  ingestedCount: number;
  issueIds: string[];
  eventIds: string[];
  requestId: string;
}
