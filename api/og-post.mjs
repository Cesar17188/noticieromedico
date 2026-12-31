const DEFAULT_SITE_NAME = 'Noticiero Médico Ecuador';
const DEFAULT_DESCRIPTION =
  'Primera revista ecuatoriana dedicada a la salud y ciencia médica. Artículos científicos, actualidad clínica, salud mental, endocrinología y gremiales.';
const DEFAULT_SUPABASE_URL = 'https://srkehxxouhdudyiazsxt.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNya2VoeHhvdWhkdWR5aWF6c3h0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3MTQ3NjksImV4cCI6MjExMTI5MDc2OX0.dMx9pfNnsMt7dfqUc2XeKCrDQ9EttTbAIFzGNIKdXyY';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHtml(value) {
  return String(value ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveAbsoluteUrl(rawUrl, origin) {
  const clean = String(rawUrl ?? '').trim();
  if (!clean) return `${origin}/images/posts/og-hero.jpg`;
  if (/^https?:\/\//i.test(clean)) return clean;
  if (clean.startsWith('//')) return `https:${clean}`;
  return `${origin}${clean.startsWith('/') ? clean : `/${clean}`}`;
}

function extractFirstImageFromHtml(html) {
  const match = String(html ?? '').match(/<img[^>]+src=["']([^"']+)["']/i);
  return match?.[1]?.trim() || '';
}

async function fetchPostBySlug(slug) {
  const supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

  const select = [
    'title',
    'slug',
    'excerpt',
    'cover_image_url',
    'content_html',
    'seo_title',
    'seo_description',
    'seo_og_image_url',
    'seo_canonical_url',
    'seo_no_index',
    'published_at',
    'updated_at',
    'author:authors(full_name)',
    'category:categories(name)',
  ].join(',');

  const queryUrl =
    `${supabaseUrl}/rest/v1/posts?` +
    `select=${encodeURIComponent(select)}` +
    `&slug=eq.${encodeURIComponent(slug)}` +
    `&is_published=eq.true&limit=1`;

  const res = await fetch(queryUrl, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    throw new Error(`Supabase HTTP ${res.status}`);
  }

  const rows = await res.json();
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

export async function GET(request) {
  const reqUrl = new URL(request.url);
  const proto = request.headers.get('x-forwarded-proto') || reqUrl.protocol.replace(':', '') || 'https';
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host') || reqUrl.host;
  const origin = `${proto}://${host}`;

  const rawSlug = (reqUrl.searchParams.get('slug') || '').trim();
  const slug = rawSlug.replace(/^\/+|\/+$/g, '');

  let title = DEFAULT_SITE_NAME;
  let description = DEFAULT_DESCRIPTION;
  let imageUrl = `${origin}/images/posts/og-hero.jpg`;
  let canonicalUrl = slug ? `${origin}/post/${encodeURIComponent(slug)}` : origin;
  let publishedTime = '';
  let modifiedTime = '';
  let sectionName = '';
  let authorName = '';
  let isNoIndex = false;

  if (slug) {
    try {
      const post = await fetchPostBySlug(slug);
      if (post) {
        const cleanTitle = stripHtml(post.seo_title || post.title);
        const cleanDesc = stripHtml(post.seo_description || post.excerpt) || DEFAULT_DESCRIPTION;
        const candidateImage =
          (post.seo_og_image_url || '').trim() ||
          (post.cover_image_url || '').trim() ||
          extractFirstImageFromHtml(post.content_html);

        if (cleanTitle) {
          title = `${cleanTitle} | ${DEFAULT_SITE_NAME}`;
        }
        description = cleanDesc.slice(0, 260);
        imageUrl = resolveAbsoluteUrl(candidateImage, origin);
        if (post.seo_canonical_url && /^https?:\/\//i.test(post.seo_canonical_url.trim())) {
          canonicalUrl = post.seo_canonical_url.trim();
        }
        publishedTime = post.published_at || '';
        modifiedTime = post.updated_at || '';
        sectionName = post.category?.name || '';
        authorName = post.author?.full_name || '';
        isNoIndex = Boolean(post.seo_no_index);
      }
    } catch (err) {
      console.error('[og-post] Error consultando entrada para Open Graph:', err?.message || err);
    }
  }

  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(imageUrl);
  const safeUrl = escapeHtml(canonicalUrl);

  const extraArticleMeta = [
    publishedTime
      ? `    <meta property="article:published_time" content="${escapeHtml(publishedTime)}" />`
      : '',
    modifiedTime
      ? `    <meta property="article:modified_time" content="${escapeHtml(modifiedTime)}" />`
      : '',
    sectionName
      ? `    <meta property="article:section" content="${escapeHtml(sectionName)}" />`
      : '',
    authorName
      ? `    <meta property="article:author" content="${escapeHtml(authorName)}" />`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const html = `<!doctype html>
<html lang="es" prefix="og: https://ogp.me/ns#">
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <meta name="robots" content="${isNoIndex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large'}" />
    <meta name="description" content="${safeDesc}" />
    <link rel="canonical" href="${safeUrl}" />

    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="${escapeHtml(DEFAULT_SITE_NAME)}" />
    <meta property="og:locale" content="es_EC" />
    <meta property="og:url" content="${safeUrl}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:image" content="${safeImage}" />
    <meta property="og:image:secure_url" content="${safeImage}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${safeTitle}" />
${extraArticleMeta}

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${safeImage}" />
  </head>
  <body>
    <main>
      <h1>${safeTitle}</h1>
      <p>${safeDesc}</p>
      <p><a href="${safeUrl}">Leer artículo completo en ${escapeHtml(DEFAULT_SITE_NAME)}</a></p>
    </main>
  </body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=86400',
    },
  });
}
