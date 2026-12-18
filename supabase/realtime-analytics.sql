-- ============================================================================
-- Noticiero Médico Ecuador — Analítica en Tiempo Real (Supabase + Dashboard)
-- Seguro y 100% idempotente: se puede ejecutar sobre tu base de datos actual.
-- Pégalo en Supabase -> SQL Editor -> Run.
-- ============================================================================

-- 1. Tabla de visitas reales con presencia (last_seen_at), sesión y dispositivo
create table if not exists public.page_visits (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  session_id text,
  path text not null,
  post_id uuid references public.posts(id) on delete set null,
  referrer text,
  device_type text,
  read_duration_seconds int not null default 0,
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

-- Migraciones seguras si la tabla ya existía con el esquema anterior
alter table public.page_visits add column if not exists session_id text;
alter table public.page_visits add column if not exists referrer text;
alter table public.page_visits add column if not exists device_type text;
alter table public.page_visits add column if not exists last_seen_at timestamptz not null default now();

create index if not exists idx_page_visits_created_at on public.page_visits (created_at desc);
create index if not exists idx_page_visits_last_seen_at on public.page_visits (last_seen_at desc);
create index if not exists idx_page_visits_visitor_id on public.page_visits (visitor_id);
create index if not exists idx_page_visits_post_id on public.page_visits (post_id);

alter table public.page_visits enable row level security;

drop policy if exists "Registrar visitas anónimas" on public.page_visits;
create policy "Registrar visitas anónimas"
  on public.page_visits for insert to anon, authenticated
  with check (char_length(visitor_id) >= 6);

drop policy if exists "Equipo editorial consulta visitas" on public.page_visits;
create policy "Equipo editorial consulta visitas"
  on public.page_visits for select to authenticated
  using (public.get_my_role() in ('admin', 'escritor', 'ayudante'));

-- 2. RPC para registrar una visita (compatible con 4 o 7 parámetros)
drop function if exists public.record_page_visit(text, text, uuid, int);
create or replace function public.record_page_visit(
  p_visitor_id text,
  p_path text,
  p_post_id uuid default null,
  p_read_seconds int default 0,
  p_session_id text default null,
  p_referrer text default null,
  p_device_type text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if p_visitor_id is null or char_length(trim(p_visitor_id)) < 6 then
    return null;
  end if;

  insert into public.page_visits (
    visitor_id,
    session_id,
    path,
    post_id,
    referrer,
    device_type,
    read_duration_seconds,
    last_seen_at
  )
  values (
    left(trim(p_visitor_id), 120),
    nullif(left(trim(coalesce(p_session_id, '')), 120), ''),
    left(coalesce(nullif(trim(p_path), ''), '/'), 300),
    p_post_id,
    nullif(left(trim(coalesce(p_referrer, '')), 300), ''),
    nullif(left(trim(coalesce(p_device_type, '')), 30), ''),
    greatest(0, least(3600, coalesce(p_read_seconds, 0))),
    now()
  )
  returning id into v_id;

  return v_id;
end;
$$;

-- 3. RPC de heartbeat y actualización de tiempo real de lectura
create or replace function public.update_visit_read_duration(
  p_visit_id uuid,
  p_read_seconds int
)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_visit_id is null then
    return;
  end if;

  update public.page_visits
  set
    read_duration_seconds = greatest(read_duration_seconds, least(3600, greatest(0, coalesce(p_read_seconds, 0)))),
    last_seen_at = now()
  where id = p_visit_id;
end;
$$;

-- 4. RPC principal del Dashboard Admin (incluye en línea ahora, hoy, 30 días y totales)
create or replace function public.get_admin_dashboard_metrics()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_total_posts int;
  v_published_posts int;
  v_draft_posts int;
  v_posts_30d int;
  v_total_views bigint;
  v_total_likes bigint;
  v_avg_reading_min numeric;
  v_total_comments int;
  v_total_categories int;
  v_total_contacts int;
  v_total_subscribers int;
  v_unique_visitors int;
  v_unique_readers int;
  v_avg_real_read_sec numeric;
  v_active_visitors_now int;
  v_active_readers_now int;
  v_visits_today int;
  v_unique_visitors_today int;
  v_unique_visitors_30d int;
  v_total_tracked_visits bigint;
  v_top_posts jsonb;
  v_recent_drafts jsonb;
  v_category_breakdown jsonb;
begin
  if auth.uid() is not null and public.get_my_role() not in ('admin', 'escritor', 'ayudante') then
    raise exception 'Acceso denegado';
  end if;

  select
    count(*),
    count(*) filter (where is_published = true),
    count(*) filter (where is_published = false),
    count(*) filter (where is_published = true and published_at >= now() - interval '30 days'),
    coalesce(sum(views_count), 0),
    coalesce(sum(likes_count), 0),
    coalesce(round(avg(reading_time_minutes)::numeric, 1), 0)
  into
    v_total_posts, v_published_posts, v_draft_posts, v_posts_30d,
    v_total_views, v_total_likes, v_avg_reading_min
  from public.posts;

  select count(*) into v_total_comments from public.comments;
  select count(*) into v_total_categories from public.categories;
  select count(*) into v_total_contacts from public.contacts;
  select count(*) into v_total_subscribers from public.newsletter_subscribers;

  select
    count(*),
    count(distinct visitor_id),
    count(distinct visitor_id) filter (where post_id is not null),
    coalesce(round(avg(read_duration_seconds) filter (where post_id is not null and read_duration_seconds >= 5)::numeric, 0), 0),
    count(distinct visitor_id) filter (where coalesce(last_seen_at, created_at) >= now() - interval '5 minutes'),
    count(distinct visitor_id) filter (where post_id is not null and coalesce(last_seen_at, created_at) >= now() - interval '5 minutes'),
    count(*) filter (where created_at >= date_trunc('day', now())),
    count(distinct visitor_id) filter (where created_at >= date_trunc('day', now())),
    count(distinct visitor_id) filter (where created_at >= now() - interval '30 days')
  into
    v_total_tracked_visits,
    v_unique_visitors,
    v_unique_readers,
    v_avg_real_read_sec,
    v_active_visitors_now,
    v_active_readers_now,
    v_visits_today,
    v_unique_visitors_today,
    v_unique_visitors_30d
  from public.page_visits;

  select coalesce(jsonb_agg(row_to_json(t)), '[]'::jsonb) into v_top_posts
  from (
    select p.id, p.title, p.slug, p.views_count, p.likes_count, p.reading_time_minutes,
           coalesce(c.name, 'General') as category_name
    from public.posts p
    left join public.categories c on c.id = p.category_id
    where p.is_published = true
    order by p.views_count desc, p.published_at desc
    limit 5
  ) t;

  select coalesce(jsonb_agg(row_to_json(d)), '[]'::jsonb) into v_recent_drafts
  from (
    select p.id, p.title, p.slug, p.updated_at, p.published_at,
           coalesce(c.name, 'General') as category_name
    from public.posts p
    left join public.categories c on c.id = p.category_id
    where p.is_published = false
    order by coalesce(p.updated_at, p.created_at) desc
    limit 6
  ) d;

  select coalesce(jsonb_agg(row_to_json(cb)), '[]'::jsonb) into v_category_breakdown
  from (
    select c.name, c.slug, count(p.id)::int as post_count
    from public.categories c
    left join public.posts p on p.category_id = c.id
    group by c.id, c.name, c.slug
    having count(p.id) > 0
    order by count(p.id) desc
    limit 6
  ) cb;

  return jsonb_build_object(
    'total_posts', v_total_posts,
    'published_posts', v_published_posts,
    'draft_posts', v_draft_posts,
    'posts_last_30_days', v_posts_30d,
    'total_views', v_total_views,
    'total_likes', v_total_likes,
    'avg_reading_minutes', v_avg_reading_min,
    'avg_real_read_seconds', v_avg_real_read_sec,
    'total_comments', v_total_comments,
    'total_categories', v_total_categories,
    'total_contacts', v_total_contacts + v_total_subscribers,
    'unique_visitors', v_unique_visitors,
    'unique_readers', v_unique_readers,
    'active_visitors_now', v_active_visitors_now,
    'active_readers_now', v_active_readers_now,
    'visits_today', v_visits_today,
    'unique_visitors_today', v_unique_visitors_today,
    'unique_visitors_30d', v_unique_visitors_30d,
    'total_tracked_visits', v_total_tracked_visits,
    'top_posts', v_top_posts,
    'recent_drafts', v_recent_drafts,
    'category_breakdown', v_category_breakdown
  );
end;
$$;

-- 5. RPC exacta de analítica real por período (para exportaciones CSV / Excel sin límite de 1000 filas)
create or replace function public.get_period_analytics(
  p_start timestamptz,
  p_end timestamptz
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_total_visits bigint;
  v_unique_visitors int;
  v_unique_readers int;
  v_avg_real_read_sec numeric;
begin
  if auth.uid() is not null and public.get_my_role() not in ('admin', 'escritor', 'ayudante') then
    raise exception 'Acceso denegado';
  end if;

  select
    count(*),
    count(distinct visitor_id),
    count(distinct visitor_id) filter (where post_id is not null),
    coalesce(round(avg(read_duration_seconds) filter (where post_id is not null and read_duration_seconds >= 5)::numeric, 0), 0)
  into
    v_total_visits,
    v_unique_visitors,
    v_unique_readers,
    v_avg_real_read_sec
  from public.page_visits
  where created_at >= p_start and created_at < p_end;

  return jsonb_build_object(
    'total_visits', coalesce(v_total_visits, 0),
    'unique_visitors', coalesce(v_unique_visitors, 0),
    'unique_readers', coalesce(v_unique_readers, 0),
    'avg_real_read_seconds', coalesce(v_avg_real_read_sec, 0)
  );
end;
$$;

-- 6. Permisos de ejecución
grant select, insert on public.page_visits to anon, authenticated;
grant all privileges on public.page_visits to service_role;
grant execute on function public.record_page_visit(text, text, uuid, int, text, text, text) to anon, authenticated, service_role;
grant execute on function public.update_visit_read_duration(uuid, int) to anon, authenticated, service_role;
grant execute on function public.get_admin_dashboard_metrics() to authenticated, service_role;
grant execute on function public.get_period_analytics(timestamptz, timestamptz) to authenticated, service_role;

-- 7. Activar Supabase Realtime en las tablas del dashboard (idempotente)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.page_visits;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.posts;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.comments;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.newsletter_subscribers;
    exception when duplicate_object then null;
    end;
  end if;
end $$;
