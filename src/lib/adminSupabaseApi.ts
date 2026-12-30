export interface ServerAuthUserRecord {
  id: string;
  email: string | null;
  phone: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  banned_until: string | null;
  user_metadata: Record<string, unknown>;
}

export interface ServerSupabaseStatus {
  serverAdminEnabled: boolean;
  hasUrl: boolean;
  hasServiceKey: boolean;
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchServerSupabaseStatus(adminToken: string): Promise<ServerSupabaseStatus> {
  try {
    const res = await fetch('/api/admin/supabase/status', {
      method: 'GET',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
    });
    const data = await parseJsonSafe<ServerSupabaseStatus & { ok?: boolean }>(res);
    if (!res.ok || !data) {
      return { serverAdminEnabled: false, hasUrl: false, hasServiceKey: false };
    }
    return {
      serverAdminEnabled: Boolean(data.serverAdminEnabled),
      hasUrl: Boolean(data.hasUrl),
      hasServiceKey: Boolean(data.hasServiceKey),
    };
  } catch {
    return { serverAdminEnabled: false, hasUrl: false, hasServiceKey: false };
  }
}

export async function fetchServerAuthUsers(
  adminToken: string
): Promise<{ ok: boolean; users: ServerAuthUserRecord[]; needsServiceKey?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/auth-users', {
      method: 'POST',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
    });
    const data = await parseJsonSafe<{
      ok?: boolean;
      users?: ServerAuthUserRecord[];
      needsServiceKey?: boolean;
      error?: string;
    }>(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        users: [],
        needsServiceKey: Boolean(data?.needsServiceKey),
        error: data?.error,
      };
    }
    return { ok: true, users: Array.isArray(data.users) ? data.users : [] };
  } catch {
    return { ok: false, users: [] };
  }
}

export async function updateUserViaServerAdmin(
  adminToken: string,
  params: {
    table: string;
    userId: string;
    idCandidates: string[];
    payload: Record<string, unknown>;
    authMetadataPatch?: Record<string, unknown>;
  }
): Promise<{ ok: boolean; updatedRows?: number; authUpdated?: boolean; needsServiceKey?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/update-user', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<{
      ok?: boolean;
      updatedRows?: number;
      authUpdated?: boolean;
      needsServiceKey?: boolean;
      error?: string;
    }>(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        needsServiceKey: Boolean(data?.needsServiceKey),
        error: data?.error,
      };
    }
    return { ok: true, updatedRows: data.updatedRows, authUpdated: data.authUpdated };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function upsertSubscriptionViaServerAdmin(
  adminToken: string,
  params: {
    table: string;
    existingId?: string;
    payload: Record<string, unknown>;
  }
): Promise<{ ok: boolean; needsServiceKey?: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/upsert-subscription', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<{
      ok?: boolean;
      needsServiceKey?: boolean;
      error?: string;
    }>(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        needsServiceKey: Boolean(data?.needsServiceKey),
        error: data?.error,
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function fetchServerDashboardSnapshot(
  adminToken: string
): Promise<
  | ({ ok: true } & import('../types/admin').LoadedAdminData)
  | { ok: false; needsServiceKey?: boolean; error?: string }
> {
  try {
    const res = await fetch('/api/admin/supabase/dashboard-snapshot', {
      method: 'GET',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
    });
    const data = await parseJsonSafe<
      ({ ok?: boolean; needsServiceKey?: boolean; error?: string } & Partial<import('../types/admin').LoadedAdminData>)
    >(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        needsServiceKey: Boolean(data?.needsServiceKey),
        error: data?.error || 'Unable to load unified dashboard snapshot.',
      };
    }
    return {
      ok: true,
      users: Array.isArray(data.users) ? data.users : [],
      subscriptions: Array.isArray(data.subscriptions) ? data.subscriptions : [],
      activities: Array.isArray(data.activities) ? data.activities : [],
      payments: Array.isArray(data.payments) ? data.payments : [],
      dbNotifications: Array.isArray(data.dbNotifications) ? data.dbNotifications : [],
      dbAuditLogs: Array.isArray(data.dbAuditLogs) ? data.dbAuditLogs : [],
      userContent: data.userContent || {},
      tableErrors: data.tableErrors || {},
      lastLoadedAt: data.lastLoadedAt || new Date().toISOString(),
    };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function syncApprovalViaServerAdmin(
  adminToken: string,
  params: {
    userId: string;
    businessId?: string | null;
    action: 'approve' | 'reject' | 'recheck' | 'cancel' | 'block' | 'unblock';
    mode?: 'trial' | 'paid' | 'none';
    planType?: string;
    durationDays?: number;
    paymentStatus?: string;
    reason?: string;
  }
): Promise<{
  ok: boolean;
  needsServiceKey?: boolean;
  updated?: { profile: boolean; business: boolean; subscription: boolean; auth: boolean };
  warnings?: string[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/supabase/sync-approval', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<{
      ok?: boolean;
      needsServiceKey?: boolean;
      updated?: { profile: boolean; business: boolean; subscription: boolean; auth: boolean };
      warnings?: string[];
      error?: string;
    }>(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        needsServiceKey: Boolean(data?.needsServiceKey),
        error: data?.error || 'Unable to sync status across tables.',
      };
    }
    return { ok: true, updated: data.updated, warnings: data.warnings };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export interface ServerAppSettings {
  id: number;
  app_name: string | null;
  app_tagline: string | null;
  subscription_price: number | null;
  subscription_duration_months: number | null;
  bkash_number: string | null;
  nagad_number: string | null;
  rocket_number: string | null;
  payment_instructions: string | null;
  notifications_enabled: boolean | null;
  apk_download_url: string | null;
  apk_release_notes: string | null;
  updated_at?: string | null;
}

export interface ServerPaymentRequestRow {
  id: string;
  business_id?: string | null;
  user_id?: string | null;
  request_type?: string | null;
  method?: string | null;
  payment_method?: string | null;
  sender_phone?: string | null;
  sender_number?: string | null;
  trx_id?: string | null;
  transaction_id?: string | null;
  amount?: number | null;
  status?: string | null;
  rejection_reason?: string | null;
  created_at?: string | null;
}

export async function setPasswordViaServerAdmin(
  adminToken: string,
  userId: string,
  newPassword: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/set-password', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify({ userId, newPassword }),
    });
    const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Unable to set password.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function generateResetLinkViaServerAdmin(
  adminToken: string,
  userId: string,
  email: string
): Promise<{ ok: boolean; actionLink?: string | null; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/send-reset-link', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify({ userId, email }),
    });
    const data = await parseJsonSafe<{ ok?: boolean; actionLink?: string | null; error?: string }>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Unable to generate reset link.' };
    }
    return { ok: true, actionLink: data.actionLink || null };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function markNotificationsReadViaServerAdmin(
  adminToken: string,
  params: { id?: string; markAll?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/mark-notifications-read', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
    return { ok: Boolean(res.ok && data?.ok), error: data?.error };
  } catch {
    return { ok: false };
  }
}

export async function fetchAppSettingsViaServerAdmin(
  adminToken: string
): Promise<{
  ok: boolean;
  settings: ServerAppSettings | null;
  subscriptionRequests: ServerPaymentRequestRow[];
  paymentRequests: ServerPaymentRequestRow[];
  error?: string;
}> {
  try {
    const res = await fetch('/api/admin/supabase/app-settings', {
      method: 'GET',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
    });
    const data = await parseJsonSafe<{
      ok?: boolean;
      settings?: ServerAppSettings | null;
      subscriptionRequests?: ServerPaymentRequestRow[];
      paymentRequests?: ServerPaymentRequestRow[];
      error?: string;
    }>(res);
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        settings: null,
        subscriptionRequests: [],
        paymentRequests: [],
        error: data?.error,
      };
    }
    return {
      ok: true,
      settings: data.settings || null,
      subscriptionRequests: Array.isArray(data.subscriptionRequests) ? data.subscriptionRequests : [],
      paymentRequests: Array.isArray(data.paymentRequests) ? data.paymentRequests : [],
    };
  } catch {
    return { ok: false, settings: null, subscriptionRequests: [], paymentRequests: [] };
  }
}

export async function saveAppSettingsViaServerAdmin(
  adminToken: string,
  payload: Partial<ServerAppSettings>
): Promise<{ ok: boolean; settings?: ServerAppSettings | null; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/app-settings', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const data = await parseJsonSafe<{
      ok?: boolean;
      settings?: ServerAppSettings | null;
      error?: string;
    }>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Unable to save app settings.' };
    }
    return { ok: true, settings: data.settings || null };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function sendNotificationViaServerAdmin(
  adminToken: string,
  params: {
    title: string;
    message: string;
    type?: string;
    targetUserId?: string;
    targetBusinessId?: string | null;
  }
): Promise<{ ok: boolean; sentCount?: number; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/send-notification', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<{ ok?: boolean; sentCount?: number; error?: string }>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Unable to send notification.' };
    }
    return { ok: true, sentCount: data.sentCount ?? 0 };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function reviewPaymentRequestViaServerAdmin(
  adminToken: string,
  params: {
    table: 'subscription_requests' | 'payment_requests';
    requestId: string;
    decision: 'approved' | 'rejected';
    reason?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch('/api/admin/supabase/review-payment-request', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<{ ok?: boolean; error?: string }>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Unable to review request.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export interface MobileCatalogApiResponse {
  ok: boolean;
  brands?: import('../types/admin').MobileBrandCatalogItem[];
  syncedToSupabase?: boolean;
  supabaseTableFound?: boolean;
  publicJsonUrl?: string | null;
  error?: string;
}

export async function fetchMobileCatalogViaServerAdmin(
  adminToken: string
): Promise<MobileCatalogApiResponse> {
  try {
    const res = await fetch('/api/admin/mobile-catalog', {
      method: 'GET',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
    });
    const data = await parseJsonSafe<MobileCatalogApiResponse>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Failed to load mobile catalog.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function createMobileBrandViaServerAdmin(
  adminToken: string,
  params: { name: string; models?: string[] }
): Promise<MobileCatalogApiResponse> {
  try {
    const res = await fetch('/api/admin/mobile-catalog/brand', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<MobileCatalogApiResponse>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Failed to add brand.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function updateMobileBrandViaServerAdmin(
  adminToken: string,
  brandId: string,
  params: { name?: string; isActive?: boolean; models?: string[] }
): Promise<MobileCatalogApiResponse> {
  try {
    const res = await fetch(`/api/admin/mobile-catalog/brand/${encodeURIComponent(brandId)}`, {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
      body: JSON.stringify(params),
    });
    const data = await parseJsonSafe<MobileCatalogApiResponse>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Failed to update brand.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function deleteMobileBrandViaServerAdmin(
  adminToken: string,
  brandId: string
): Promise<MobileCatalogApiResponse> {
  try {
    const res = await fetch(`/api/admin/mobile-catalog/brand/${encodeURIComponent(brandId)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        Accept: 'application/json',
      },
    });
    const data = await parseJsonSafe<MobileCatalogApiResponse>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Failed to delete brand.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function addMobileModelsViaServerAdmin(
  adminToken: string,
  brandId: string,
  models: string[]
): Promise<MobileCatalogApiResponse> {
  try {
    const res = await fetch(
      `/api/admin/mobile-catalog/brand/${encodeURIComponent(brandId)}/models`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          Accept: 'application/json',
        },
        body: JSON.stringify({ models }),
      }
    );
    const data = await parseJsonSafe<MobileCatalogApiResponse>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Failed to add models.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}

export async function deleteMobileModelViaServerAdmin(
  adminToken: string,
  brandId: string,
  model: string
): Promise<MobileCatalogApiResponse> {
  try {
    const res = await fetch(
      `/api/admin/mobile-catalog/brand/${encodeURIComponent(brandId)}/models`,
      {
        method: 'DELETE',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          Accept: 'application/json',
        },
        body: JSON.stringify({ model }),
      }
    );
    const data = await parseJsonSafe<MobileCatalogApiResponse>(res);
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error || 'Failed to remove model.' };
    }
    return data;
  } catch {
    return { ok: false, error: 'Unable to reach server admin API.' };
  }
}



