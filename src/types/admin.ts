export type NavSectionId =
  | 'dashboard'
  | 'all-users'
  | 'new-requests'
  | 'pending-approvals'
  | 'approved-accounts'
  | 'recheck-accounts'
  | 'rejected-accounts'
  | 'cancelled-accounts'
  | 'active-users'
  | 'trial-users'
  | 'subscriptions'
  | 'expiring-subscriptions'
  | 'expired-accounts'
  | 'blocked-users'
  | 'activity-analytics'
  | 'data-usage'
  | 'notifications'
  | 'app-control'
  | 'mobile-catalog'
  | 'reports'
  | 'settings';

export type AccountStatus =
  | 'pending'
  | 'approved'
  | 'recheck'
  | 'rejected'
  | 'cancelled'
  | 'blocked'
  | 'suspended'
  | 'deactivated'
  | 'unknown';

export type SubscriptionStatus =
  | 'trial'
  | 'active'
  | 'expiring'
  | 'expired'
  | 'suspended'
  | 'cancelled'
  | 'none';

export interface SupabaseCredentials {
  url: string;
  publishableKey: string;
}

export interface DiscoveredColumn {
  name: string;
  type: string;
  format?: string;
  required: boolean;
  isPrimaryKey: boolean;
  description?: string;
  enumValues?: string[];
  foreignKey?: {
    table: string;
    column: string;
  };
}

export interface DiscoveredTable {
  name: string;
  schema: string;
  columns: DiscoveredColumn[];
  primaryKey: string | null;
  rowCount: number | null;
  readable: boolean;
  readError?: string;
  detectedRole: TableRole;
  sampleKeys: string[];
}

export type TableRole =
  | 'users'
  | 'subscriptions'
  | 'activity'
  | 'notifications'
  | 'payments'
  | 'audit_logs'
  | 'settings'
  | 'other';

export interface UserFieldMap {
  id: string;
  name: string;
  shopName: string;
  email: string;
  phone: string;
  status: string;
  role: string;
  createdAt: string;
  updatedAt: string;
  approvedAt: string;
  rejectedAt: string;
  rejectionReason: string;
  lastLoginAt: string;
  lastActiveAt: string;
  lastSyncAt: string;
  loginCount: string;
  dataUsageBytes: string;
  storageUsageBytes: string;
  subscriptionType: string;
  subscriptionStatus: string;
  subscriptionStart: string;
  subscriptionEnd: string;
  trialStart: string;
  trialEnd: string;
  paymentStatus: string;
  isBlocked: string;
  isActive: string;
}

export interface SchemaMapping {
  usersTable: string;
  subscriptionsTable: string;
  activityTable: string;
  notificationsTable: string;
  paymentsTable: string;
  auditLogsTable: string;
  settingsTable: string;
  userFields: Partial<UserFieldMap>;
}

export interface SchemaInspectionResult {
  connectedAt: string;
  projectUrl: string;
  tables: DiscoveredTable[];
  openApiAvailable: boolean;
  warning?: string;
  suggestedMapping: SchemaMapping;
  missingRecommendations: string[];
}

export interface NormalizedUser {
  id: string;
  raw: Record<string, unknown>;
  name: string;
  shopName: string | null;
  email: string | null;
  phone: string | null;
  role: string | null;
  accountStatus: AccountStatus;
  rawStatus: string | null;
  createdAt: string | null;
  updatedAt: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  rejectionReason: string | null;
  lastLoginAt: string | null;
  lastActiveAt: string | null;
  lastSyncAt: string | null;
  loginCount: number | null;
  dataUsageBytes: number | null;
  storageUsageBytes: number | null;
  isBlocked: boolean;
  isActive: boolean;
  isSuspended?: boolean;
  businessId?: string | null;
  businessStatus?: string | null;
  address?: string | null;
  systemRole?: string | null;
  approvalSource?: 'profile' | 'business' | 'subscription' | 'both' | null;
  subscription: NormalizedSubscription | null;
}

export interface NormalizedSubscription {
  id: string;
  userId: string | null;
  planType: string;
  status: SubscriptionStatus;
  rawStatus: string | null;
  startDate: string | null;
  endDate: string | null;
  isTrial: boolean;
  paymentStatus: string | null;
  amount: number | null;
  currency: string | null;
  remainingDays: number | null;
  progressPercent: number;
  raw: Record<string, unknown>;
}

export interface NormalizedActivity {
  id: string;
  userId: string | null;
  action: string;
  description: string | null;
  createdAt: string | null;
  metadata: Record<string, unknown> | null;
  raw: Record<string, unknown>;
}

export interface NormalizedPayment {
  id: string;
  userId: string | null;
  amount: number | null;
  currency: string | null;
  status: string | null;
  method: string | null;
  createdAt: string | null;
  raw: Record<string, unknown>;
}

export interface NormalizedNotification {
  id: string;
  title: string;
  message: string;
  category:
    | 'registration'
    | 'approval'
    | 'rejection'
    | 'trial'
    | 'subscription'
    | 'blocked'
    | 'activity';
  createdAt: string;
  read: boolean;
  userId?: string | null;
  source: 'database' | 'derived';
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string | null;
  targetUserId: string | null;
  action: string;
  details: string | null;
  createdAt: string;
  source: 'database' | 'session';
}

export type AppLanguage = 'bn' | 'en';

export interface AdminPreferences {
  language: AppLanguage;
  defaultTrialDays: number;
  defaultSubscriptionDays: number;
  requireApprovalForNewUsers: boolean;
  expiringAlertDays: number;
  notifyOnNewRegistration: boolean;
  notifyOnExpiringSoon: boolean;
  notifyOnBlockedUser: boolean;
  edgeFunctionSetPassword: string;
  edgeFunctionResetPassword: string;
  edgeFunctionBlockUser: string;
}

export interface DashboardMetrics {
  totalUsers: number;
  activeUsers: number;
  pendingAccounts: number;
  approvedAccounts: number;
  recheckAccounts: number;
  rejectedAccounts: number;
  cancelledAccounts: number;
  blockedAccounts: number;
  trialUsers: number;
  paidSubscriptions: number;
  expiringSoon: number;
  expiredSubscriptions: number;
  newRegistrationsToday: number;
  totalDataUsageBytes: number | null;
  totalStorageUsageBytes: number | null;
}

export interface ConfirmDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  variant: 'primary' | 'danger';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  onConfirm: (reason?: string) => Promise<void> | void;
}

export interface SoldProductLine {
  id: string;
  productName: string;
  color: string | null;
  imei: string | null;
  quantity: number | null;
  unitPrice: number | null;
  totalPrice: number | null;
}

export interface UserContentItem {
  id: string;
  tableName: string;
  category: 'product' | 'accounting' | 'other';
  title: string;
  subtitle: string | null;
  amount: number | null;
  createdAt: string | null;
  color?: string | null;
  imei?: string | null;
  soldItems?: SoldProductLine[];
  raw: Record<string, unknown>;
}

export interface UserTableUsage {
  tableName: string;
  category: 'product' | 'accounting' | 'other';
  rowCount: number;
  bytes: number;
}

export interface UserContentSummary {
  totalRows: number;
  totalBytes: number;
  productCount: number;
  accountingCount: number;
  salesCount?: number;
  salesTotalAmount?: number;
  purchasesCount?: number;
  customersCount?: number;
  suppliersCount?: number;
  expensesCount?: number;
  incomeCount?: number;
  cashEntriesCount?: number;
  invoicesCount?: number;
  stockMovementsCount?: number;
  inventoryCount?: number;
  products: UserContentItem[];
  sales?: UserContentItem[];
  accountingEntries: UserContentItem[];
  tables: UserTableUsage[];
}

export interface LoadedAdminData {
  users: NormalizedUser[];
  subscriptions: NormalizedSubscription[];
  activities: NormalizedActivity[];
  payments: NormalizedPayment[];
  dbNotifications: NormalizedNotification[];
  dbAuditLogs: AuditLogEntry[];
  userContent: Record<string, UserContentSummary>;
  tableErrors: Record<string, string>;
  lastLoadedAt: string;
}

export interface MobileBrandCatalogItem {
  id: string;
  name: string;
  category: 'mobile';
  models: string[];
  isActive: boolean;
  updatedAt: string;
}
