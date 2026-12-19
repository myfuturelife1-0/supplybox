-- À exécuter dans le SQL Editor Supabase, après sauvegarde du projet existant.
-- Conserve les anciennes boutiques ; elles restent sans propriétaire Auth
-- jusqu'à leur rattachement manuel par un administrateur de la base.
begin;

create table if not exists public.merchants (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  store_name text not null,
  whatsapp text not null,
  quarter text not null,
  plan_type text not null default 'FREE',
  subscription_date timestamptz,
  refund_deadline timestamptz,
  refund_requested boolean default false,
  support_contact text default '92485866'
);
alter table public.merchants add column if not exists owner_id uuid references auth.users(id);
alter table public.merchants add column if not exists plan_expires_at timestamptz;
alter table public.merchants add column if not exists active_request_id uuid;
create unique index if not exists sb_merchant_owner on public.merchants(owner_id);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  merchant_id uuid references public.merchants(id) on delete cascade,
  title text not null,
  price numeric not null,
  category text not null,
  image text not null,
  description text
);
create index if not exists sb_products_merchant on public.products(merchant_id);

create table if not exists public.sb_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists public.sb_settings (
  singleton boolean primary key default true check (singleton),
  tmoney text,
  flooz text
);
insert into public.sb_settings(singleton) values (true) on conflict do nothing;

create table if not exists public.sb_requests (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id),
  plan text not null check (plan in ('PRO','VIP')),
  amount integer not null check (amount in (3000,8000)),
  provider text not null check (provider in ('TMONEY','FLOOZ')),
  reference text not null unique,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected','refund_requested','refunded')),
  created_at timestamptz not null default now(),
  approved_at timestamptz,
  reviewed_at timestamptz
);
create unique index if not exists sb_one_pending on public.sb_requests(merchant_id)
  where status = 'pending';

create or replace function public.sb_is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.sb_admins where user_id = auth.uid());
$$;

create or replace function public.sb_owns_merchant(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.merchants where id = p_id and owner_id = auth.uid());
$$;

-- Les politiques précédentes peuvent être permissives : les remplacer sur
-- les tables de cette application avant de donner les nouveaux droits.
do $$ declare p record; begin
  for p in select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('merchants','products','sb_admins','sb_settings','sb_requests')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;
alter table public.merchants enable row level security;
alter table public.products enable row level security;
alter table public.sb_admins enable row level security;
alter table public.sb_settings enable row level security;
alter table public.sb_requests enable row level security;
revoke all on public.merchants, public.products, public.sb_admins,
  public.sb_settings, public.sb_requests from public, anon, authenticated;
grant select on public.merchants, public.sb_requests to authenticated;
grant select, delete on public.products to authenticated;
grant insert (merchant_id,title,price,category,image,description) on public.products to authenticated;
grant update (title,price,category,image,description) on public.products to authenticated;
create policy sb_merchant_read on public.merchants for select to authenticated
  using (owner_id = auth.uid());
create policy sb_request_read on public.sb_requests for select to authenticated
  using (public.sb_owns_merchant(merchant_id));
create policy sb_product_read on public.products for select to authenticated
  using (public.sb_owns_merchant(merchant_id));
create policy sb_product_insert on public.products for insert to authenticated
  with check (public.sb_owns_merchant(merchant_id));
create policy sb_product_update on public.products for update to authenticated
  using (public.sb_owns_merchant(merchant_id))
  with check (public.sb_owns_merchant(merchant_id));
create policy sb_product_delete on public.products for delete to authenticated
  using (public.sb_owns_merchant(merchant_id));

-- Le catalogue public expose uniquement les champs nécessaires à la vente.
create or replace view public.sb_catalog with (security_barrier = true) as
select p.id, p.created_at, p.title, p.price, p.category, p.image, p.description,
       m.store_name, m.whatsapp, m.quarter,
       case when m.plan_expires_at > now() and m.plan_type in ('PRO','VIP')
            then m.plan_type else 'FREE' end as plan_type
from public.products p join public.merchants m on m.id = p.merchant_id;
revoke all on public.sb_catalog from public;
grant select on public.sb_catalog to anon, authenticated;

create or replace function public.sb_save_profile(p_name text, p_whatsapp text, p_quarter text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if length(trim(p_name)) not between 2 and 100 or p_whatsapp !~ '^[0-9]{8}$'
     or length(trim(p_quarter)) not between 2 and 80 then
    raise exception 'Informations de boutique invalides';
  end if;
  insert into public.merchants(owner_id, store_name, whatsapp, quarter)
    values(auth.uid(), trim(p_name), p_whatsapp, trim(p_quarter))
  on conflict(owner_id) do update set store_name = excluded.store_name,
    whatsapp = excluded.whatsapp, quarter = excluded.quarter
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.sb_check_product() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_plan text; v_exp timestamptz; v_count integer;
begin
  if tg_op = 'UPDATE' and new.merchant_id is distinct from old.merchant_id then
    raise exception 'Boutique immuable';
  end if;
  if new.merchant_id is null or length(trim(new.title)) not between 2 and 120
    or new.price <= 0 or new.price > 100000000
    or length(trim(new.category)) not between 2 and 80
    or length(coalesce(new.description,'')) > 2000
    or length(new.image) > 1500000
    or not (new.image ~* '^https://' or new.image ~ '^data:image/(jpeg|png|webp);base64,')
  then raise exception 'Article invalide'; end if;
  if tg_op = 'INSERT' then
    select plan_type, plan_expires_at into v_plan, v_exp
      from public.merchants where id = new.merchant_id for update;
    if v_plan is null or v_exp is null or v_exp <= now() or v_plan not in ('PRO','VIP') then
      select count(*) into v_count from public.products where merchant_id = new.merchant_id;
      if v_count >= 5 then raise exception 'Limite de 5 articles du Pass gratuit atteinte'; end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists sb_product_guard on public.products;
create trigger sb_product_guard before insert or update on public.products
  for each row execute function public.sb_check_product();

create or replace function public.sb_payment_options() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('tmoney',tmoney,'flooz',flooz) from public.sb_settings where singleton;
$$;

create or replace function public.sb_request_pass(p_plan text, p_provider text, p_reference text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_m uuid; v_exp timestamptz; v_id uuid; v_number text; v_ref text;
begin
  select id, plan_expires_at into v_m, v_exp from public.merchants
    where owner_id = auth.uid() for update;
  if v_m is null then raise exception 'Boutique requise'; end if;
  if v_exp > now() then raise exception 'Un Pass est déjà actif'; end if;
  if p_plan not in ('PRO','VIP') or p_provider not in ('TMONEY','FLOOZ') then
    raise exception 'Pass ou réseau invalide';
  end if;
  select case when p_provider = 'TMONEY' then tmoney else flooz end into v_number
    from public.sb_settings where singleton;
  if v_number is null then raise exception 'Paiement non configuré'; end if;
  v_ref := upper(trim(p_reference));
  if v_ref !~ '^[A-Z0-9-]{6,80}$' then raise exception 'Référence invalide'; end if;
  insert into public.sb_requests(merchant_id, plan, amount, provider, reference)
    values(v_m, p_plan, case when p_plan = 'PRO' then 3000 else 8000 end, p_provider, v_ref)
    returning id into v_id;
  return v_id;
end $$;

create or replace function public.sb_request_refund(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.sb_requests r set status = 'refund_requested'
    from public.merchants m where r.id = p_id and m.id = r.merchant_id
      and m.owner_id = auth.uid() and m.active_request_id = r.id
      and r.status = 'approved' and r.approved_at + interval '7 days' > now();
  if not found then raise exception 'Remboursement indisponible'; end if;
end $$;

create or replace function public.sb_admin_config(p_tmoney text, p_flooz text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.sb_is_admin() then raise exception 'Accès refusé'; end if;
  if (nullif(trim(p_tmoney),'') is not null and trim(p_tmoney) !~ '^[0-9]{8}$')
    or (nullif(trim(p_flooz),'') is not null and trim(p_flooz) !~ '^[0-9]{8}$') then
    raise exception 'Numéro invalide';
  end if;
  update public.sb_settings set tmoney = nullif(trim(p_tmoney),''),
    flooz = nullif(trim(p_flooz),'') where singleton;
end $$;

create or replace function public.sb_admin_review(p_id uuid, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.sb_requests%rowtype; v_exp timestamptz;
begin
  if not public.sb_is_admin() then raise exception 'Accès refusé'; end if;
  select * into r from public.sb_requests where id = p_id for update;
  if not found then raise exception 'Demande inconnue'; end if;
  select plan_expires_at into v_exp from public.merchants where id = r.merchant_id for update;
  if r.status = 'pending' and p_action = 'approve' then
    if v_exp > now() then raise exception 'Pass déjà actif'; end if;
    update public.sb_requests set status = 'approved', approved_at = now(), reviewed_at = now()
      where id = r.id;
    update public.merchants set plan_type = r.plan, subscription_date = now(),
      plan_expires_at = now() + interval '30 days', refund_deadline = now() + interval '7 days',
      refund_requested = false, active_request_id = r.id where id = r.merchant_id;
  elsif r.status = 'pending' and p_action = 'reject' then
    update public.sb_requests set status = 'rejected', reviewed_at = now() where id = r.id;
  elsif r.status = 'refund_requested' and p_action = 'refund' then
    update public.sb_requests set status = 'refunded', reviewed_at = now() where id = r.id;
    update public.merchants set plan_type = 'FREE', plan_expires_at = null,
      active_request_id = null, refund_requested = false
      where id = r.merchant_id and active_request_id = r.id;
  elsif r.status = 'refund_requested' and p_action = 'deny_refund' then
    update public.sb_requests set status = 'approved', reviewed_at = now() where id = r.id;
  else raise exception 'Action indisponible'; end if;
end $$;

create or replace function public.sb_admin_snapshot() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.sb_is_admin() then raise exception 'Accès refusé'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(s) from public.sb_settings s where singleton),
    'merchants', coalesce((select jsonb_agg(to_jsonb(x)) from
      (select m.id, m.store_name, m.whatsapp, m.quarter, m.plan_type, m.plan_expires_at,
        (select count(*) from public.products p where p.merchant_id = m.id) as product_count
       from public.merchants m order by m.created_at desc) x), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(to_jsonb(x)) from
      (select r.*, m.store_name, m.whatsapp from public.sb_requests r
       join public.merchants m on m.id = r.merchant_id order by r.created_at desc) x), '[]'::jsonb)
  );
end $$;

-- Les fonctions SECURITY DEFINER ne doivent pas être exécutables par défaut.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as signature from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in
      ('sb_is_admin','sb_owns_merchant','sb_save_profile','sb_check_product',
       'sb_payment_options','sb_request_pass','sb_request_refund','sb_admin_config',
       'sb_admin_review','sb_admin_snapshot')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.signature);
  end loop;
end $$;
grant execute on function public.sb_owns_merchant(uuid) to authenticated;
grant execute on function public.sb_save_profile(text,text,text) to authenticated;
grant execute on function public.sb_payment_options() to anon, authenticated;
grant execute on function public.sb_request_pass(text,text,text) to authenticated;
grant execute on function public.sb_request_refund(uuid) to authenticated;
grant execute on function public.sb_admin_config(text,text) to authenticated;
grant execute on function public.sb_admin_review(uuid,text) to authenticated;
grant execute on function public.sb_admin_snapshot() to authenticated;
commit;
