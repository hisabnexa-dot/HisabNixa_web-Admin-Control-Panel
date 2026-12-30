export interface AdminUserProfile {
  name: string;
  email: string;
  role: 'super_admin';
}

export interface AdminAuthStatus {
  initialized: boolean;
  envManaged: boolean;
  adminEmailHint: string | null;
}

export interface AdminAuthResult {
  ok: boolean;
  token?: string;
  admin?: AdminUserProfile;
  error?: string;
}

async function parseJsonSafe<T>(res: Response): Promise<T | null> {
  try {
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus> {
  const res = await fetch('/api/admin/auth/status', {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonSafe<AdminAuthStatus & { ok?: boolean }>(res);
  if (!res.ok || !data) {
    throw new Error('Unable to reach the admin authentication server.');
  }
  return {
    initialized: Boolean(data.initialized),
    envManaged: Boolean(data.envManaged),
    adminEmailHint: data.adminEmailHint || null,
  };
}

export async function restoreAdminSession(): Promise<AdminAuthResult> {
  try {
    const res = await fetch('/api/admin/auth/me', {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
    });
    const data = await parseJsonSafe<AdminAuthResult>(res);
    if (!res.ok || !data?.ok || !data.admin) {
      return { ok: false };
    }
    return { ok: true, token: data.token, admin: data.admin };
  } catch {
    return { ok: false };
  }
}

export async function setupFirstAdmin(
  name: string,
  email: string,
  password: string
): Promise<AdminAuthResult> {
  const res = await fetch('/api/admin/auth/setup', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ name, email, password }),
  });
  const data = await parseJsonSafe<AdminAuthResult>(res);
  if (!res.ok || !data?.ok || !data.token || !data.admin) {
    return { ok: false, error: data?.error || 'Could not complete first-time admin setup.' };
  }
  return { ok: true, token: data.token, admin: data.admin };
}

export async function loginAdmin(email: string, password: string): Promise<AdminAuthResult> {
  const res = await fetch('/api/admin/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await parseJsonSafe<AdminAuthResult>(res);
  if (!res.ok || !data?.ok || !data.token || !data.admin) {
    return { ok: false, error: data?.error || 'Invalid email or password.' };
  }
  return { ok: true, token: data.token, admin: data.admin };
}

export async function logoutAdmin(token: string): Promise<void> {
  try {
    await fetch('/api/admin/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    });
  } catch {
    // Ignore network error during sign-out
  }
}

export async function changeAdminCredentials(
  token: string,
  payload: {
    currentPassword: string;
    newName?: string;
    newEmail?: string;
    newPassword?: string;
  }
): Promise<AdminAuthResult> {
  const res = await fetch('/api/admin/auth/change-credentials', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonSafe<AdminAuthResult>(res);
  if (!res.ok || !data?.ok || !data.token || !data.admin) {
    return { ok: false, error: data?.error || 'Could not update admin credentials.' };
  }
  return { ok: true, token: data.token, admin: data.admin };
}
