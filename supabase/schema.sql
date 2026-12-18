-- ============================================================================
-- Noticiero Médico Ecuador — Esquema Unificado (Angular + Wix ETL + RBAC)
-- Seguro para ejecutar desde cero o sobre tu base de datos actual.
-- ============================================================================

create extension if not exists "pgcrypto";

create or replace function public.handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ============================================================================
-- 0. ROLES Y PERFILES DE USUARIO (RBAC)
-- ============================================================================
do $$ begin
  create type public.app_role as enum ('admin', 'escritor', 'ayudante', 'lector');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  avatar_url text,
  role public.app_role not null default 'lector',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.handle_updated_at();

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'lector'
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.get_my_role()
returns public.app_role as $$
  select role from public.profiles where id = auth.uid();
$$ language sql stable security definer set search_path = public;

-- ============================================================================
-- 1. CONFIGURACIÓN VISUAL DEL SITIO
-- ============================================================================
create table if not exists public.site_settings (
  id text primary key default 'default',
  site_name text not null default 'Noticiero Médico Ecuador',
  tagline text not null default 'Primera revista ecuatoriana de salud y ciencia médica',
  masthead_image_url text not null default '/images/logo-noticiero-medico.png',
  primary_color text not null default '#086b69',
  primary_dark_color text not null default '#065250',
  navy_color text not null default '#123747',
  default_title_font text not null default '''Source Serif 4'', Georgia, serif',
  default_body_font text not null default '''Inter'', -apple-system, BlinkMacSystemFont, sans-serif',
  default_title_size int not null default 44,
  default_subtitle_size int not null default 19,
  default_body_size int not null default 19,
  show_newsletter boolean not null default true,
  newsletter_title text not null default 'Suscribirme',
  newsletter_description text not null default 'Recibe las últimas noticias clínicas, avances científicos y ediciones especiales del Ecuador.',
  show_monthly_intro boolean not null default true,
  monthly_intro_title text not null default 'Destacados del mes',
  monthly_intro_subtitle text not null default 'Selección editorial de las investigaciones, actualizaciones clínicas y eventos médicos más relevantes de esta edición.',
  monthly_intro_columns int not null default 3,
  monthly_intro_body jsonb not null default '[]'::jsonb,
  monthly_intro_title_font text not null default '''Source Serif 4'', Georgia, serif',
  monthly_intro_title_size int not null default 32,
  monthly_intro_title_weight text not null default '700',
  monthly_intro_title_style text not null default 'normal',
  monthly_intro_subtitle_font text not null default '''Inter'', -apple-system, BlinkMacSystemFont, sans-serif',
  monthly_intro_subtitle_size int not null default 16,
  monthly_intro_subtitle_weight text not null default '400',
  monthly_intro_subtitle_style text not null default 'normal',
  updated_at timestamptz not null default now()
);

insert into public.site_settings (id) values ('default') on conflict (id) do nothing;

-- ============================================================================
-- 2. CATEGORÍAS / SECCIONES DEL BLOG
-- ============================================================================
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  wix_id text unique,
  name text not null,
  slug text not null unique,
  description text,
  section_subtitle text,
  display_order int not null default 0,
  is_primary_nav boolean not null default true,
  is_special boolean not null default false,
  show_on_home boolean not null default true,
  home_layout text not null default 'grid-3',
  home_posts_limit int not null default 3,
  featured_post_ids uuid[] not null default '{}',
  seo_title text,
  seo_description text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 3. AUTORES / REDACTORES
-- ============================================================================
create table if not exists public.authors (
  id uuid primary key default gen_random_uuid(),
  wix_member_id text unique,
  profile_id uuid references public.profiles(id) on delete set null,
  full_name text not null,
  slug text not null unique,
  role_title text,
  bio text,
  avatar_url text,
  created_at timestamptz not null default now()
);

-- ============================================================================
-- 4. ENTRADAS DE BLOG (POSTS) CON TIPOGRAFÍA, SEO, WIX ETL Y FULL-TEXT SEARCH
-- ============================================================================
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  wix_id text unique,
  title text not null,
  slug text not null unique,
  subtitle text,
  excerpt text not null,
  content_html text not null,
  content_markdown text,
  wix_rich_content jsonb,
  cover_image_url text,
  cover_image_caption text,
  author_id uuid references public.authors(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null default auth.uid(),
  category_id uuid references public.categories(id) on delete set null,
  tags text[] not null default '{}',
  reading_time_minutes int not null default 3,
  views_count int not null default 0,
  likes_count int not null default 0,
  is_featured boolean not null default false,
  is_published boolean not null default true,
  -- Tipografía personalizada por entrada
  title_font_family text,
  body_font_family text,
  title_font_size int,
  subtitle_font_size int,
  body_font_size int,
  -- Ajustes SEO por entrada
  seo_title text,
  seo_description text,
  seo_keywords text,
  seo_canonical_url text,
  seo_og_image_url text,
  seo_no_index boolean not null default false,
  -- Búsqueda Full-Text en español
  fts tsvector generated always as (
    setweight(to_tsvector('spanish', coalesce(title, '')), 'A') ||
    setweight(to_tsvector('spanish', coalesce(subtitle, '') || ' ' || coalesce(excerpt, '')), 'B') ||
    setweight(to_tsvector('spanish', coalesce(content_markdown, '')), 'C')
  ) stored,
  published_at timestamptz not null default now(),
  updated_at timestamptz default now(),
  created_at timestamptz not null default now()
);

-- Migraciones seguras si las tablas ya existían
alter table public.categories add column if not exists wix_id text unique;
alter table public.categories add column if not exists seo_title text;
alter table public.categories add column if not exists seo_description text;
alter table public.categories add column if not exists section_subtitle text;
alter table public.categories add column if not exists show_on_home boolean not null default true;
alter table public.categories add column if not exists home_layout text not null default 'grid-3';
alter table public.categories add column if not exists home_posts_limit int not null default 3;
alter table public.categories add column if not exists featured_post_ids uuid[] not null default '{}';

alter table public.authors add column if not exists wix_member_id text unique;
alter table public.authors add column if not exists profile_id uuid references public.profiles(id) on delete set null;

alter table public.posts add column if not exists wix_id text unique;
alter table public.posts add column if not exists content_markdown text;
alter table public.posts add column if not exists wix_rich_content jsonb;
alter table public.posts add column if not exists created_by uuid references public.profiles(id) on delete set null default auth.uid();

create index if not exists idx_posts_published_at on public.posts (published_at desc);
create index if not exists idx_posts_category_id on public.posts (category_id);
create index if not exists idx_posts_slug on public.posts (slug);
create index if not exists idx_posts_tags on public.posts using gin (tags);
create index if not exists idx_posts_fts on public.posts using gin (fts);

drop trigger if exists trg_posts_updated_at on public.posts;
create trigger trg_posts_updated_at
before update on public.posts
for each row execute function public.handle_updated_at();

-- ============================================================================
-- 5. COMENTARIOS, BOLETÍN, MENSAJES Y CRM DE WIX (CONTACTOS / COMUNIDAD)
-- ============================================================================
create table if not exists public.comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  author_name text not null,
  author_email text,
  content text not null,
  is_approved boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists idx_comments_post_id on public.comments (post_id, created_at desc);

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  subscriber_name text not null default '',
  email text not null unique,
  consent_accepted boolean not null default true,
  source text not null default 'header_form',
  subscribed_at timestamptz not null default now()
);

alter table public.newsletter_subscribers add column if not exists subscriber_name text not null default '';
alter table public.newsletter_subscribers add column if not exists consent_accepted boolean not null default true;
alter table public.newsletter_subscribers add column if not exists source text not null default 'header_form';

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text,
  message text not null,
  created_at timestamptz not null default now()
);

-- Tabla maestra para el ETL de Wix Contacts & Members
create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  wix_contact_id text unique not null,
  wix_member_id text unique,
  email text unique,
  first_name text,
  last_name text,
  phone text,
  subscription_status text default 'NOT_SET'
    check (subscription_status in ('SUBSCRIBED', 'UNSUBSCRIBED', 'PENDING', 'NOT_SET')),
  labels text[] default '{}',
  source text default 'wix_etl',
  is_community_member boolean default false,
  member_nickname text,
  member_slug text,
  avatar_url text,
  member_status text,
  auth_user_id uuid references auth.users(id) on delete set null,
  wix_created_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_contacts_email on public.contacts (email);
create index if not exists idx_contacts_subscription on public.contacts (subscription_status);
create index if not exists idx_contacts_labels on public.contacts using gin (labels);

drop trigger if exists trg_contacts_updated_at on public.contacts;
create trigger trg_contacts_updated_at
before update on public.contacts
for each row execute function public.handle_updated_at();

-- ============================================================================
-- 6. STORAGE BUCKET PARA IMÁGENES DEL BLOG
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('blog-media', 'blog-media', true)
on conflict (id) do nothing;

-- ============================================================================
-- 7. FUNCIONES RPC PARA MÉTRICAS (VISTAS Y ME GUSTA)
-- ============================================================================
create or replace function public.increment_post_views(target_post_id uuid)
returns void language plpgsql security definer as $$
begin
  update public.posts
  set views_count = views_count + 1
  where id = target_post_id and is_published = true;
end;
$$;

create or replace function public.increment_post_likes(target_post_id uuid, delta int)
returns int language plpgsql security definer as $$
declare
  new_count int;
begin
  update public.posts
  set likes_count = greatest(0, likes_count + delta)
  where id = target_post_id and is_published = true
  returning likes_count into new_count;

  return coalesce(new_count, 0);
end;
$$;

-- ============================================================================
-- 8. ROW LEVEL SECURITY (RLS) CON ROLES: ADMIN, ESCRITOR, AYUDANTE, LECTOR
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.site_settings enable row level security;
alter table public.categories enable row level security;
alter table public.authors enable row level security;
alter table public.posts enable row level security;
alter table public.comments enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.contact_messages enable row level security;
alter table public.contacts enable row level security;

-- Limpieza de políticas antiguas demasiado permisivas
drop policy if exists "Admin gestiona configuración" on public.site_settings;
drop policy if exists "Admin gestiona entradas" on public.posts;
drop policy if exists "Admin gestiona categorías" on public.categories;
drop policy if exists "Admin gestiona autores" on public.authors;
drop policy if exists "Admin gestiona comentarios" on public.comments;

-- --- PROFILES ---
drop policy if exists "Usuarios ven su perfil y admins ven todos" on public.profiles;
create policy "Usuarios ven su perfil y admins ven todos"
  on public.profiles for select to authenticated
  using (auth.uid() = id or public.get_my_role() = 'admin');

drop policy if exists "Usuarios editan su perfil sin cambiar rol" on public.profiles;
create policy "Usuarios editan su perfil sin cambiar rol"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "Admins gestionan perfiles" on public.profiles;
create policy "Admins gestionan perfiles"
  on public.profiles for all to authenticated
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- --- SITE SETTINGS ---
drop policy if exists "Lectura pública de configuración" on public.site_settings;
create policy "Lectura pública de configuración"
  on public.site_settings for select using (true);

drop policy if exists "Solo admins gestionan configuración" on public.site_settings;
create policy "Solo admins gestionan configuración"
  on public.site_settings for all to authenticated
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- --- CATEGORIES ---
drop policy if exists "Lectura pública de categorías" on public.categories;
create policy "Lectura pública de categorías"
  on public.categories for select using (true);

drop policy if exists "Admins gestionan categorías" on public.categories;
create policy "Admins gestionan categorías"
  on public.categories for all to authenticated
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "Escritores crean y editan categorías" on public.categories;
create policy "Escritores crean y editan categorías"
  on public.categories for insert to authenticated
  with check (public.get_my_role() = 'escritor');

drop policy if exists "Escritores actualizan categorías" on public.categories;
create policy "Escritores actualizan categorías"
  on public.categories for update to authenticated
  using (public.get_my_role() = 'escritor')
  with check (public.get_my_role() = 'escritor');

-- --- AUTHORS ---
drop policy if exists "Lectura pública de autores" on public.authors;
create policy "Lectura pública de autores"
  on public.authors for select using (true);

drop policy if exists "Admins gestionan autores" on public.authors;
create policy "Admins gestionan autores"
  on public.authors for all to authenticated
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- --- POSTS ---
drop policy if exists "Lectura pública de entradas publicadas" on public.posts;
create policy "Lectura pública de entradas publicadas"
  on public.posts for select using (is_published = true);

drop policy if exists "Equipo editorial ve todos los posts" on public.posts;
create policy "Equipo editorial ve todos los posts"
  on public.posts for select to authenticated
  using (public.get_my_role() in ('admin', 'escritor', 'ayudante'));

drop policy if exists "Admins gestionan todos los posts" on public.posts;
create policy "Admins gestionan todos los posts"
  on public.posts for all to authenticated
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "Escritores crean sus propios posts" on public.posts;
create policy "Escritores crean sus propios posts"
  on public.posts for insert to authenticated
  with check (
    public.get_my_role() = 'escritor'
    and created_by = auth.uid()
  );

drop policy if exists "Escritores editan sus propios posts" on public.posts;
create policy "Escritores editan sus propios posts"
  on public.posts for update to authenticated
  using (
    public.get_my_role() = 'escritor'
    and created_by = auth.uid()
  )
  with check (
    public.get_my_role() = 'escritor'
    and created_by = auth.uid()
  );

drop policy if exists "Ayudantes crean solo borradores" on public.posts;
create policy "Ayudantes crean solo borradores"
  on public.posts for insert to authenticated
  with check (
    public.get_my_role() = 'ayudante'
    and is_published = false
  );

drop policy if exists "Ayudantes editan solo borradores" on public.posts;
create policy "Ayudantes editan solo borradores"
  on public.posts for update to authenticated
  using (
    public.get_my_role() = 'ayudante'
    and is_published = false
  )
  with check (
    public.get_my_role() = 'ayudante'
    and is_published = false
  );

-- --- COMMENTS ---
drop policy if exists "Lectura pública de comentarios aprobados" on public.comments;
create policy "Lectura pública de comentarios aprobados"
  on public.comments for select using (is_approved = true);

drop policy if exists "Permitir insertar comentarios" on public.comments;
create policy "Permitir insertar comentarios"
  on public.comments for insert with check (char_length(content) > 1);

drop policy if exists "Admins y ayudantes moderan comentarios" on public.comments;
create policy "Admins y ayudantes moderan comentarios"
  on public.comments for all to authenticated
  using (public.get_my_role() in ('admin', 'ayudante'))
  with check (public.get_my_role() in ('admin', 'ayudante'));

-- --- NEWSLETTER & CONTACT MESSAGES ---
drop policy if exists "Permitir suscripción al boletín" on public.newsletter_subscribers;
create policy "Permitir suscripción al boletín"
  on public.newsletter_subscribers for insert
  with check (
    consent_accepted = true
    and char_length(trim(subscriber_name)) between 2 and 120
    and subscriber_name !~* '(https?://|www\.|<|>)'
    and char_length(trim(email)) <= 180
    and lower(trim(email)) ~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,24}$'
  );

-- RPC segura con validación antispam, bloqueo de correos temporales y control de ráfagas
create or replace function public.register_newsletter_subscriber(
  p_name text,
  p_email text,
  p_consent boolean default true,
  p_source text default 'header_form'
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g');
  v_email text := lower(trim(coalesce(p_email, '')));
  v_domain text;
  v_recent_count int;
  v_disposable_domains text[] := array[
    'mailinator.com', 'tempmail.com', 'temp-mail.org', '10minutemail.com',
    'guerrillamail.com', 'yopmail.com', 'trashmail.com', 'sharklasers.com',
    'getnada.com', 'dispostable.com', 'fakeinbox.com', 'maildrop.cc',
    'throwawaymail.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com',
    'example.com', 'test.com'
  ];
begin
  if coalesce(p_consent, false) = false then
    return jsonb_build_object('ok', false, 'message', 'Debes aceptar el consentimiento para suscribirte al boletín.');
  end if;

  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    return jsonb_build_object('ok', false, 'message', 'Ingresa un nombre o institución válido (2 a 120 caracteres).');
  end if;

  if v_name ~* '(https?://|www\.|<|>|\[url)' then
    return jsonb_build_object('ok', false, 'message', 'El campo nombre o institución contiene caracteres no permitidos.');
  end if;

  if char_length(v_email) > 180 or v_email !~ '^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,24}$' then
    return jsonb_build_object('ok', false, 'message', 'Por favor ingresa un correo electrónico válido.');
  end if;

  v_domain := split_part(v_email, '@', 2);
  if v_domain = any(v_disposable_domains) then
    return jsonb_build_object('ok', false, 'message', 'No se admiten correos temporales o desechables. Usa un correo personal o institucional.');
  end if;

  -- Si ya existe, actualizamos nombre si estaba vacío y devolvemos respuesta amigable
  if exists (select 1 from public.newsletter_subscribers where lower(email) = v_email) then
    update public.newsletter_subscribers
    set subscriber_name = case when char_length(trim(subscriber_name)) < 2 then v_name else subscriber_name end
    where lower(email) = v_email;
    return jsonb_build_object('ok', true, 'already_subscribed', true, 'message', 'Este correo ya se encuentra suscrito a Noticiero Médico.');
  end if;

  -- Resguardo contra ráfagas automatizadas
  select count(*) into v_recent_count
  from public.newsletter_subscribers
  where subscribed_at >= now() - interval '1 minute';

  if v_recent_count >= 12 then
    return jsonb_build_object('ok', false, 'message', 'Demasiadas solicitudes en este momento. Intenta nuevamente en un minuto.');
  end if;

  insert into public.newsletter_subscribers (subscriber_name, email, consent_accepted, source)
  values (v_name, v_email, true, coalesce(nullif(trim(p_source), ''), 'header_form'));

  return jsonb_build_object('ok', true, 'already_subscribed', false, 'message', '¡Suscripción confirmada! Gracias por unirte a Noticiero Médico.');
end;
$$;

grant execute on function public.register_newsletter_subscriber(text, text, boolean, text) to anon, authenticated, service_role;

drop policy if exists "Admins gestionan suscriptores" on public.newsletter_subscribers;
create policy "Admins gestionan suscriptores"
  on public.newsletter_subscribers for all to authenticated
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "Ayudantes leen suscriptores" on public.newsletter_subscribers;
create policy "Ayudantes leen suscriptores"
  on public.newsletter_subscribers for select to authenticated
  using (public.get_my_role() = 'ayudante');

drop policy if exists "Permitir enviar mensajes de contacto" on public.contact_messages;
create policy "Permitir enviar mensajes de contacto"
  on public.contact_messages for insert with check (char_length(message) > 2);

drop policy if exists "Admins y ayudantes ven mensajes de contacto" on public.contact_messages;
create policy "Admins y ayudantes ven mensajes de contacto"
  on public.contact_messages for select to authenticated
  using (public.get_my_role() in ('admin', 'ayudante'));

drop policy if exists "Admins eliminan mensajes de contacto" on public.contact_messages;
create policy "Admins eliminan mensajes de contacto"
  on public.contact_messages for delete to authenticated
  using (public.get_my_role() = 'admin');

-- --- CONTACTS (WIX CRM & COMUNIDAD) ---
drop policy if exists "Usuarios ven su contacto" on public.contacts;
create policy "Usuarios ven su contacto"
  on public.contacts for select to authenticated
  using (auth.uid() = auth_user_id);

drop policy if exists "Admins gestionan contactos" on public.contacts;
create policy "Admins gestionan contactos"
  on public.contacts for all to authenticated
  using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "Ayudantes leen contactos" on public.contacts;
create policy "Ayudantes leen contactos"
  on public.contacts for select to authenticated
  using (public.get_my_role() = 'ayudante');

-- --- STORAGE (BLOG-MEDIA) ---
drop policy if exists "Lectura pública de blog-media" on storage.objects;
create policy "Lectura pública de blog-media"
  on storage.objects for select to public
  using (bucket_id = 'blog-media');

drop policy if exists "Equipo editorial sube imágenes" on storage.objects;
create policy "Equipo editorial sube imágenes"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'blog-media'
    and public.get_my_role() in ('admin', 'escritor', 'ayudante')
  );

drop policy if exists "Admins y escritores actualizan imágenes" on storage.objects;
create policy "Admins y escritores actualizan imágenes"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'blog-media'
    and public.get_my_role() in ('admin', 'escritor')
  );

drop policy if exists "Solo admins eliminan imágenes" on storage.objects;
create policy "Solo admins eliminan imágenes"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'blog-media'
    and public.get_my_role() = 'admin'
  );

-- ============================================================================
-- 9. PERMISOS BASE DE ESQUEMA Y TABLAS (NECESARIO PARA API REST Y ETL)
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;

grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

grant select on
  public.site_settings,
  public.categories,
  public.authors,
  public.posts,
  public.comments
to anon, authenticated;

grant insert on
  public.comments,
  public.newsletter_subscribers,
  public.contact_messages
to anon, authenticated;

grant select, insert, update, delete on
  public.profiles,
  public.site_settings,
  public.categories,
  public.authors,
  public.posts,
  public.comments,
  public.newsletter_subscribers,
  public.contact_messages,
  public.contacts
to authenticated;

grant execute on function public.increment_post_views(uuid) to anon, authenticated, service_role;
grant execute on function public.increment_post_likes(uuid, int) to anon, authenticated, service_role;
grant execute on function public.get_my_role() to authenticated, service_role;

-- ============================================================================
-- 10. ANALÍTICA REAL EN TIEMPO REAL (VISITANTES, LECTORES Y TIEMPO DE LECTURA)
-- ============================================================================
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

grant select, insert on public.page_visits to anon, authenticated;
grant all privileges on public.page_visits to service_role;
grant execute on function public.record_page_visit(text, text, uuid, int, text, text, text) to anon, authenticated, service_role;
grant execute on function public.update_visit_read_duration(uuid, int) to anon, authenticated, service_role;
grant execute on function public.get_admin_dashboard_metrics() to authenticated, service_role;
grant execute on function public.get_period_analytics(timestamptz, timestamptz) to authenticated, service_role;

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
