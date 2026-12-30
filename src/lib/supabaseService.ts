import { createClient, SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import type {
  AccountStatus,
  AuditLogEntry,
  DiscoveredColumn,
  DiscoveredTable,
  LoadedAdminData,
  NormalizedActivity,
  NormalizedNotification,
  NormalizedPayment,
  NormalizedSubscription,
  NormalizedUser,
  SchemaInspectionResult,
  SchemaMapping,
  SubscriptionStatus,
  SupabaseCredentials,
  TableRole,
  UserContentItem,
  UserContentSummary,
  UserFieldMap,
} from '../types/admin';
import { calculateDaysRemaining, calculateProgressPercent } from './formatters';
import type { ServerAuthUserRecord } from './adminSupabaseApi';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function validateSupabaseUrl(rawUrl: string): { ok: boolean; normalized?: string; error?: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'Please enter your Supabase Project URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Enter a valid HTTPS URL (for example: https://xyzproject.supabase.co).' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'Supabase Project URL must start with https:// for secure connections.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    return { ok: false, error: 'Private or loopback addresses are not permitted.' };
  }
  return { ok: true, normalized: parsed.origin };
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function validatePublishableKey(rawKey: string): { ok: boolean; cleaned?: string; error?: string } {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { ok: false, error: 'Please enter your Supabase Publishable Key.' };
  }
  if (trimmed.startsWith('sb_secret_') || trimmed.toLowerCase().includes('service_role')) {
    return {
      ok: false,
      error:
        'Secret or service_role keys must never be entered in the browser. Provide your public Publishable Key (anon key or sb_publishable_...).',
    };
  }
  const payload = decodeJwtPayload(trimmed);
  if (payload && payload.role === 'service_role') {
    return {
      ok: false,
      error:
        'This JWT belongs to the service_role account and cannot be used in the browser. Paste your public anon / publishable key instead.',
    };
  }
  if (trimmed.length < 20) {
    return { ok: false, error: 'The Publishable Key looks incomplete. Copy the full key from Supabase Settings > API.' };
  }
  return { ok: true, cleaned: trimmed };
}

export function getSupabaseClient(creds: SupabaseCredentials): SupabaseClient {
  const cacheSignature = `${creds.url}::${creds.publishableKey}`;
  if (cachedClient && cachedKey === cacheSignature) {
    return cachedClient;
  }
  cachedClient = createClient(creds.url, creds.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'super-admin-supabase-auth',
    },
  });
  cachedKey = cacheSignature;
  return cachedClient;
}

export function resetSupabaseClient(): void {
  cachedClient = null;
  cachedKey = '';
}

function detectTableRole(tableName: string, columns: DiscoveredColumn[]): TableRole {
  const name = tableName.toLowerCase();
  const colNames = columns.map((c) => c.name.toLowerCase());

  if (/(^|_)(audit|admin_log|admin_activity)(_|$)/.test(name)) return 'audit_logs';
  if (/(^|_)(notif|notification|notifications|alerts?)(_|$)/.test(name)) return 'notifications';
  if (/(^|_)(payment|payments|invoice|invoices|billing|transaction|transactions)(_|$)/.test(name)) return 'payments';
  if (/(^|_)(subscription|subscriptions|plan|plans|membership|memberships|license|licenses)(_|$)/.test(name)) {
    return 'subscriptions';
  }
  if (/(^|_)(activity|activities|event|events|login|logins|session|sessions|history|usage|logs?)(_|$)/.test(name)) {
    return 'activity';
  }
  if (/(^|_)(setting|settings|config|configuration|preferences?)(_|$)/.test(name)) return 'settings';
  if (
    /(^|_)(user|users|profile|profiles|account|accounts|member|members|customer|customers|client|clients)(_|$)/.test(
      name
    )
  ) {
    return 'users';
  }

  const hasIdentityCols =
    colNames.some((c) => c.includes('phone') || c.includes('email')) &&
    colNames.some((c) => c.includes('name') || c.includes('status'));
  if (hasIdentityCols) return 'users';

  if (colNames.some((c) => c.includes('expir') || c.includes('trial') || c.includes('plan'))) {
    return 'subscriptions';
  }

  return 'other';
}

function findColumn(columns: DiscoveredColumn[], candidates: string[]): string {
  const lowerMap = new Map(columns.map((c) => [c.name.toLowerCase(), c.name]));
  for (const candidate of candidates) {
    const exact = lowerMap.get(candidate.toLowerCase());
    if (exact) return exact;
  }
  for (const candidate of candidates) {
    const match = columns.find((c) => c.name.toLowerCase().includes(candidate.toLowerCase()));
    if (match) return match.name;
  }
  return '';
}

export function suggestUserFieldMapping(table: DiscoveredTable | undefined): Partial<UserFieldMap> {
  if (!table) return {};
  const cols = table.columns;
  return {
    id: table.primaryKey || findColumn(cols, ['id', 'user_id', 'uid', 'account_id']),
    name: findColumn(cols, ['full_name', 'display_name', 'name', 'user_name', 'username', 'first_name']),
    shopName: findColumn(cols, ['shop_name', 'business_name', 'store_name', 'company_name', 'organization', 'shop']),
    email: findColumn(cols, ['email', 'email_address']),
    phone: findColumn(cols, ['phone_number', 'phone', 'mobile', 'mobile_number', 'whatsapp', 'contact_number']),
    status: findColumn(cols, ['account_status', 'approval_status', 'status', 'state']),
    role: findColumn(cols, ['role', 'user_role', 'account_type', 'is_admin']),
    createdAt: findColumn(cols, ['created_at', 'registered_at', 'signup_at', 'joined_at', 'created']),
    updatedAt: findColumn(cols, ['updated_at', 'last_updated', 'modified_at', 'updated']),
    approvedAt: findColumn(cols, ['approved_at', 'approval_date', 'verified_at']),
    rejectedAt: findColumn(cols, ['rejected_at', 'rejection_date']),
    rejectionReason: findColumn(cols, ['rejection_reason', 'reject_reason', 'reason']),
    lastLoginAt: findColumn(cols, ['last_login_at', 'last_login', 'last_sign_in_at', 'last_signin']),
    lastActiveAt: findColumn(cols, ['last_active_at', 'last_active', 'last_seen_at', 'last_seen']),
    lastSyncAt: findColumn(cols, ['last_sync_at', 'last_synced_at', 'synced_at']),
    loginCount: findColumn(cols, ['login_count', 'sign_in_count', 'total_logins']),
    dataUsageBytes: findColumn(cols, ['data_usage_bytes', 'data_usage', 'bandwidth_bytes', 'usage_bytes']),
    storageUsageBytes: findColumn(cols, ['storage_usage_bytes', 'storage_bytes', 'db_storage_bytes', 'storage_used']),
    subscriptionType: findColumn(cols, ['subscription_type', 'subscription_plan', 'plan_type', 'plan', 'tier']),
    subscriptionStatus: findColumn(cols, ['subscription_status', 'plan_status', 'billing_status']),
    subscriptionStart: findColumn(cols, ['subscription_start', 'subscription_start_at', 'plan_start_at', 'starts_at']),
    subscriptionEnd: findColumn(cols, [
      'subscription_end',
      'subscription_expires_at',
      'expires_at',
      'expiry_date',
      'valid_until',
      'plan_end_at',
    ]),
    trialStart: findColumn(cols, ['trial_start', 'trial_start_at', 'trial_started_at']),
    trialEnd: findColumn(cols, ['trial_end', 'trial_end_at', 'trial_expires_at', 'trial_ends_at']),
    paymentStatus: findColumn(cols, ['payment_status', 'paid_status', 'billing_state']),
    isBlocked: findColumn(cols, ['is_blocked', 'blocked', 'is_banned', 'banned', 'is_suspended']),
    isActive: findColumn(cols, ['is_active', 'active', 'enabled']),
  };
}

interface OpenApiSpec {
  paths?: Record<string, Record<string, unknown>>;
  definitions?: Record<
    string,
    {
      required?: string[];
      properties?: Record<
        string,
        {
          type?: string;
          format?: string;
          description?: string;
          enum?: string[];
        }
      >;
    }
  >;
}

const COMMON_TABLE_PROBES = [
  // User / Account tables
  'profiles',
  'users',
  'user_profiles',
  'accounts',
  'app_users',
  'members',
  'customers',
  'clients',
  'business_profiles',
  'merchants',
  'user_accounts',
  'shops',
  'stores',
  // Subscription / Billing tables
  'subscriptions',
  'user_subscriptions',
  'plans',
  'memberships',
  'licenses',
  // Activity / Audit / Log tables
  'activity_logs',
  'user_activity',
  'activities',
  'audit_logs',
  'admin_audit_logs',
  'sessions',
  'login_history',
  'usage_logs',
  'events',
  // Payment / Transaction tables
  'payments',
  'invoices',
  'billing',
  'transactions',
  'orders',
  // Notification & Settings tables
  'notifications',
  'admin_notifications',
  'alerts',
  'settings',
  'app_settings',
  'user_settings',
  'config',
  // Common Hisabnexa / bookkeeping app tables (used for automatic data-usage calculation)
  'ledgers',
  'entries',
  'cashbook',
  'khata',
  'due_entries',
  'sales',
  'purchases',
  'expenses',
  'income',
  'products',
  'items',
  'inventory',
  'goods',
  'catalog',
  'stock',
  'parties',
  'suppliers',
  'contacts',
  'records',
  'businesses',
  'daily_entries',
  'cash_entries',
];

function classifyContentTable(tableName: string): 'product' | 'accounting' | 'other' {
  const n = tableName.toLowerCase();
  if (/(product|item|inventory|goods|catalog|stock|sku|merchandise)/.test(n)) {
    return 'product';
  }
  if (
    /(ledger|entr|cashbook|khata|due|sale|purchase|expense|income|transaction|invoice|order|hisab|record|part|supplier|customer|balance|payment)/.test(
      n
    )
  ) {
    return 'accounting';
  }
  return 'other';
}

const USER_ID_FK_CANDIDATES = [
  'user_id',
  'owner_id',
  'profile_id',
  'account_id',
  'created_by',
  'uid',
  'merchant_id',
  'shop_owner_id',
  'customer_id',
  'member_id',
];

function inferColumnType(val: unknown): string {
  if (val === null || val === undefined) return 'text';
  if (typeof val === 'boolean') return 'boolean';
  if (typeof val === 'number') return Number.isInteger(val) ? 'integer' : 'numeric';
  if (typeof val === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T/.test(val)) return 'timestamptz';
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(val)) return 'uuid';
    return 'text';
  }
  if (typeof val === 'object') return 'jsonb';
  return 'text';
}

function mergeSampleColumnsIntoTable(table: DiscoveredTable, sampleRow: Record<string, unknown> | undefined) {
  if (!sampleRow) return;
  const existing = new Set(table.columns.map((c) => c.name));
  for (const [colName, val] of Object.entries(sampleRow)) {
    if (!existing.has(colName)) {
      table.columns.push({
        name: colName,
        type: inferColumnType(val),
        required: false,
        isPrimaryKey: colName === 'id',
      });
      existing.add(colName);
    }
  }
  table.sampleKeys = table.columns.map((c) => c.name);
  if (!table.primaryKey) {
    table.primaryKey = existing.has('id') ? 'id' : table.columns[0]?.name || null;
  }
  if (table.detectedRole === 'other') {
    table.detectedRole = detectTableRole(table.name, table.columns);
  }
}

export async function inspectSupabaseSchema(
  creds: SupabaseCredentials,
  accessToken?: string
): Promise<SchemaInspectionResult> {
  const client = getSupabaseClient(creds);
  const headers: Record<string, string> = {
    apikey: creds.publishableKey,
    Accept: 'application/openapi+json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  } else {
    headers.Authorization = `Bearer ${creds.publishableKey}`;
  }

  let openApiAvailable = false;
  let warning: string | undefined;
  const tables: DiscoveredTable[] = [];
  const tableMap = new Map<string, DiscoveredTable>();

  try {
    const response = await fetch(`${creds.url}/rest/v1/`, {
      method: 'GET',
      headers,
    });

    if (response.ok) {
      const spec = (await response.json()) as OpenApiSpec;
      openApiAvailable = true;
      const definitions = spec.definitions || {};

      for (const [tableName, def] of Object.entries(definitions)) {
        const requiredSet = new Set(def.required || []);
        const props = def.properties || {};
        const columns: DiscoveredColumn[] = Object.entries(props).map(([colName, meta]) => {
          const desc = meta.description || '';
          const isPrimaryKey = desc.includes('<pk/>');
          const fkMatch = desc.match(/<fk table='([^']+)' column='([^']+)'\/>/);
          return {
            name: colName,
            type: meta.type || meta.format || 'unknown',
            format: meta.format,
            required: requiredSet.has(colName),
            isPrimaryKey,
            description: desc.replace(/<[^>]+>/g, '').trim() || undefined,
            enumValues: meta.enum,
            foreignKey: fkMatch ? { table: fkMatch[1], column: fkMatch[2] } : undefined,
          };
        });

        const pkCol = columns.find((c) => c.isPrimaryKey)?.name || null;
        const detectedRole = detectTableRole(tableName, columns);

        const tbl: DiscoveredTable = {
          name: tableName,
          schema: 'public',
          columns,
          primaryKey: pkCol,
          rowCount: null,
          readable: false,
          detectedRole,
          sampleKeys: columns.map((c) => c.name),
        };
        tables.push(tbl);
        tableMap.set(tableName, tbl);
      }
    } else if (response.status === 401 || response.status === 403) {
      // OpenAPI blocked — we will still try direct table probing below!
      warning = undefined;
    }
  } catch {
    // OpenAPI fetch failed — still try direct probing below before giving up
  }

  // Always check read access and sample row keys for OpenAPI-discovered tables (read-only)
  const limitedTables = tables.slice(0, 40);
  await Promise.all(
    limitedTables.map(async (table) => {
      try {
        const { data, count, error } = await client
          .from(table.name)
          .select('*', { count: 'exact' })
          .limit(1);
        if (error) {
          table.readable = false;
          table.readError = error.message;
        } else {
          table.readable = true;
          table.rowCount = count ?? (data ? data.length : 0);
          if (data && data[0] && typeof data[0] === 'object') {
            mergeSampleColumnsIntoTable(table, data[0] as Record<string, unknown>);
          }
        }
      } catch (e) {
        table.readable = false;
        table.readError = e instanceof Error ? e.message : 'Unable to query table';
      }
    })
  );

  // Direct fallback probe: if OpenAPI was unavailable or didn't expose any readable users table,
  // automatically probe common Supabase/app table names directly without requiring SQL.
  const hasReadableUsersTable = tables.some((t) => t.detectedRole === 'users' && t.readable);
  if (!openApiAvailable || !hasReadableUsersTable) {
    const missingProbes = COMMON_TABLE_PROBES.filter((name) => !tableMap.has(name));
    await Promise.all(
      missingProbes.map(async (tableName) => {
        try {
          const { data, count, error } = await client
            .from(tableName)
            .select('*', { count: 'exact' })
            .limit(1);
          if (!error) {
            const sample = data && data[0] && typeof data[0] === 'object' ? (data[0] as Record<string, unknown>) : undefined;
            const columns: DiscoveredColumn[] = sample
              ? Object.entries(sample).map(([colName, val]) => ({
                  name: colName,
                  type: inferColumnType(val),
                  required: false,
                  isPrimaryKey: colName === 'id',
                }))
              : [];
            const detectedRole = detectTableRole(tableName, columns);
            const tbl: DiscoveredTable = {
              name: tableName,
              schema: 'public',
              columns,
              primaryKey: columns.some((c) => c.isPrimaryKey) ? 'id' : columns[0]?.name || null,
              rowCount: count ?? (data ? data.length : 0),
              readable: true,
              detectedRole,
              sampleKeys: columns.map((c) => c.name),
            };
            tables.push(tbl);
            tableMap.set(tableName, tbl);
          }
        } catch {
          // Ignore non-existent or blocked probe tables silently
        }
      })
    );
  }

  // Prefer readable tables with the most rows
  const pickByRole = (role: TableRole): DiscoveredTable | undefined => {
    const matches = tables.filter((t) => t.detectedRole === role);
    if (matches.length === 0) return undefined;
    return matches.sort(
      (a, b) =>
        (b.readable ? 1 : 0) - (a.readable ? 1 : 0) ||
        (b.rowCount ?? 0) - (a.rowCount ?? 0)
    )[0];
  };

  let usersTbl = pickByRole('users');

  // If no explicit users table was matched, pick the best readable table that has user-like fields
  if (!usersTbl) {
    usersTbl = tables
      .filter((t) => {
        if (!t.readable) return false;
        const cols = t.columns.map((c) => c.name.toLowerCase());
        return (
          cols.some((c) => c.includes('email') || c.includes('phone') || c.includes('mobile')) ||
          cols.some((c) => c.includes('user_id') || c.includes('full_name') || c.includes('name'))
        );
      })
      .sort((a, b) => (b.rowCount ?? 0) - (a.rowCount ?? 0))[0];
  }

  const subsTbl = pickByRole('subscriptions');
  const activityTbl = pickByRole('activity');
  const notifTbl = pickByRole('notifications');
  const payTbl = pickByRole('payments');
  const auditTbl = pickByRole('audit_logs');
  const settingsTbl = pickByRole('settings');

  const userFields = suggestUserFieldMapping(usersTbl);

  const missingRecommendations: string[] = [];
  if (!usersTbl) {
    missingRecommendations.push(
      'No readable users/profiles table was detected yet.'
    );
  }

  return {
    connectedAt: new Date().toISOString(),
    projectUrl: creds.url,
    tables: tables.sort((a, b) => a.name.localeCompare(b.name)),
    openApiAvailable: openApiAvailable || tables.some((t) => t.readable),
    warning,
    suggestedMapping: {
      usersTable: usersTbl?.name || '',
      subscriptionsTable: subsTbl?.name || '',
      activityTable: activityTbl?.name || '',
      notificationsTable: notifTbl?.name || '',
      paymentsTable: payTbl?.name || '',
      auditLogsTable: auditTbl?.name || '',
      settingsTable: settingsTbl?.name || '',
      userFields,
    },
    missingRecommendations,
  };
}

function asString(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  return String(value);
}

function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function asBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const low = value.toLowerCase();
    return low === 'true' || low === '1' || low === 'yes' || low === 'active';
  }
  if (typeof value === 'number') return value === 1;
  return false;
}

function normalizeAccountStatus(
  rawStatus: string | null,
  isBlocked: boolean,
  row?: Record<string, unknown>,
  approvedAt?: string | null
): AccountStatus {
  if (isBlocked) return 'blocked';

  // Inspect all common status/approval text columns on the row so a mapped column
  // holding 'active' or null cannot mask an explicit 'pending' column like approval_status.
  const statusCandidates: string[] = [];
  if (rawStatus) statusCandidates.push(rawStatus);
  if (row) {
    for (const col of ['account_status', 'approval_status', 'status', 'state', 'registration_status', 'verify_status']) {
      const val = asString(row[col]);
      if (val && !statusCandidates.includes(val)) {
        statusCandidates.push(val);
      }
    }
  }

  for (const candidate of statusCandidates) {
    const s = candidate.toLowerCase();
    if (s.includes('block') || s.includes('ban')) return 'blocked';
    if (s.includes('cancel')) return 'cancelled';
    if (s.includes('recheck') || s.includes('re_check') || s.includes('re-check') || s.includes('verify_again') || s.includes('hold')) {
      return 'recheck';
    }
    if (s.includes('suspend')) return 'suspended';
    if (s.includes('deactivat') || s.includes('disabled')) return 'deactivated';
    if (s.includes('reject') || s.includes('declin') || s.includes('denied')) return 'rejected';
    if (
      s.includes('pend') ||
      s.includes('wait') ||
      s.includes('request') ||
      s.includes('review') ||
      s.includes('unapprov') ||
      s.includes('not_approv') ||
      s.includes('unverif')
    ) {
      return 'pending';
    }
  }

  // Explicitly unapproved boolean flags always keep the account in Pending
  if (row) {
    for (const col of ['is_approved', 'approved', 'admin_approved', 'is_verified', 'verified']) {
      if (col in row && row[col] !== null && row[col] !== undefined) {
        if (!asBool(row[col])) {
          return 'pending';
        }
      }
    }
  }

  for (const candidate of statusCandidates) {
    const s = candidate.toLowerCase();
    if (s.includes('approv') || s.includes('active') || s.includes('verif')) return 'approved';
  }

  if (row) {
    const explicitApproved = pickFromRow(row, ['is_approved', 'approved', 'admin_approved', 'is_verified', 'verified']);
    if (explicitApproved !== null) {
      return asBool(explicitApproved) ? 'approved' : 'pending';
    }
  }

  if (approvedAt) return 'approved';
  return 'pending';
}

function normalizeSubStatus(
  rawStatus: string | null,
  planType: string,
  endDate: string | null,
  expiringThresholdDays = 7
): { status: SubscriptionStatus; isTrial: boolean; remainingDays: number | null } {
  const s = (rawStatus || '').toLowerCase();
  const p = planType.toLowerCase();
  const isTrial = s.includes('trial') || p.includes('trial');
  const remainingDays = calculateDaysRemaining(endDate);

  if (s.includes('cancel')) return { status: 'cancelled', isTrial, remainingDays };
  if (s.includes('suspend') || s.includes('pause')) return { status: 'suspended', isTrial, remainingDays };

  if (remainingDays !== null && remainingDays <= 0) {
    return { status: 'expired', isTrial, remainingDays };
  }
  if (s.includes('expir')) {
    return { status: 'expired', isTrial, remainingDays };
  }
  if (isTrial) {
    return { status: 'trial', isTrial: true, remainingDays };
  }
  if (remainingDays !== null && remainingDays <= expiringThresholdDays) {
    return { status: 'expiring', isTrial: false, remainingDays };
  }
  if (s.includes('active') || s.includes('paid') || (endDate && (remainingDays ?? 0) > 0)) {
    return { status: 'active', isTrial: false, remainingDays };
  }
  return { status: 'none', isTrial: false, remainingDays };
}

function pickFromRow(row: Record<string, unknown>, candidates: string[]): unknown {
  for (const key of candidates) {
    if (key && key in row && row[key] !== undefined && row[key] !== null) {
      return row[key];
    }
  }
  return null;
}

export async function loadAdminData(
  creds: SupabaseCredentials,
  mapping: SchemaMapping,
  expiringThresholdDays = 7,
  discoveredTables: DiscoveredTable[] = [],
  serverAuthUsers: ServerAuthUserRecord[] = []
): Promise<LoadedAdminData> {
  const client = getSupabaseClient(creds);
  const tableErrors: Record<string, string> = {};

  let rawUsers: Record<string, unknown>[] = [];
  let rawSubs: Record<string, unknown>[] = [];
  let rawActivities: Record<string, unknown>[] = [];
  let rawPayments: Record<string, unknown>[] = [];
  let rawNotifs: Record<string, unknown>[] = [];
  let rawAuditLogs: Record<string, unknown>[] = [];

  const tasks: Promise<void>[] = [];

  if (mapping.usersTable) {
    tasks.push(
      (async () => {
        const { data, error } = await client.from(mapping.usersTable).select('*').limit(1000);
        if (error) {
          tableErrors[mapping.usersTable] = error.message;
        } else {
          rawUsers = (data || []) as Record<string, unknown>[];
        }
      })()
    );
  }

  if (mapping.subscriptionsTable) {
    tasks.push(
      (async () => {
        const { data, error } = await client.from(mapping.subscriptionsTable).select('*').limit(1000);
        if (!error && data) {
          rawSubs = data as Record<string, unknown>[];
        }
      })()
    );
  }

  if (mapping.activityTable) {
    tasks.push(
      (async () => {
        const { data, error } = await client.from(mapping.activityTable).select('*').limit(500);
        if (!error && data) {
          rawActivities = data as Record<string, unknown>[];
        }
      })()
    );
  }

  if (mapping.paymentsTable) {
    tasks.push(
      (async () => {
        const { data, error } = await client.from(mapping.paymentsTable).select('*').limit(500);
        if (!error && data) {
          rawPayments = data as Record<string, unknown>[];
        }
      })()
    );
  }

  if (mapping.notificationsTable) {
    tasks.push(
      (async () => {
        const { data, error } = await client.from(mapping.notificationsTable).select('*').limit(200);
        if (!error && data) {
          rawNotifs = data as Record<string, unknown>[];
        }
      })()
    );
  }

  if (mapping.auditLogsTable) {
    tasks.push(
      (async () => {
        const { data, error } = await client.from(mapping.auditLogsTable).select('*').limit(300);
        if (!error && data) {
          rawAuditLogs = data as Record<string, unknown>[];
        }
      })()
    );
  }

  await Promise.all(tasks);

  // Automatic zero-SQL per-user data usage + products/accounting + fallback phone/shop discovery from related tables
  const computedUsageByUser = new Map<string, number>();
  const linkedPhoneByUser = new Map<string, string>();
  const linkedShopByUser = new Map<string, string>();
  const userContent: Record<string, UserContentSummary> = {};
  let computedAnyUsage = false;

  const ensureUserContent = (ownerId: string): UserContentSummary => {
    if (!userContent[ownerId]) {
      userContent[ownerId] = {
        totalRows: 0,
        totalBytes: 0,
        productCount: 0,
        accountingCount: 0,
        products: [],
        accountingEntries: [],
        tables: [],
      };
    }
    return userContent[ownerId];
  };

  if (rawUsers.length > 0 && discoveredTables.length > 0) {
    const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
    const measureBytes = (row: unknown): number => {
      try {
        const json = JSON.stringify(row);
        return encoder ? encoder.encode(json).length : json.length;
      } catch {
        return 0;
      }
    };

    const excludedMetaTables = new Set([
      mapping.usersTable,
      mapping.auditLogsTable,
      mapping.notificationsTable,
      mapping.settingsTable,
    ].filter(Boolean));

    const candidateContentTables = discoveredTables
      .filter((t) => {
        if (!t.readable || excludedMetaTables.has(t.name)) return false;
        if ((t.rowCount ?? 0) === 0) return false;
        const lowerCols = new Set(t.columns.map((c) => c.name.toLowerCase()));
        return USER_ID_FK_CANDIDATES.some((fk) => lowerCols.has(fk));
      })
      .sort((a, b) => (b.rowCount ?? 0) - (a.rowCount ?? 0))
      .slice(0, 10);

    if (candidateContentTables.length > 0) {
      await Promise.all(
        candidateContentTables.map(async (tbl) => {
          try {
            const { data, error } = await client.from(tbl.name).select('*').limit(1000);
            if (error || !data) return;
            const category = classifyContentTable(tbl.name);

            for (const row of data as Record<string, unknown>[]) {
              const ownerId = asString(pickFromRow(row, USER_ID_FK_CANDIDATES));
              if (!ownerId) continue;
              const size = measureBytes(row);
              computedUsageByUser.set(ownerId, (computedUsageByUser.get(ownerId) || 0) + size);
              computedAnyUsage = true;

              if (!linkedPhoneByUser.has(ownerId)) {
                const candidatePhone = asString(
                  pickFromRow(row, ['phone_number', 'phone_no', 'phone', 'mobile_number', 'mobile_no', 'mobile', 'whatsapp_number', 'whatsapp', 'contact_number', 'contact', 'cell'])
                );
                if (candidatePhone) linkedPhoneByUser.set(ownerId, candidatePhone);
              }
              if (!linkedShopByUser.has(ownerId)) {
                const candidateShop = asString(
                  pickFromRow(row, ['shop_name', 'business_name', 'store_name', 'company_name', 'shop'])
                );
                if (candidateShop) linkedShopByUser.set(ownerId, candidateShop);
              }

              const summary = ensureUserContent(ownerId);
              summary.totalRows += 1;
              summary.totalBytes += size;

              let tableUsage = summary.tables.find((x) => x.tableName === tbl.name);
              if (!tableUsage) {
                tableUsage = { tableName: tbl.name, category, rowCount: 0, bytes: 0 };
                summary.tables.push(tableUsage);
              }
              tableUsage.rowCount += 1;
              tableUsage.bytes += size;

              const title =
                asString(
                  pickFromRow(row, [
                    'name',
                    'product_name',
                    'item_name',
                    'title',
                    'party_name',
                    'customer_name',
                    'supplier_name',
                    'description',
                    'note',
                    'notes',
                    'category',
                    'type',
                  ])
                ) || `${tbl.name} #${asString(pickFromRow(row, ['id']))?.slice(0, 6) || summary.totalRows}`;
              const subtitle = asString(
                pickFromRow(row, ['category', 'unit', 'type', 'entry_type', 'transaction_type', 'status', 'sku', 'barcode', 'note', 'description'])
              );
              const amount = asNumber(
                pickFromRow(row, ['price', 'sale_price', 'selling_price', 'amount', 'total', 'total_amount', 'balance', 'due_amount', 'cost', 'rate'])
              );
              const createdAt = asString(
                pickFromRow(row, ['created_at', 'updated_at', 'date', 'entry_date', 'transaction_date'])
              );

              const item: UserContentItem = {
                id: asString(pickFromRow(row, ['id'])) || `${tbl.name}-${summary.totalRows}`,
                tableName: tbl.name,
                category,
                title,
                subtitle,
                amount,
                createdAt,
                raw: row,
              };

              if (category === 'product') {
                summary.productCount += 1;
                if (summary.products.length < 30) {
                  summary.products.push(item);
                }
              } else if (category === 'accounting') {
                summary.accountingCount += 1;
                if (summary.accountingEntries.length < 30) {
                  summary.accountingEntries.push(item);
                }
              }
            }
          } catch {
            // Skip any inaccessible table gracefully
          }
        })
      );
    }
  }

  // Normalize subscriptions first so we can link them to users
  const subscriptions: NormalizedSubscription[] = rawSubs.map((row, idx) => {
    const id = asString(pickFromRow(row, ['id', 'subscription_id', 'uid'])) || `sub-${idx}`;
    const userId = asString(pickFromRow(row, ['user_id', 'account_id', 'profile_id', 'customer_id', 'member_id']));
    const planType =
      asString(pickFromRow(row, ['plan_type', 'subscription_type', 'plan_name', 'plan', 'tier', 'type'])) ||
      'Standard';
    const rawStatus = asString(pickFromRow(row, ['status', 'subscription_status', 'state']));
    const startDate = asString(
      pickFromRow(row, ['start_date', 'started_at', 'starts_at', 'trial_start_at', 'created_at'])
    );
    const endDate = asString(
      pickFromRow(row, ['end_date', 'expires_at', 'expiry_date', 'valid_until', 'trial_ends_at', 'ends_at'])
    );
    const paymentStatus = asString(pickFromRow(row, ['payment_status', 'paid_status', 'billing_status']));
    const amount = asNumber(pickFromRow(row, ['amount', 'price', 'total', 'fee']));
    const currency = asString(pickFromRow(row, ['currency']));
    const { status, isTrial, remainingDays } = normalizeSubStatus(
      rawStatus,
      planType,
      endDate,
      expiringThresholdDays
    );
    return {
      id,
      userId,
      planType,
      status,
      rawStatus,
      startDate,
      endDate,
      isTrial,
      paymentStatus,
      amount,
      currency,
      remainingDays,
      progressPercent: calculateProgressPercent(startDate, endDate),
      raw: row,
    };
  });

  const subsByUserId = new Map<string, NormalizedSubscription>();
  for (const sub of subscriptions) {
    if (!sub.userId) continue;
    const existing = subsByUserId.get(sub.userId);
    if (!existing) {
      subsByUserId.set(sub.userId, sub);
    } else {
      const existingEnd = existing.endDate ? new Date(existing.endDate).getTime() : 0;
      const candidateEnd = sub.endDate ? new Date(sub.endDate).getTime() : 0;
      if (candidateEnd >= existingEnd) {
        subsByUserId.set(sub.userId, sub);
      }
    }
  }

  const authById = new Map<string, ServerAuthUserRecord>();
  const authByEmail = new Map<string, ServerAuthUserRecord>();
  for (const au of serverAuthUsers) {
    authById.set(au.id, au);
    if (au.email) authByEmail.set(au.email.toLowerCase(), au);
  }

  const f = mapping.userFields;
  const users: NormalizedUser[] = rawUsers.map((row, idx) => {
    const rawMeta =
      (typeof row.user_metadata === 'object' && row.user_metadata !== null
        ? (row.user_metadata as Record<string, unknown>)
        : null) ||
      (typeof row.raw_user_meta_data === 'object' && row.raw_user_meta_data !== null
        ? (row.raw_user_meta_data as Record<string, unknown>)
        : null) ||
      (typeof row.metadata === 'object' && row.metadata !== null
        ? (row.metadata as Record<string, unknown>)
        : null);

    const id = asString(f.id ? row[f.id] : pickFromRow(row, ['id', 'user_id', 'uid'])) || `row-${idx}`;
    const ownerAltId = asString(pickFromRow(row, ['user_id', 'uid', 'id']));
    const rawEmailGuess =
      asString(f.email ? row[f.email] : pickFromRow(row, ['email', 'email_address', 'user_email'])) ||
      (rawMeta ? asString(pickFromRow(rawMeta, ['email', 'email_address'])) : null);

    const authUser =
      authById.get(id) ||
      (ownerAltId ? authById.get(ownerAltId) : undefined) ||
      (rawEmailGuess ? authByEmail.get(rawEmailGuess.toLowerCase()) : undefined);
    const authMeta = authUser?.user_metadata || null;

    const email = rawEmailGuess || authUser?.email || null;
    const name =
      asString(
        f.name
          ? row[f.name]
          : pickFromRow(row, ['full_name', 'display_name', 'name', 'owner_name', 'shop_name', 'business_name', 'username'])
      ) ||
      (rawMeta ? asString(pickFromRow(rawMeta, ['full_name', 'name', 'display_name', 'owner_name'])) : null) ||
      (authMeta ? asString(pickFromRow(authMeta, ['full_name', 'name', 'display_name', 'owner_name'])) : null) ||
      email ||
      `Account ${id.slice(0, 8)}`;
    const shopName =
      asString(
        f.shopName
          ? row[f.shopName]
          : pickFromRow(row, ['shop_name', 'business_name', 'store_name', 'company_name', 'organization', 'shop', 'business'])
      ) ||
      (rawMeta ? asString(pickFromRow(rawMeta, ['shop_name', 'business_name', 'store_name', 'company_name', 'shop'])) : null) ||
      (authMeta ? asString(pickFromRow(authMeta, ['shop_name', 'business_name', 'store_name', 'company_name', 'shop'])) : null) ||
      linkedShopByUser.get(id) ||
      (ownerAltId ? linkedShopByUser.get(ownerAltId) : null) ||
      null;
    const phone =
      asString(
        f.phone
          ? row[f.phone]
          : pickFromRow(row, [
              'phone_number',
              'phone_no',
              'phone',
              'mobile_number',
              'mobile_no',
              'mobile',
              'whatsapp_number',
              'whatsapp',
              'contact_number',
              'contact_no',
              'contact',
              'cell',
              'tel',
              'user_phone',
            ])
      ) ||
      (rawMeta
        ? asString(pickFromRow(rawMeta, ['phone_number', 'phone_no', 'phone', 'mobile', 'mobile_number', 'whatsapp', 'contact']))
        : null) ||
      authUser?.phone ||
      (authMeta
        ? asString(pickFromRow(authMeta, ['phone_number', 'phone_no', 'phone', 'mobile', 'mobile_number', 'whatsapp', 'contact']))
        : null) ||
      linkedPhoneByUser.get(id) ||
      (ownerAltId ? linkedPhoneByUser.get(ownerAltId) : null) ||
      null;
    const role =
      asString(f.role ? row[f.role] : pickFromRow(row, ['role', 'user_role', 'account_type'])) ||
      (authMeta ? asString(pickFromRow(authMeta, ['role', 'user_role'])) : null);
    const rawStatus =
      asString(f.status ? row[f.status] : pickFromRow(row, ['account_status', 'approval_status', 'status', 'state'])) ||
      (authMeta ? asString(pickFromRow(authMeta, ['account_status', 'approval_status', 'status'])) : null);
    const isBlocked =
      (f.isBlocked ? asBool(row[f.isBlocked]) : Boolean(rawStatus && /(block|ban)/i.test(rawStatus))) ||
      Boolean(authUser?.banned_until && new Date(authUser.banned_until).getTime() > Date.now());
    const createdAt =
      asString(f.createdAt ? row[f.createdAt] : pickFromRow(row, ['created_at', 'registered_at', 'joined_at'])) ||
      authUser?.created_at ||
      null;
    const updatedAt = asString(f.updatedAt ? row[f.updatedAt] : pickFromRow(row, ['updated_at', 'last_updated', 'modified_at']));
    const approvedAt =
      asString(f.approvedAt ? row[f.approvedAt] : pickFromRow(row, ['approved_at', 'approval_date'])) ||
      (authMeta ? asString(authMeta.approved_at) : null);
    const rejectedAt = asString(f.rejectedAt ? row[f.rejectedAt] : pickFromRow(row, ['rejected_at', 'rejection_date']));
    const rejectionReason = asString(
      f.rejectionReason ? row[f.rejectionReason] : pickFromRow(row, ['rejection_reason', 'reason'])
    );
    const activeFlag = f.isActive ? asBool(row[f.isActive]) : null;
    const accountStatus = normalizeAccountStatus(rawStatus, isBlocked, row, approvedAt);

    const lastLoginAt =
      asString(f.lastLoginAt ? row[f.lastLoginAt] : pickFromRow(row, ['last_login_at', 'last_login', 'last_sign_in_at'])) ||
      authUser?.last_sign_in_at ||
      null;
    const lastActiveAt = asString(
      f.lastActiveAt ? row[f.lastActiveAt] : pickFromRow(row, ['last_active_at', 'last_active', 'last_seen_at'])
    );
    const lastSyncAt = asString(f.lastSyncAt ? row[f.lastSyncAt] : pickFromRow(row, ['last_sync_at', 'synced_at']));
    const loginCount = asNumber(f.loginCount ? row[f.loginCount] : pickFromRow(row, ['login_count', 'sign_in_count']));
    const explicitDataUsage = asNumber(
      f.dataUsageBytes ? row[f.dataUsageBytes] : pickFromRow(row, ['data_usage_bytes', 'data_usage', 'bandwidth_bytes', 'usage_bytes'])
    );
    const selfRowBytes = (() => {
      try {
        const s = JSON.stringify(row);
        return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : s.length;
      } catch {
        return 0;
      }
    })();
    const computedUsage =
      computedUsageByUser.get(id) ??
      (ownerAltId ? computedUsageByUser.get(ownerAltId) : undefined) ??
      selfRowBytes;
    const dataUsageBytes = explicitDataUsage !== null ? explicitDataUsage : computedUsage;
    const storageUsageBytes = asNumber(
      f.storageUsageBytes ? row[f.storageUsageBytes] : pickFromRow(row, ['storage_usage_bytes', 'storage_bytes', 'storage_used'])
    );

    // An account is only considered Active AFTER it has been approved (never while pending/recheck/rejected/cancelled/blocked)
    const isActive =
      !isBlocked &&
      accountStatus === 'approved' &&
      (activeFlag !== null ? activeFlag : true);

    // Attach linked subscription table record, or fall back to embedded user columns if present
    let subscription = subsByUserId.get(id) || null;
    if (!subscription) {
      const subEnd = asString(
        (f.subscriptionEnd && row[f.subscriptionEnd]) || (f.trialEnd && row[f.trialEnd]) || null
      );
      const subStart = asString(
        (f.subscriptionStart && row[f.subscriptionStart]) || (f.trialStart && row[f.trialStart]) || null
      );
      const subType = asString(f.subscriptionType ? row[f.subscriptionType] : null);
      const subRawStatus = asString(f.subscriptionStatus ? row[f.subscriptionStatus] : null);
      const paymentStatus = asString(f.paymentStatus ? row[f.paymentStatus] : null);

      if (subEnd || subType || subRawStatus) {
        const plan = subType || (f.trialEnd && row[f.trialEnd] ? 'Trial' : 'Standard');
        const { status, isTrial, remainingDays } = normalizeSubStatus(
          subRawStatus,
          plan,
          subEnd,
          expiringThresholdDays
        );
        subscription = {
          id: `embedded-${id}`,
          userId: id,
          planType: plan,
          status,
          rawStatus: subRawStatus,
          startDate: subStart,
          endDate: subEnd,
          isTrial,
          paymentStatus,
          amount: null,
          currency: null,
          remainingDays,
          progressPercent: calculateProgressPercent(subStart, subEnd),
          raw: row,
        };
      }
    }

    return {
      id,
      raw: row,
      name,
      shopName,
      email,
      phone,
      role,
      accountStatus,
      rawStatus,
      createdAt,
      updatedAt,
      approvedAt,
      rejectedAt,
      rejectionReason,
      lastLoginAt,
      lastActiveAt,
      lastSyncAt,
      loginCount,
      dataUsageBytes,
      storageUsageBytes,
      isBlocked,
      isActive,
      subscription,
    };
  });

  // Sort newest users first when createdAt exists
  users.sort((a, b) => {
    const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return tb - ta;
  });

  const activities: NormalizedActivity[] = rawActivities
    .map((row, idx) => ({
      id: asString(pickFromRow(row, ['id', 'activity_id', 'log_id'])) || `act-${idx}`,
      userId: asString(pickFromRow(row, ['user_id', 'account_id', 'actor_id'])),
      action: asString(pickFromRow(row, ['action', 'event', 'event_type', 'activity_type', 'type'])) || 'Activity',
      description: asString(pickFromRow(row, ['description', 'details', 'message', 'summary'])),
      createdAt: asString(pickFromRow(row, ['created_at', 'timestamp', 'occurred_at', 'event_time'])),
      metadata: (typeof row.metadata === 'object' && row.metadata !== null
        ? row.metadata
        : null) as Record<string, unknown> | null,
      raw: row,
    }))
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    });

  const payments: NormalizedPayment[] = rawPayments.map((row, idx) => ({
    id: asString(pickFromRow(row, ['id', 'payment_id', 'invoice_id'])) || `pay-${idx}`,
    userId: asString(pickFromRow(row, ['user_id', 'account_id', 'customer_id'])),
    amount: asNumber(pickFromRow(row, ['amount', 'total', 'price'])),
    currency: asString(pickFromRow(row, ['currency'])) || 'USD',
    status: asString(pickFromRow(row, ['status', 'payment_status', 'state'])),
    method: asString(pickFromRow(row, ['payment_method', 'method', 'provider'])),
    createdAt: asString(pickFromRow(row, ['created_at', 'paid_at', 'payment_date'])),
    raw: row,
  }));

  const dbNotifications: NormalizedNotification[] = rawNotifs
    .map((row, idx) => ({
      id: asString(pickFromRow(row, ['id', 'notification_id'])) || `notif-${idx}`,
      title: asString(pickFromRow(row, ['title', 'subject', 'type'])) || 'Notification',
      message: asString(pickFromRow(row, ['message', 'body', 'description', 'content'])) || '',
      category: 'activity' as const,
      createdAt: asString(pickFromRow(row, ['created_at', 'timestamp'])) || new Date().toISOString(),
      read: asBool(pickFromRow(row, ['is_read', 'read', 'seen'])),
      userId: asString(pickFromRow(row, ['user_id', 'target_user_id'])),
      source: 'database' as const,
    }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const dbAuditLogs: AuditLogEntry[] = rawAuditLogs
    .map((row, idx) => ({
      id: asString(pickFromRow(row, ['id', 'log_id'])) || `audit-${idx}`,
      actorEmail: asString(pickFromRow(row, ['actor_email', 'admin_email', 'actor_id'])),
      targetUserId: asString(pickFromRow(row, ['target_user_id', 'user_id', 'subject_id'])),
      action: asString(pickFromRow(row, ['action', 'event'])) || 'Admin Action',
      details: asString(pickFromRow(row, ['details', 'notes', 'description', 'reason'])),
      createdAt: asString(pickFromRow(row, ['created_at', 'timestamp'])) || new Date().toISOString(),
      source: 'database' as const,
    }))
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    users,
    subscriptions,
    activities,
    payments,
    dbNotifications,
    dbAuditLogs,
    userContent,
    tableErrors,
    lastLoadedAt: new Date().toISOString(),
  };
}

export function subscribeToRealtimeChanges(
  creds: SupabaseCredentials,
  mapping: SchemaMapping,
  onChange: (table: string) => void
): () => void {
  const client = getSupabaseClient(creds);
  const tables = [
    mapping.usersTable,
    mapping.subscriptionsTable,
    mapping.activityTable,
    mapping.notificationsTable,
    mapping.auditLogsTable,
  ].filter(Boolean);

  if (tables.length === 0) return () => {};

  let channel: RealtimeChannel = client.channel('super-admin-realtime-sync');
  for (const table of Array.from(new Set(tables))) {
    channel = channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => onChange(table)
    );
  }
  channel.subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function updateMappedUserRecord(
  creds: SupabaseCredentials,
  mapping: SchemaMapping,
  userId: string,
  payload: Record<string, unknown>,
  rawRow?: Record<string, unknown>
): Promise<{ ok: boolean; error?: string; updatedRows?: number; rlsBlocked?: boolean }> {
  if (!mapping.usersTable) {
    return {
      ok: false,
      error: 'No users table is mapped yet.',
    };
  }
  if (Object.keys(payload).length === 0) {
    return {
      ok: false,
      error: 'No updatable status or approval columns found on this table.',
    };
  }

  const client = getSupabaseClient(creds);
  const idCandidates = Array.from(
    new Set(
      [mapping.userFields.id || 'id', 'id', 'user_id', 'uid'].filter(
        (col) => !rawRow || col in rawRow
      )
    )
  );
  if (idCandidates.length === 0) idCandidates.push(mapping.userFields.id || 'id');

  const tryUpdate = async (
    idCol: string,
    body: Record<string, unknown>
  ): Promise<{ ok: boolean; rows: number; error?: string }> => {
    const { data, error } = await client
      .from(mapping.usersTable)
      .update(body)
      .eq(idCol, userId)
      .select(idCol);
    if (error) {
      return { ok: false, rows: 0, error: error.message };
    }
    return { ok: true, rows: Array.isArray(data) ? data.length : 0 };
  };

  let lastError: string | undefined;

  // 1) Try full payload across candidate PK columns
  for (const idCol of idCandidates) {
    const attempt = await tryUpdate(idCol, payload);
    if (attempt.ok && attempt.rows > 0) {
      return { ok: true, updatedRows: attempt.rows };
    }
    if (attempt.error) {
      lastError = attempt.error;
    }
  }

  // 2) If a single column check constraint/enum failed (e.g., status expects 'active' instead of 'approved'),
  //    try updating fields one-by-one so valid columns persist cleanly.
  const idCol = idCandidates[0];
  let succeededCount = 0;
  for (const [key, val] of Object.entries(payload)) {
    const single = await tryUpdate(idCol, { [key]: val });
    if (single.ok && single.rows > 0) {
      succeededCount += 1;
      continue;
    }
    if (single.error && val === 'approved') {
      const alt = await tryUpdate(idCol, { [key]: 'active' });
      if (alt.ok && alt.rows > 0) {
        succeededCount += 1;
        continue;
      }
      if (alt.error) lastError = alt.error;
    } else if (single.error) {
      lastError = single.error;
    }
  }

  if (succeededCount > 0) {
    return { ok: true, updatedRows: succeededCount };
  }

  if (!lastError) {
    return {
      ok: false,
      rlsBlocked: true,
      error:
        'Supabase blocked updating this row (0 rows changed — RLS UPDATE policy may be restricting changes with the publishable key).',
    };
  }

  return { ok: false, error: lastError };
}

export async function updateOrCreateSubscription(
  creds: SupabaseCredentials,
  mapping: SchemaMapping,
  userId: string,
  existingSub: NormalizedSubscription | null,
  planType: string,
  status: string,
  startDate: string,
  endDate: string,
  paymentStatus?: string
): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient(creds);

  if (mapping.subscriptionsTable) {
    const subPayload: Record<string, unknown> = {
      user_id: userId,
      plan_type: planType,
      status,
      start_date: startDate,
      end_date: endDate,
    };
    if (paymentStatus) subPayload.payment_status = paymentStatus;

    if (existingSub && !existingSub.id.startsWith('embedded-')) {
      const { error } = await client
        .from(mapping.subscriptionsTable)
        .update(subPayload)
        .eq('id', existingSub.id);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }
    const { error } = await client.from(mapping.subscriptionsTable).insert(subPayload);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  // Fallback to mapped embedded columns on the user table
  const payload: Record<string, unknown> = {};
  if (mapping.userFields.subscriptionType) payload[mapping.userFields.subscriptionType] = planType;
  if (mapping.userFields.subscriptionStatus) payload[mapping.userFields.subscriptionStatus] = status;
  if (mapping.userFields.subscriptionStart) payload[mapping.userFields.subscriptionStart] = startDate;
  if (mapping.userFields.subscriptionEnd) payload[mapping.userFields.subscriptionEnd] = endDate;
  if (paymentStatus && mapping.userFields.paymentStatus) payload[mapping.userFields.paymentStatus] = paymentStatus;
  if (status === 'trial') {
    if (mapping.userFields.trialStart) payload[mapping.userFields.trialStart] = startDate;
    if (mapping.userFields.trialEnd) payload[mapping.userFields.trialEnd] = endDate;
  }

  if (Object.keys(payload).length === 0) {
    return {
      ok: false,
      error:
        'No subscriptions table or subscription columns are mapped yet.',
    };
  }
  return updateMappedUserRecord(creds, mapping, userId, payload);
}

export async function recordAdminAuditLog(
  creds: SupabaseCredentials,
  mapping: SchemaMapping,
  actorEmail: string | null,
  targetUserId: string | null,
  action: string,
  details: string
): Promise<boolean> {
  if (!mapping.auditLogsTable) return false;
  const client = getSupabaseClient(creds);
  const { error } = await client.from(mapping.auditLogsTable).insert({
    actor_email: actorEmail,
    target_user_id: targetUserId,
    action,
    details,
  });
  return !error;
}

export async function invokeAdminEdgeFunction(
  creds: SupabaseCredentials,
  functionName: string,
  body: Record<string, unknown>
): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  if (!functionName.trim()) {
    return { ok: false, error: 'Configure the Edge Function name in Admin Settings first.' };
  }
  const client = getSupabaseClient(creds);
  const { data, error } = await client.functions.invoke(functionName.trim(), { body });
  if (error) {
    return {
      ok: false,
      error: `${error.message} — Deploy the "${functionName}" Edge Function from the Schema Inspector templates to enable server-side privileged actions.`,
    };
  }
  return { ok: true, data };
}

export async function syncAuthUsersViaRpc(
  creds: SupabaseCredentials
): Promise<{ ok: boolean; syncedCount?: number; error?: string }> {
  const client = getSupabaseClient(creds);
  const { data, error } = await client.rpc('admin_sync_auth_users');
  if (error) {
    return { ok: false, error: error.message };
  }
  return { ok: true, syncedCount: typeof data === 'number' ? data : 0 };
}

