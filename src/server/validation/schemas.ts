import { z } from 'zod';

export const signUpSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(80),
  email: z.string().trim().email('Valid email address is required').max(160).toLowerCase(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  workspaceName: z.string().trim().min(2).max(80).optional(),
});

export const signInSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(160).toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128),
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(80),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2, 'Workspace name must be at least 2 characters').max(80),
});

export const workspaceRoleSchema = z.enum(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER']);

export const addMemberSchema = z.object({
  email: z.string().trim().email('Valid user email is required').max(160).toLowerCase(),
  role: z.enum(['ADMIN', 'MEMBER', 'VIEWER']),
});

export const updateMemberRoleSchema = z.object({
  role: workspaceRoleSchema,
});

export const environmentSchema = z.enum(['production', 'staging', 'development']);

export const createProjectSchema = z.object({
  name: z.string().trim().min(2, 'Project name must be at least 2 characters').max(80),
  environment: environmentSchema.default('production'),
  platform: z.string().trim().min(1).max(40).default('node-typescript'),
});

export const updateProjectSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  environment: environmentSchema.optional(),
  platform: z.string().trim().min(1).max(40).optional(),
});

export const createApiKeySchema = z.object({
  name: z.string().trim().min(2, 'Key name must be at least 2 characters').max(80),
});

const severityInputSchema = z
  .enum(['fatal', 'critical', 'error', 'warn', 'warning', 'info', 'debug'])
  .transform((val): 'fatal' | 'error' | 'warning' | 'info' => {
    if (val === 'critical' || val === 'fatal') return 'fatal';
    if (val === 'warn' || val === 'warning') return 'warning';
    if (val === 'debug' || val === 'info') return 'info';
    return 'error';
  });

const boundedTagsSchema = z
  .record(z.string().max(64), z.string().max(256))
  .refine((obj) => Object.keys(obj).length <= 25, {
    message: 'Tags cannot exceed 25 entries',
  });

const boundedRecordSchema = z
  .record(z.string().max(64), z.unknown())
  .refine((obj) => Object.keys(obj).length <= 50, {
    message: 'Structured object cannot exceed 50 top-level keys',
  });

export const ingestEventSchema = z.object({
  eventType: z.string().trim().min(1).max(64).default('error'),
  severity: severityInputSchema.default('error'),
  message: z.string().trim().min(1, 'Event message is required').max(4000),
  timestamp: z
    .string()
    .datetime({ offset: true })
    .or(z.string().datetime())
    .optional(),
  exceptionType: z.string().trim().min(1).max(160).optional(),
  stackTrace: z.string().max(20000).optional(),
  environment: z.string().trim().min(1).max(40).optional(),
  fingerprint: z.string().trim().min(1).max(128).optional(),
  metadata: boundedRecordSchema.optional(),
  context: boundedRecordSchema.optional(),
  tags: boundedTagsSchema.optional(),
});

export const ingestPayloadSchema = z.union([
  ingestEventSchema,
  z.object({
    events: z
      .array(ingestEventSchema)
      .min(1, 'Batch must contain at least 1 event')
      .max(50, 'Maximum batch size is 50 events'),
  }),
]);

export const timeRangeSchema = z.enum(['1h', '24h', '7d', '30d', 'all']).default('7d');

export const issueStatusSchema = z.enum(['NEW', 'UNRESOLVED', 'RESOLVED', 'IGNORED']);

export const issueFilterSchema = z.object({
  search: z.string().trim().max(120).optional(),
  severity: z.enum(['fatal', 'error', 'warning', 'info']).optional(),
  status: issueStatusSchema.optional(),
  projectId: z.string().uuid().optional(),
  timeRange: timeRangeSchema,
  sort: z.enum(['lastSeen', 'firstSeen', 'occurrences']).default('lastSeen'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(50).default(20),
});

export const eventFilterSchema = z.object({
  search: z.string().trim().max(120).optional(),
  severity: z.enum(['fatal', 'error', 'warning', 'info']).optional(),
  projectId: z.string().uuid().optional(),
  errorGroupId: z.string().uuid().optional(),
  timeRange: timeRangeSchema,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(50).default(25),
});

export const issueTransitionSchema = z.object({
  status: issueStatusSchema,
});

export const investigationUpdateSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'MITIGATED', 'CLOSED']),
  summary: z.string().trim().max(1000).default(''),
  rootCause: z.string().trim().max(4000).default(''),
  resolutionNotes: z.string().trim().max(4000).default(''),
});

export const issueCommentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty').max(2000),
});

export function formatZodErrors(error: z.ZodError): Record<string, string[]> {
  const formatted: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    if (!formatted[key]) {
      formatted[key] = [];
    }
    formatted[key].push(issue.message);
  }
  return formatted;
}
