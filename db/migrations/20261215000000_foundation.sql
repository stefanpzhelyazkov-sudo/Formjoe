-- FormJoe v2 — foundation schema (multi-tenant).
--
-- Access model
--  * Tenant staff (owner / manager / sales) read and write their tenant's rows
--    through RLS, keyed on tenant_members.
--  * The public (clients on a link or an embed), the public REST API and the
--    MCP server NEVER touch tables directly: they go through edge functions
--    that use the service role and enforce tenant slug + inquiry token / API key.
--  * Money: *_price columns are jsonb Price objects {amount (cents), vatRate, includesVat};
--    client-facing text is jsonb Localized {en, bg}. Shapes mirror
--    supabase/functions/_shared/domain/types.ts — that file is the contract.

create extension if not exists pgcrypto with schema extensions;
set search_path = public, extensions;

-- ───────────────────────── helpers ─────────────────────────

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.is_valid_price(p jsonb) returns boolean
language sql immutable as $$
  select p is null or (
    jsonb_typeof(p->'amount') = 'number'
    and (p->>'amount')::numeric = floor((p->>'amount')::numeric)
    and jsonb_typeof(p->'vatRate') = 'number'
    and jsonb_typeof(p->'includesVat') = 'boolean'
  )
$$;

-- ───────────────────────── tenants & membership ─────────────────────────

create table public.tenants (
  id text primary key default gen_random_uuid()::text,
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  name text not null,
  currency text not null default 'EUR',
  locales text[] not null default array['en','bg'],
  default_locale text not null default 'en',
  timezone text not null default 'Europe/Sofia',
  vat jsonb not null default '{"standard": 20, "accommodation": 9}',
  branding jsonb not null default '{}',
  -- Embed: which origins may frame the public flow (CSP frame-ancestors).
  embed_origins text[] not null default '{}',
  -- Where new inquiries / submitted offers are notified.
  notify_emails text[] not null default '{}',
  kitchen_emails text[] not null default '{}',
  ops_emails text[] not null default '{}',
  plan text not null default 'trial',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create type public.member_role as enum ('owner', 'manager', 'sales');

create table public.tenant_members (
  tenant_id text not null references public.tenants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'sales',
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
create index on public.tenant_members (user_id);

-- SECURITY DEFINER so RLS policies can call them without recursive RLS on tenant_members.
create or replace function public.is_member(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tenant_members where tenant_id = t and user_id = auth.uid())
$$;

create or replace function public.has_role(t text, roles public.member_role[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from tenant_members where tenant_id = t and user_id = auth.uid() and role = any(roles))
$$;

create table public.tenant_invites (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  email text not null,
  role public.member_role not null default 'sales',
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  invited_by uuid references auth.users(id),
  accepted_at timestamptz,
  expires_at timestamptz not null default now() + interval '14 days',
  created_at timestamptz not null default now()
);

-- API keys for the public REST API and the MCP server. Only a SHA-256 hash is stored.
create table public.api_keys (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name text not null,
  prefix text not null,            -- first chars shown in the UI, e.g. fj_live_ab12
  key_hash text not null unique,   -- sha256 hex of the full key
  scopes text[] not null default array['catalog:read','inquiries:write'],
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

-- ───────────────────────── catalog ─────────────────────────

create table public.setup_styles (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  key text not null,
  name jsonb not null default '{}',
  unique (tenant_id, key)
);

create table public.event_types (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  icon text,
  fnb_category_ids text[] not null default '{}',
  policy_id text,
  sort int not null default 0
);

create table public.spaces (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb not null default '{}',
  capacity int not null default 0 check (capacity >= 0),
  images text[] not null default '{}',
  event_type_ids text[] not null default '{}',
  fnb_category_ids text[] not null default '{}',
  availability jsonb not null default '[]',      -- TimeWindow[]
  overtime jsonb,                                -- {feePerHour: Price, maxHours}
  pricing jsonb not null,                        -- SpacePricing
  weekday_rules jsonb,                           -- {0..6: {rent?: Price, minDrinkSpend?: Price}}
  min_drink_spend jsonb check (public.is_valid_price(min_drink_spend)),
  add_on_spaces jsonb not null default '[]',     -- [{spaceId, price?}]
  service_fee_percent numeric(5,2),
  exclusivity text not null default 'unspecified' check (exclusivity in ('exclusive','shared','unspecified')),
  tags text[] not null default '{}',
  sort int not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  check (pricing->>'mode' in ('flat','hourly'))
);
create index on public.spaces (tenant_id);

create table public.space_setups (
  space_id text not null references public.spaces(id) on delete cascade,
  setup_style_id text not null references public.setup_styles(id) on delete cascade,
  tenant_id text not null references public.tenants(id) on delete cascade,
  capacity int not null check (capacity >= 0),
  image_url text,
  primary key (space_id, setup_style_id)
);

create table public.fnb_categories (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb not null default '{}',
  icon text,
  -- Categories are fully tenant-defined; behaviour comes only from presentation + flags.
  counts_toward_min_drink_spend boolean not null default false,
  presentation text not null check (presentation in ('per_item','preset_menu','build_your_own')),
  min_qty_per_item int,
  min_spend jsonb check (public.is_valid_price(min_spend)),
  note jsonb,
  sort int not null default 0
);
create index on public.fnb_categories (tenant_id);

create table public.fnb_items (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  category_id text not null references public.fnb_categories(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb not null default '{}',
  price jsonb not null check (public.is_valid_price(price)),
  unit text not null default 'piece',
  serving text,
  portion_qty int,
  image_url text,
  dietary text[] not null default '{}',
  course text,
  sort int not null default 0
);
create index on public.fnb_items (category_id);

create table public.preset_menus (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  category_id text not null references public.fnb_categories(id) on delete cascade,
  name jsonb not null default '{}',
  description jsonb not null default '{}',
  pricing text not null check (pricing in ('per_person','per_pack')),
  price jsonb not null check (public.is_valid_price(price)),
  min_people int,
  courses jsonb not null default '[]',
  includes jsonb not null default '[]',
  promo_label jsonb,
  image_url text,
  sort int not null default 0
);
create index on public.preset_menus (category_id);

create table public.extras (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  price jsonb not null check (public.is_valid_price(price)),
  unit text not null default 'event',
  max_qty int not null default 1,
  options jsonb not null default '[]',
  space_ids text[] not null default '{}',
  complimentary_in_space_ids text[] not null default '{}',
  sort int not null default 0
);

create table public.room_types (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name jsonb not null default '{}',
  amenities jsonb not null default '{}',
  images text[] not null default '{}',
  price_single jsonb not null check (public.is_valid_price(price_single)),
  price_double jsonb not null check (public.is_valid_price(price_double)),
  rack_single jsonb check (public.is_valid_price(rack_single)),
  rack_double jsonb check (public.is_valid_price(rack_double)),
  breakfast_per_person jsonb check (public.is_valid_price(breakfast_per_person)),
  sort int not null default 0
);

create table public.policies (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  name text not null,
  body jsonb not null default '{}',
  event_type_ids text[] not null default '{}',
  deposit_percent numeric(5,2)
);

-- ───────────────────────── inquiries & offers ─────────────────────────

create type public.inquiry_status as enum (
  'draft',            -- link created by staff, client hasn't started
  'in_progress',      -- client is in the conversation
  'submitted',        -- client submitted; offer generated
  'payment_pending',
  'confirmed',        -- staff confirmed → kitchen/ops sheets sent
  'declined',
  'expired'
);

create table public.inquiries (
  id text primary key default gen_random_uuid()::text,
  tenant_id text not null references public.tenants(id) on delete cascade,
  -- Unguessable token for the client's private link: formjoe.com/{slug}/i/{token}
  token text not null unique default encode(gen_random_bytes(18), 'hex'),
  source text not null default 'link' check (source in ('link','public','embed','api','mcp')),
  status public.inquiry_status not null default 'draft',
  locale text not null default 'en',
  assigned_to uuid references auth.users(id),
  created_by uuid references auth.users(id),
  -- Client
  first_name text, last_name text, email text, phone text, company text,
  -- Event basics (also editable by staff before sending the link)
  event_date date, event_end_date date, start_time text, end_time text,
  guests int check (guests is null or guests > 0),
  event_type_id text,
  brief text,                         -- the client's free-text description
  -- Structured selections the flow has collected so far (Selection in domain).
  selection jsonb not null default '{}',
  -- Optional: staff can restrict which steps a link exposes (e.g. F&B only).
  scope text[],
  deposit_paid_at timestamptz,
  final_paid_at timestamptz,
  submitted_at timestamptz,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.inquiries (tenant_id, status, created_at desc);
create index on public.inquiries (assigned_to);

create table public.inquiry_messages (
  id bigint generated always as identity primary key,
  inquiry_id text not null references public.inquiries(id) on delete cascade,
  tenant_id text not null references public.tenants(id) on delete cascade,
  role text not null check (role in ('client','assistant','staff','system')),
  content text not null default '',
  -- The UI block the assistant rendered with this turn (space_carousel, setup_picker, ...)
  ui jsonb,
  created_at timestamptz not null default now()
);
create index on public.inquiry_messages (inquiry_id, id);

-- Every offer is an immutable, versioned snapshot priced by the deterministic engine.
create table public.offers (
  id text primary key default gen_random_uuid()::text,
  inquiry_id text not null references public.inquiries(id) on delete cascade,
  tenant_id text not null references public.tenants(id) on delete cascade,
  version int not null,
  lines jsonb not null,               -- OfferLine[]
  totals jsonb not null,              -- {net, vat, gross, byVatRate}
  catalog_snapshot_hash text not null,
  policy_snapshot jsonb,
  pdf_path text,
  created_by text not null default 'engine',
  created_at timestamptz not null default now(),
  unique (inquiry_id, version)
);

-- ───────────────────────── triggers ─────────────────────────

create trigger tenants_updated before update on public.tenants for each row execute function public.set_updated_at();
create trigger spaces_updated before update on public.spaces for each row execute function public.set_updated_at();
create trigger inquiries_updated before update on public.inquiries for each row execute function public.set_updated_at();

-- ───────────────────────── RLS ─────────────────────────

alter table public.tenants enable row level security;
alter table public.tenant_members enable row level security;
alter table public.tenant_invites enable row level security;
alter table public.api_keys enable row level security;
alter table public.setup_styles enable row level security;
alter table public.event_types enable row level security;
alter table public.spaces enable row level security;
alter table public.space_setups enable row level security;
alter table public.fnb_categories enable row level security;
alter table public.fnb_items enable row level security;
alter table public.preset_menus enable row level security;
alter table public.extras enable row level security;
alter table public.room_types enable row level security;
alter table public.policies enable row level security;
alter table public.inquiries enable row level security;
alter table public.inquiry_messages enable row level security;
alter table public.offers enable row level security;

create policy tenants_read on public.tenants for select using (public.is_member(id));
create policy tenants_write on public.tenants for update using (public.has_role(id, array['owner','manager']::public.member_role[]));

create policy members_read on public.tenant_members for select using (public.is_member(tenant_id));
create policy members_write on public.tenant_members for all
  using (public.has_role(tenant_id, array['owner']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner']::public.member_role[]));

create policy invites_all on public.tenant_invites for all
  using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]));

create policy api_keys_all on public.api_keys for all
  using (public.has_role(tenant_id, array['owner']::public.member_role[]))
  with check (public.has_role(tenant_id, array['owner']::public.member_role[]));

-- Catalog: every member reads (shared catalog); owners & managers edit.
do $$
declare t text;
begin
  foreach t in array array['setup_styles','event_types','spaces','space_setups','fnb_categories','fnb_items','preset_menus','extras','room_types','policies']
  loop
    execute format('create policy %1$s_read on public.%1$s for select using (public.is_member(tenant_id))', t);
    execute format($p$create policy %1$s_write on public.%1$s for all
      using (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))
      with check (public.has_role(tenant_id, array['owner','manager']::public.member_role[]))$p$, t);
  end loop;
end $$;

-- Inquiries: sales see their own book; owners & managers see everyone's.
create policy inquiries_read on public.inquiries for select using (
  public.has_role(tenant_id, array['owner','manager']::public.member_role[])
  or (public.is_member(tenant_id) and (assigned_to = auth.uid() or created_by = auth.uid()))
);
create policy inquiries_insert on public.inquiries for insert with check (public.is_member(tenant_id));
create policy inquiries_update on public.inquiries for update using (
  public.has_role(tenant_id, array['owner','manager']::public.member_role[])
  or (public.is_member(tenant_id) and (assigned_to = auth.uid() or created_by = auth.uid()))
);

create policy messages_read on public.inquiry_messages for select using (
  exists (select 1 from public.inquiries i where i.id = inquiry_id)  -- inherits inquiries RLS
);
create policy messages_insert on public.inquiry_messages for insert with check (
  role = 'staff' and exists (select 1 from public.inquiries i where i.id = inquiry_id)
);

create policy offers_read on public.offers for select using (
  exists (select 1 from public.inquiries i where i.id = inquiry_id)
);
-- Offers are only written by the engine (service role) — no insert/update policy for users.
