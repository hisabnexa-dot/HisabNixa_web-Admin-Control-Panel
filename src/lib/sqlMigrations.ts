import type { SchemaMapping } from '../types/admin';

function sanitizeIdent(value: string, fallback: string): string {
  const cleaned = value.trim().replace(/[^a-zA-Z0-9_]/g, '');
  return cleaned || fallback;
}

function escapeSqlLiteral(value: string): string {
  return value.replace(/'/g, "''");
}

export function generateSafeMigrationSql(
  mapping: SchemaMapping,
  adminEmail?: string | null
): string {
  const usersTable = sanitizeIdent(mapping.usersTable || 'profiles', 'profiles');
  const idCol = sanitizeIdent(mapping.userFields.id || 'id', 'id');
  const safeEmail = adminEmail ? escapeSqlLiteral(adminEmail.trim().toLowerCase()) : '';
  const adminEmailClause = safeEmail
    ? `\n  if lower(coalesce(auth.jwt() ->> 'email', '')) = '${safeEmail}' then\n    return true;\n  end if;\n`
    : '';

  return `-- =====================================================================
-- Hisabnexa (হিসাব নিকাশ) Shared Web + Mobile App Admin Setup SQL
-- Run ONCE in Supabase Dashboard -> SQL Editor, then click "Reconnect".
-- Safe & non-destructive: NEVER deletes or drops your existing data.
-- Security: NEVER stores plaintext passwords in public tables.
-- =====================================================================

-- 1. Create profiles / users table if missing
create table if not exists public.${usersTable} (
  ${idCol} uuid primary key default gen_random_uuid(),
  full_name text,
  shop_name text,
  email text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Safely add shared admin tracking columns (preserves all existing rows)
alter table if exists public.${usersTable}
  add column if not exists full_name text,
  add column if not exists shop_name text,
  add column if not exists email text,
  add column if not exists phone text,
  add column if not exists account_status text default 'pending',
  add column if not exists role text default 'user',
  add column if not exists approved_at timestamptz,
  add column if not exists rejected_at timestamptz,
  add column if not exists recheck_note text,
  add column if not exists rejection_reason text,
  add column if not exists is_blocked boolean default false,
  add column if not exists is_active boolean default true,
  add column if not exists last_login_at timestamptz,
  add column if not exists last_active_at timestamptz,
  add column if not exists last_sync_at timestamptz,
  add column if not exists login_count integer default 0,
  add column if not exists subscription_type text,
  add column if not exists subscription_status text,
  add column if not exists subscription_start timestamptz,
  add column if not exists subscription_end timestamptz,
  add column if not exists data_usage_bytes bigint default 0,
  add column if not exists storage_usage_bytes bigint default 0;

-- Helpful comment documenting allowed account_status values used by BOTH App & Web Admin
comment on column public.${usersTable}.account_status is
  'Allowed values: pending | approved | recheck | rejected | cancelled | blocked';

-- 3. Subscriptions table (shared by Mobile App Admin & Web Admin)
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  plan_type text not null default '7 Days Trial',
  status text not null default 'trial',
  payment_status text not null default 'paid',
  amount numeric(12, 2),
  currency text default 'BDT',
  start_date timestamptz not null default now(),
  end_date timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Admin notifications table (auto-receives alert when a new user registers from the app)
create table if not exists public.admin_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  category text default 'approval',
  user_id text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

-- 5. Admin audit log table (tracks approvals, rechecks, renewals, blocks from App & Web)
create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_email text,
  target_user_id text,
  action text not null,
  details text,
  created_at timestamptz not null default now()
);

-- 6. Enable Row Level Security (RLS)
alter table if exists public.${usersTable} enable row level security;
alter table if exists public.subscriptions enable row level security;
alter table if exists public.admin_notifications enable row level security;
alter table if exists public.admin_audit_logs enable row level security;

-- 7. Grants for authenticated API access (strictly scoped by RLS policies below)
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.${usersTable} to authenticated;
grant select, insert, update, delete on table public.subscriptions to authenticated;
grant select, insert, update, delete on table public.admin_notifications to authenticated;
grant select, insert, update, delete on table public.admin_audit_logs to authenticated;

-- 8. Shared Admin check helper (works identically in Mobile App Admin & Web Admin)
create or replace function public.is_super_admin()
returns boolean
language plpgsql
security definer
stable
set search_path = public
as $$
begin${adminEmailClause}
  return exists (
    select 1
    from public.${usersTable}
    where ${idCol}::text = auth.uid()::text
      and lower(coalesce(role, '')) in ('admin', 'super_admin', 'superadmin')
  );
end;
$$;

-- 9. Shared RLS Policies (SELECT / INSERT / UPDATE / DELETE)
drop policy if exists "Admins full access users" on public.${usersTable};
create policy "Admins full access users"
  on public.${usersTable} for all
  to authenticated
  using (public.is_super_admin() or ${idCol}::text = auth.uid()::text)
  with check (public.is_super_admin() or ${idCol}::text = auth.uid()::text);

drop policy if exists "Admins full access subscriptions" on public.subscriptions;
create policy "Admins full access subscriptions"
  on public.subscriptions for all
  to authenticated
  using (public.is_super_admin() or user_id::text = auth.uid()::text)
  with check (public.is_super_admin());

drop policy if exists "Admins full access notifications" on public.admin_notifications;
create policy "Admins full access notifications"
  on public.admin_notifications for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "Admins full access audit logs" on public.admin_audit_logs;
create policy "Admins full access audit logs"
  on public.admin_audit_logs for all
  to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- 10. Auto-add new Mobile App signups into '${usersTable}' as 'pending' + notify Admin
create or replace function public.handle_new_app_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_shop text;
  v_phone text;
begin
  v_name := coalesce(
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    split_part(coalesce(new.email, 'user'), '@', 1)
  );
  v_shop := coalesce(
    new.raw_user_meta_data ->> 'shop_name',
    new.raw_user_meta_data ->> 'business_name',
    new.raw_user_meta_data ->> 'store_name'
  );
  v_phone := coalesce(new.phone, new.raw_user_meta_data ->> 'phone');

  insert into public.${usersTable} (
    ${idCol},
    full_name,
    shop_name,
    email,
    phone,
    account_status,
    role,
    is_active,
    created_at,
    updated_at
  )
  values (
    new.id,
    v_name,
    v_shop,
    new.email,
    v_phone,
    'pending',
    'user',
    false,
    coalesce(new.created_at, now()),
    now()
  )
  on conflict (${idCol}) do update set
    email = coalesce(public.${usersTable}.email, excluded.email),
    phone = coalesce(public.${usersTable}.phone, excluded.phone),
    shop_name = coalesce(public.${usersTable}.shop_name, excluded.shop_name),
    updated_at = now();

  insert into public.admin_notifications (title, message, category, user_id)
  values (
    'নতুন অ্যাকাউন্ট পেন্ডিং',
    coalesce(v_name, 'New user') ||
      case when v_shop is not null and v_shop <> '' then ' (' || v_shop || ')' else '' end ||
      ' অনুমোদনের অপেক্ষায় আছেন।',
    'approval',
    new.id::text
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_hisabnexa on auth.users;
create trigger on_auth_user_created_hisabnexa
  after insert on auth.users
  for each row execute function public.handle_new_app_user();

-- 11. Sync existing auth.users metadata into public.${usersTable} (admin-only RPC)
create or replace function public.admin_sync_auth_users()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  synced_count integer := 0;
begin
  if not public.is_super_admin() then
    raise exception 'Forbidden: admin access required';
  end if;

  insert into public.${usersTable} (
    ${idCol},
    email,
    phone,
    full_name,
    shop_name,
    last_login_at,
    created_at,
    updated_at
  )
  select
    u.id,
    u.email,
    coalesce(u.phone, u.raw_user_meta_data ->> 'phone'),
    coalesce(
      u.raw_user_meta_data ->> 'full_name',
      u.raw_user_meta_data ->> 'name',
      split_part(coalesce(u.email, 'user'), '@', 1)
    ),
    coalesce(
      u.raw_user_meta_data ->> 'shop_name',
      u.raw_user_meta_data ->> 'business_name',
      u.raw_user_meta_data ->> 'store_name'
    ),
    u.last_sign_in_at,
    coalesce(u.created_at, now()),
    now()
  from auth.users u
  on conflict (${idCol}) do update set
    email = coalesce(public.${usersTable}.email, excluded.email),
    phone = coalesce(public.${usersTable}.phone, excluded.phone),
    shop_name = coalesce(public.${usersTable}.shop_name, excluded.shop_name),
    last_login_at = greatest(public.${usersTable}.last_login_at, excluded.last_login_at),
    updated_at = now();

  get diagnostics synced_count = row_count;
  return synced_count;
end;
$$;

grant execute on function public.admin_sync_auth_users() to authenticated;

${
  safeEmail
    ? `-- 12. Ensure your existing admin email has super_admin role
update public.${usersTable}
set role = 'super_admin', account_status = 'approved', is_active = true
where lower(coalesce(email, '')) = '${safeEmail}';
`
    : `-- 12. Replace with your existing admin email to grant super_admin role:
-- update public.${usersTable}
-- set role = 'super_admin', account_status = 'approved', is_active = true
-- where lower(coalesce(email, '')) = 'you@example.com';
`
}
-- 13. Refresh PostgREST schema cache so Reconnect detects everything immediately
notify pgrst, 'reload schema';
`;
}

export function generateEdgeFunctionTemplate(functionName: string): string {
  return `// Supabase Edge Function: supabase/functions/${functionName}/index.ts
// Deploy with: supabase functions deploy ${functionName}
// Requires server-side secrets configured in Supabase (never in the browser):
//   SUPABASE_URL
//   SUPABASE_SERVICE_ROLE_KEY

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigin = Deno.env.get("ADMIN_ORIGIN") ?? "";
const corsHeaders = {
  "Access-Control-Allow-Origin": allowedOrigin,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Vary": "Origin",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const { data: callerProfile } = await adminClient
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    const callerRole = String(callerProfile?.role ?? "").toLowerCase();
    if (!["admin", "super_admin", "superadmin"].includes(callerRole)) {
      return new Response(JSON.stringify({ error: "Forbidden: admin role required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    // Handle action safely inside Edge Function:
    // - set-password: adminClient.auth.admin.updateUserById(body.userId, { password: body.newPassword })
    // - reset-password: adminClient.auth.admin.generateLink({ type: "recovery", email: body.email })
    // - toggle-ban: adminClient.auth.admin.updateUserById(body.userId, { ban_duration: body.blocked ? "876000h" : "none" })

    return new Response(JSON.stringify({ ok: true, action: "${functionName}", received: Boolean(body?.userId) }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
`;
}

export function generateSchemaDiscoverySql(): string {
  return `-- Read-only query to inspect existing public tables and columns
select
  t.table_name,
  c.column_name,
  c.data_type,
  c.is_nullable
from information_schema.tables t
join information_schema.columns c
  on t.table_name = c.table_name and t.table_schema = c.table_schema
where t.table_schema = 'public'
  and t.table_type = 'BASE TABLE'
order by t.table_name, c.ordinal_position;
`;
}
