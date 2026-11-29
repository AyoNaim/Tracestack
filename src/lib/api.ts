import type {
  ActivityRecordDto,
  ApiErrorResponse,
  ApiKeyCreatedDto,
  ApiKeyDto,
  AuthSessionResponse,
  DashboardSummaryDto,
  ErrorGroupDto,
  EventSeverity,
  IngestionResponse,
  InvestigationDto,
  InvestigationStatus,
  IssueDetailDto,
  IssueStatus,
  LogEventDto,
  MembershipDto,
  PaginatedResult,
  ProjectDto,
  ProjectEnvironment,
  TimeRange,
  UserDto,
  WorkspaceDto,
  WorkspaceRole,
} from '../shared/types';

export class ApiClientError extends Error {
  public readonly code: string;
  public readonly status: number;
  public readonly details?: Record<string, string[]>;
  public readonly requestId?: string;

  constructor(
    code: string,
    message: string,
    status: number,
    details?: Record<string, string[]>,
    requestId?: string
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.requestId = requestId;
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {}
): Promise<T> {
  const { token, headers, ...rest } = options;
  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && rest.body !== undefined) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  if (token) {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`/api/v1${path}`, {
    ...rest,
    headers: mergedHeaders,
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const errPayload = parsed as ApiErrorResponse | null;
    if (errPayload && errPayload.error) {
      throw new ApiClientError(
        errPayload.error.code,
        errPayload.error.message,
        response.status,
        errPayload.error.details,
        errPayload.error.requestId
      );
    }
    throw new ApiClientError(
      'HTTP_ERROR',
      `Request failed with status ${response.status}.`,
      response.status
    );
  }

  return parsed as T;
}

export const api = {
  // Auth
  signUp(input: { name: string; email: string; password: string; workspaceName?: string }) {
    return request<AuthSessionResponse>('/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  signIn(input: { email: string; password: string }) {
    return request<AuthSessionResponse>('/auth/signin', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  signInDemo() {
    return request<AuthSessionResponse>('/auth/demo', { method: 'POST' });
  },
  getMe(token: string) {
    return request<{ user: UserDto; workspaces: WorkspaceDto[] }>('/auth/me', { token });
  },

  // Workspaces & Members
  listWorkspaces(token: string) {
    return request<{ workspaces: WorkspaceDto[] }>('/workspaces', { token });
  },
  createWorkspace(token: string, name: string) {
    return request<{ workspace: WorkspaceDto }>('/workspaces', {
      method: 'POST',
      token,
      body: JSON.stringify({ name }),
    });
  },
  updateWorkspace(token: string, workspaceId: string, name: string) {
    return request<{ workspace: WorkspaceDto }>(`/workspaces/${workspaceId}`, {
      method: 'PATCH',
      token,
      body: JSON.stringify({ name }),
    });
  },
  listMembers(token: string, workspaceId: string) {
    return request<{ members: MembershipDto[] }>(`/workspaces/${workspaceId}/members`, {
      token,
    });
  },
  addMember(
    token: string,
    workspaceId: string,
    input: { email: string; role: 'ADMIN' | 'MEMBER' | 'VIEWER' }
  ) {
    return request<{ member: MembershipDto }>(`/workspaces/${workspaceId}/members`, {
      method: 'POST',
      token,
      body: JSON.stringify(input),
    });
  },
  updateMemberRole(
    token: string,
    workspaceId: string,
    membershipId: string,
    role: WorkspaceRole
  ) {
    return request<{ member: MembershipDto }>(
      `/workspaces/${workspaceId}/members/${membershipId}`,
      {
        method: 'PATCH',
        token,
        body: JSON.stringify({ role }),
      }
    );
  },
  removeMember(token: string, workspaceId: string, membershipId: string) {
    return request<{ removed: boolean }>(
      `/workspaces/${workspaceId}/members/${membershipId}`,
      {
        method: 'DELETE',
        token,
      }
    );
  },
  listActivity(token: string, workspaceId: string) {
    return request<{ activities: ActivityRecordDto[] }>(
      `/workspaces/${workspaceId}/activity`,
      { token }
    );
  },

  // Dashboard
  getDashboard(
    token: string,
    workspaceId: string,
    timeRange: TimeRange,
    projectId?: string
  ) {
    const qs = new URLSearchParams({ timeRange });
    if (projectId) qs.set('projectId', projectId);
    return request<DashboardSummaryDto>(
      `/workspaces/${workspaceId}/dashboard?${qs.toString()}`,
      { token }
    );
  },

  // Projects & Keys
  listProjects(token: string, workspaceId: string) {
    return request<{ projects: ProjectDto[] }>(`/workspaces/${workspaceId}/projects`, {
      token,
    });
  },
  createProject(
    token: string,
    workspaceId: string,
    input: { name: string; environment: ProjectEnvironment; platform: string }
  ) {
    return request<{ project: ProjectDto }>(`/workspaces/${workspaceId}/projects`, {
      method: 'POST',
      token,
      body: JSON.stringify(input),
    });
  },
  updateProject(
    token: string,
    workspaceId: string,
    projectId: string,
    input: { name?: string; environment?: ProjectEnvironment; platform?: string }
  ) {
    return request<{ project: ProjectDto }>(
      `/workspaces/${workspaceId}/projects/${projectId}`,
      {
        method: 'PATCH',
        token,
        body: JSON.stringify(input),
      }
    );
  },
  deleteProject(token: string, workspaceId: string, projectId: string) {
    return request<{ deleted: boolean }>(
      `/workspaces/${workspaceId}/projects/${projectId}`,
      {
        method: 'DELETE',
        token,
      }
    );
  },
  listProjectKeys(token: string, workspaceId: string, projectId: string) {
    return request<{ keys: ApiKeyDto[] }>(
      `/workspaces/${workspaceId}/projects/${projectId}/keys`,
      { token }
    );
  },
  createProjectKey(
    token: string,
    workspaceId: string,
    projectId: string,
    name: string
  ) {
    return request<ApiKeyCreatedDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/keys`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ name }),
      }
    );
  },
  rotateProjectKey(
    token: string,
    workspaceId: string,
    projectId: string,
    keyId: string
  ) {
    return request<ApiKeyCreatedDto>(
      `/workspaces/${workspaceId}/projects/${projectId}/keys/${keyId}/rotate`,
      {
        method: 'POST',
        token,
      }
    );
  },
  revokeProjectKey(
    token: string,
    workspaceId: string,
    projectId: string,
    keyId: string
  ) {
    return request<{ apiKey: ApiKeyDto }>(
      `/workspaces/${workspaceId}/projects/${projectId}/keys/${keyId}`,
      {
        method: 'DELETE',
        token,
      }
    );
  },

  // Issues & Investigations
  listIssues(
    token: string,
    workspaceId: string,
    params: {
      search?: string;
      severity?: EventSeverity | '';
      status?: IssueStatus | '';
      projectId?: string;
      timeRange: TimeRange;
      sort: 'lastSeen' | 'firstSeen' | 'occurrences';
      page: number;
      pageSize?: number;
    }
  ) {
    const qs = new URLSearchParams({
      timeRange: params.timeRange,
      sort: params.sort,
      page: String(params.page),
      pageSize: String(params.pageSize ?? 20),
    });
    if (params.search) qs.set('search', params.search);
    if (params.severity) qs.set('severity', params.severity);
    if (params.status) qs.set('status', params.status);
    if (params.projectId) qs.set('projectId', params.projectId);
    return request<PaginatedResult<ErrorGroupDto>>(
      `/workspaces/${workspaceId}/issues?${qs.toString()}`,
      { token }
    );
  },
  getIssueDetail(token: string, workspaceId: string, issueId: string) {
    return request<IssueDetailDto>(`/workspaces/${workspaceId}/issues/${issueId}`, {
      token,
    });
  },
  transitionIssueStatus(
    token: string,
    workspaceId: string,
    issueId: string,
    status: IssueStatus
  ) {
    return request<{ issue: ErrorGroupDto }>(
      `/workspaces/${workspaceId}/issues/${issueId}/status`,
      {
        method: 'PATCH',
        token,
        body: JSON.stringify({ status }),
      }
    );
  },
  upsertInvestigation(
    token: string,
    workspaceId: string,
    issueId: string,
    input: {
      status: InvestigationStatus;
      summary: string;
      rootCause: string;
      resolutionNotes: string;
    }
  ) {
    return request<{ investigation: InvestigationDto }>(
      `/workspaces/${workspaceId}/issues/${issueId}/investigation`,
      {
        method: 'PUT',
        token,
        body: JSON.stringify(input),
      }
    );
  },
  addIssueComment(token: string, workspaceId: string, issueId: string, body: string) {
    return request<{ activity: ActivityRecordDto }>(
      `/workspaces/${workspaceId}/issues/${issueId}/comments`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ body }),
      }
    );
  },

  // Events
  listEvents(
    token: string,
    workspaceId: string,
    params: {
      search?: string;
      severity?: EventSeverity | '';
      projectId?: string;
      timeRange: TimeRange;
      page: number;
      pageSize?: number;
    }
  ) {
    const qs = new URLSearchParams({
      timeRange: params.timeRange,
      page: String(params.page),
      pageSize: String(params.pageSize ?? 25),
    });
    if (params.search) qs.set('search', params.search);
    if (params.severity) qs.set('severity', params.severity);
    if (params.projectId) qs.set('projectId', params.projectId);
    return request<PaginatedResult<LogEventDto>>(
      `/workspaces/${workspaceId}/events?${qs.toString()}`,
      { token }
    );
  },

  // Ingestion (machine API key auth)
  sendIngestEvent(apiKey: string, payload: Record<string, unknown>) {
    return request<IngestionResponse>('/ingest', {
      method: 'POST',
      headers: {
        'X-TraceStack-Key': apiKey,
      },
      body: JSON.stringify(payload),
    });
  },
};
