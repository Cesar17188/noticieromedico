export type AppRole = 'admin' | 'escritor' | 'ayudante' | 'lector';

export interface UserProfile {
  id: string;
  email: string;
  full_name?: string;
  avatar_url?: string;
  role: AppRole;
  created_at?: string;
}

export type HomeSectionLayout = 'featured' | 'grid-3' | 'grid-2' | 'special' | 'editorial';

export interface FontOption {
  label: string;
  value: string;
}

export const FONT_OPTIONS: FontOption[] = [
  { label: 'Source Serif 4 (Titulares editoriales)', value: "'Source Serif 4', Georgia, serif" },
  { label: 'Inter (Lectura clínica moderna)', value: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif" },
  { label: 'Poppins (Editorial moderna)', value: "'Poppins', 'Montserrat', sans-serif" },
  { label: 'Plus Jakarta Sans (Limpia)', value: "'Plus Jakarta Sans', 'Montserrat', sans-serif" },
  { label: 'Montserrat (Geométrica)', value: "'Montserrat', sans-serif" },
  { label: 'Merriweather (Serif científica)', value: "'Merriweather', Georgia, serif" },
  { label: 'Lora (Serif revista médica)', value: "'Lora', Georgia, serif" },
  { label: 'Roboto (Lectura clásica)', value: "'Roboto', Arial, sans-serif" },
  { label: 'Georgia (Serif tradicional)', value: "Georgia, 'Times New Roman', serif" },
];

export interface SiteVisualSettings {
  id: string;
  site_name: string;
  tagline: string;
  masthead_image_url: string;
  primary_color: string;
  primary_dark_color: string;
  navy_color: string;
  default_title_font: string;
  default_body_font: string;
  default_title_size: number;
  default_subtitle_size: number;
  default_body_size: number;
  show_newsletter: boolean;
  newsletter_title: string;
  newsletter_description: string;
  // Franja de introducción manual de entradas destacadas del mes
  show_monthly_intro: boolean;
  monthly_intro_title: string;
  monthly_intro_subtitle: string;
  monthly_intro_columns: 2 | 3;
  monthly_intro_body: string[];
  monthly_intro_title_font: string;
  monthly_intro_title_size: number;
  monthly_intro_title_weight: string;
  monthly_intro_title_style: 'normal' | 'italic';
  monthly_intro_subtitle_font: string;
  monthly_intro_subtitle_size: number;
  monthly_intro_subtitle_weight: string;
  monthly_intro_subtitle_style: 'normal' | 'italic';
}

export const DEFAULT_SITE_SETTINGS: SiteVisualSettings = {
  id: 'default',
  site_name: 'Noticiero Médico Ecuador',
  tagline: 'Primera revista ecuatoriana de salud y ciencia médica',
  masthead_image_url: '/images/logo-noticiero-medico.png',
  primary_color: '#086b69',
  primary_dark_color: '#065250',
  navy_color: '#123747',
  default_title_font: "'Source Serif 4', Georgia, serif",
  default_body_font: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
  default_title_size: 44,
  default_subtitle_size: 19,
  default_body_size: 19,
  show_newsletter: true,
  newsletter_title: 'Suscribirme',
  newsletter_description:
    'Recibe las últimas noticias clínicas, avances científicos y ediciones especiales del Ecuador.',
  show_monthly_intro: true,
  monthly_intro_title: 'Destacados del mes',
  monthly_intro_subtitle:
    'Selección editorial con los artículos científicos, actualizaciones terapéuticas y temas gremiales imprescindibles de esta edición.',
  monthly_intro_columns: 3,
  monthly_intro_title_font: "'Source Serif 4', Georgia, serif",
  monthly_intro_title_size: 32,
  monthly_intro_title_weight: '700',
  monthly_intro_title_style: 'normal',
  monthly_intro_subtitle_font: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
  monthly_intro_subtitle_size: 16,
  monthly_intro_subtitle_weight: '400',
  monthly_intro_subtitle_style: 'normal',
  monthly_intro_body: [
    '<h3>Endocrinología y Diabetes</h3><p>En el marco del <strong>Día Mundial de la Diabetes</strong>, reunimos evidencia reciente sobre acción temprana, prevención en prediabetes y remisión metabólica en diabetes tipo 2.</p>',
    '<h3>Ciencia y Genómica Clínica</h3><p>El Dr. César Paz y Miño analiza cómo la <strong>inteligencia artificial diagnóstica</strong> aprende a formular preguntas clínicas y sus límites éticos en genética médica y fagoterapia.</p>',
    '<h3>Consulta Externa y Salud Mental</h3><p>Revisiones prácticas basadas en evidencia sobre manejo escalonado del dolor de hombro, hepatitis alcohólica aguda y cribado temprano en salud mental adolescente.</p>',
  ],
};

export interface Category {
  id: string;
  wix_id?: string;
  name: string;
  slug: string;
  description?: string;
  section_subtitle?: string;
  display_order: number;
  is_primary_nav: boolean;
  is_special?: boolean;
  show_on_home: boolean;
  home_layout: HomeSectionLayout;
  home_posts_limit: number;
  featured_post_ids: string[];
  seo_title?: string;
  seo_description?: string;
}

export const EMPTY_CATEGORY: Category = {
  id: '',
  name: '',
  slug: '',
  display_order: 999,
  is_primary_nav: false,
  is_special: false,
  show_on_home: false,
  home_layout: 'grid-3',
  home_posts_limit: 0,
  featured_post_ids: [],
};

export function hasAssignedCategory(
  category?: Partial<Pick<Category, 'slug' | 'name'>> | null,
): boolean {
  return Boolean(category?.slug?.trim() && category?.name?.trim());
}

export interface SaveCategoryInput {
  id?: string;
  name: string;
  slug?: string;
  description?: string;
  section_subtitle?: string;
  display_order?: number;
  is_primary_nav: boolean;
  is_special: boolean;
  show_on_home: boolean;
  home_layout: HomeSectionLayout;
  home_posts_limit: number;
  featured_post_ids?: string[];
  seo_title?: string;
  seo_description?: string;
}

export interface Author {
  id: string;
  wix_member_id?: string;
  profile_id?: string;
  full_name: string;
  slug: string;
  role_title?: string;
  bio?: string;
  avatar_url?: string;
}

export interface BlogPost {
  id: string;
  wix_id?: string;
  title: string;
  slug: string;
  subtitle?: string;
  excerpt: string;
  content_html: string;
  content_markdown?: string;
  cover_image_url: string;
  cover_image_caption?: string;
  author_id?: string;
  created_by?: string;
  category_id?: string;
  author: Author;
  category: Category;
  tags: string[];
  reading_time_minutes: number;
  views_count: number;
  likes_count: number;
  comments_count: number;
  is_featured?: boolean;
  is_published: boolean;
  // Tipografía personalizada por entrada
  title_font_family?: string;
  body_font_family?: string;
  title_font_size?: number;
  subtitle_font_size?: number;
  body_font_size?: number;
  // Ajustes SEO
  seo_title?: string;
  seo_description?: string;
  seo_keywords?: string;
  seo_canonical_url?: string;
  seo_og_image_url?: string;
  seo_no_index?: boolean;
  published_at: string;
  updated_at?: string;
}

export interface PostComment {
  id: string;
  post_id: string;
  author_name: string;
  author_email?: string;
  content: string;
  is_approved: boolean;
  created_at: string;
}

export type PostPublishFilter = 'all' | 'published' | 'draft';

export interface ArchivePeriod {
  year: number;
  month: number; // 1..12
  key: string; // YYYY-MM
  monthName: string;
  label: string; // Ej. "Diciembre 2026"
  count: number;
}

export interface BlogFilter {
  categorySlug?: string;
  tag?: string;
  query?: string;
  year?: number;
  month?: number; // 1..12
  status?: PostPublishFilter;
  limit?: number;
  offset?: number;
}

export interface DashboardTopPost {
  id: string;
  title: string;
  slug: string;
  views_count: number;
  likes_count: number;
  reading_time_minutes: number;
  category_name: string;
}

export interface DashboardDraftItem {
  id: string;
  title: string;
  slug: string;
  updated_at?: string;
  published_at?: string;
  category_name: string;
}

export interface DashboardCategoryStat {
  name: string;
  slug: string;
  post_count: number;
}

export interface AdminDashboardMetrics {
  total_posts: number;
  published_posts: number;
  draft_posts: number;
  posts_last_30_days: number;
  total_views: number;
  total_likes: number;
  avg_reading_minutes: number;
  avg_real_read_seconds: number;
  total_comments: number;
  total_categories: number;
  total_contacts: number;
  unique_visitors: number;
  unique_readers: number;
  active_visitors_now: number;
  active_readers_now: number;
  visits_today: number;
  unique_visitors_today: number;
  unique_visitors_30d: number;
  total_tracked_visits: number;
  is_estimated_traffic: boolean;
  top_posts: DashboardTopPost[];
  recent_drafts: DashboardDraftItem[];
  category_breakdown: DashboardCategoryStat[];
}

export interface ExportPostRow {
  id: string;
  title: string;
  slug: string;
  category_name: string;
  category_slug: string;
  author_name: string;
  is_published: boolean;
  published_at: string;
  views_count: number;
  likes_count: number;
  comments_count: number;
  reading_time_minutes: number;
}

export interface DashboardPeriodExportData {
  startIso: string;
  endIso: string;
  posts: ExportPostRow[];
  total_posts: number;
  published_posts: number;
  draft_posts: number;
  total_views: number;
  total_likes: number;
  total_comments: number;
  avg_reading_minutes: number;
  unique_visitors: number;
  unique_readers: number;
  avg_real_read_seconds: number;
  is_estimated_traffic: boolean;
  section_summary: {
    section_name: string;
    posts_count: number;
    total_views: number;
    avg_views: number;
    total_likes: number;
    total_comments: number;
    avg_reading_minutes: number;
  }[];
}

export interface TopRankingsExportData {
  yearStartIso: string;
  yearEndIso: string;
  top10Year: ExportPostRow[];
  top3BySection: {
    section_name: string;
    section_slug: string;
    posts: ExportPostRow[];
  }[];
}

export interface SavePostInput {
  id?: string;
  title: string;
  slug?: string;
  subtitle?: string;
  excerpt: string;
  content_html: string;
  cover_image_url: string;
  cover_image_caption?: string;
  category_slug: string;
  author_name: string;
  tags: string[];
  reading_time_minutes: number;
  is_featured?: boolean;
  is_published?: boolean;
  title_font_family?: string;
  body_font_family?: string;
  title_font_size?: number;
  subtitle_font_size?: number;
  body_font_size?: number;
  seo_title?: string;
  seo_description?: string;
  seo_keywords?: string;
  seo_canonical_url?: string;
  seo_og_image_url?: string;
  seo_no_index?: boolean;
}

export type CreatePostInput = SavePostInput;

export interface ContactMessageInput {
  name: string;
  email: string;
  subject: string;
  message: string;
}
