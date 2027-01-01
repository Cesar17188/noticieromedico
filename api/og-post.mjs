const DEFAULT_SITE_NAME = 'Noticiero Médico Ecuador';
const DEFAULT_ORIGIN = 'https://www.noticieromedico.com';
const DEFAULT_DESCRIPTION =
  'Primera revista ecuatoriana dedicada a la salud y ciencia médica. Artículos científicos, actualidad clínica, salud mental, endocrinología y gremiales.';
const DEFAULT_LOGO_URL =
  'https://srkehxxouhdudyiazsxt.supabase.co/storage/v1/object/public/system/Noticiero_Medico_logotipo_horizontal_sinFondo.png';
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
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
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

function extractReadableBlocks(html) {
  const raw = String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const blocks = [];
  const blockRe = /<(h[1-4]|p|li|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match;
  while ((match = blockRe.exec(raw)) !== null && blocks.length < 80) {
    const tag = match[1].toLowerCase();
    const text = stripHtml(match[2]);
    if (text.length >= 2) {
      blocks.push({ tag: tag === 'h1' ? 'h2' : tag, text });
    }
  }
  return blocks;
}

function extractFaqPairs(blocks) {
  const faqs = [];
  for (let i = 0; i < blocks.length && faqs.length < 6; i++) {
    const b = blocks[i];
    if (!/^h[2-4]$/.test(b.tag)) continue;
    if (b.text.length < 10 || b.text.length > 180 || !b.text.endsWith('?')) continue;

    const answers = [];
    for (let j = i + 1; j < blocks.length && answers.length < 2; j++) {
      if (/^h[2-4]$/.test(blocks[j].tag)) break;
      if (blocks[j].text.length >= 20) {
        answers.push(blocks[j].text);
      }
    }
    if (answers.length > 0) {
      faqs.push({ question: b.text, answer: answers.join(' ').slice(0, 600) });
    }
  }
  return faqs;
}

async function fetchPostBySlug(slug) {
  const supabaseUrl = (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, '');
  const anonKey = process.env.SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

  const select = [
    'title',
    'slug',
    'subtitle',
    'excerpt',
    'cover_image_url',
    'content_html',
    'tags',
    'reading_time_minutes',
    'seo_title',
    'seo_description',
    'seo_keywords',
    'seo_og_image_url',
    'seo_canonical_url',
    'seo_no_index',
    'published_at',
    'updated_at',
    'author:authors(full_name,role_title)',
    'category:categories(name,slug)',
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
  const origin = /noticieromedico\.com/i.test(host) ? DEFAULT_ORIGIN : `${proto}://${host}`;

  const rawSlug = (reqUrl.searchParams.get('slug') || '').trim();
  const slug = rawSlug.replace(/^\/+|\/+$/g, '');

  let title = DEFAULT_SITE_NAME;
  let plainHeadline = DEFAULT_SITE_NAME;
  let subtitle = '';
  let description = DEFAULT_DESCRIPTION;
  let keywords = '';
  let imageUrl = `${origin}/images/posts/og-hero.jpg`;
  let canonicalUrl = slug ? `${origin}/post/${encodeURIComponent(slug)}` : origin;
  let publishedTime = '';
  let modifiedTime = '';
  let sectionName = '';
  let sectionSlug = '';
  let authorName = DEFAULT_SITE_NAME;
  let authorRole = '';
  let readingMinutes = 3;
  let isNoIndex = false;
  let readableBlocks = [];

  if (slug) {
    try {
      const post = await fetchPostBySlug(slug);
      if (post) {
        plainHeadline = stripHtml(post.title) || DEFAULT_SITE_NAME;
        const cleanTitle = stripHtml(post.seo_title || post.title);
        const cleanDesc = stripHtml(post.seo_description || post.excerpt) || DEFAULT_DESCRIPTION;
        const candidateImage =
          (post.seo_og_image_url || '').trim() ||
          (post.cover_image_url || '').trim() ||
          extractFirstImageFromHtml(post.content_html);

        if (cleanTitle) {
          title = `${cleanTitle} | ${DEFAULT_SITE_NAME}`;
        }
        subtitle = stripHtml(post.subtitle || '');
        description = cleanDesc.slice(0, 300);
        keywords =
          (post.seo_keywords || '').trim() ||
          (Array.isArray(post.tags) ? post.tags.join(', ') : '');
        imageUrl = resolveAbsoluteUrl(candidateImage, origin);
        if (post.seo_canonical_url && /^https?:\/\//i.test(post.seo_canonical_url.trim())) {
          canonicalUrl = post.seo_canonical_url.trim();
        }
        publishedTime = post.published_at || '';
        modifiedTime = post.updated_at || post.published_at || '';
        sectionName = post.category?.name || '';
        sectionSlug = post.category?.slug || '';
        authorName = post.author?.full_name || DEFAULT_SITE_NAME;
        authorRole = post.author?.role_title || '';
        readingMinutes = Math.max(1, Number(post.reading_time_minutes) || 3);
        isNoIndex = Boolean(post.seo_no_index);
        readableBlocks = extractReadableBlocks(post.content_html);
      }
    } catch (err) {
      console.error('[og-post] Error consultando entrada para Open Graph/AEO:', err?.message || err);
    }
  }

  const safeTitle = escapeHtml(title);
  const safeHeadline = escapeHtml(plainHeadline);
  const safeSubtitle = escapeHtml(subtitle);
  const safeDesc = escapeHtml(description);
  const safeImage = escapeHtml(imageUrl);
  const safeUrl = escapeHtml(canonicalUrl);
  const wordCount = readableBlocks
    .map((b) => b.text)
    .join(' ')
    .split(/\s+/)
    .filter(Boolean).length;

  const extraArticleMeta = [
    keywords ? `    <meta name="keywords" content="${escapeHtml(keywords)}" />` : '',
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

  const breadcrumbs = [
    { '@type': 'ListItem', position: 1, name: 'Portada', item: `${origin}/` },
  ];
  if (sectionName && sectionSlug) {
    breadcrumbs.push({
      '@type': 'ListItem',
      position: 2,
      name: sectionName,
      item: `${origin}/contenido/categories/${encodeURIComponent(sectionSlug)}`,
    });
  }
  breadcrumbs.push({
    '@type': 'ListItem',
    position: breadcrumbs.length + 1,
    name: plainHeadline,
    item: canonicalUrl,
  });

  const graph = [
    {
      '@type': 'NewsMediaOrganization',
      '@id': `${origin}/#organization`,
      name: DEFAULT_SITE_NAME,
      url: origin,
      email: 'noticieromedico@gmail.com',
      logo: { '@type': 'ImageObject', url: DEFAULT_LOGO_URL },
    },
    {
      '@type': ['NewsArticle', 'MedicalWebPage'],
      '@id': `${canonicalUrl}#article`,
      mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
      headline: plainHeadline.slice(0, 110),
      ...(subtitle ? { alternativeHeadline: subtitle } : {}),
      description,
      image: [imageUrl],
      ...(publishedTime ? { datePublished: publishedTime } : {}),
      ...(modifiedTime ? { dateModified: modifiedTime } : {}),
      inLanguage: 'es-EC',
      isAccessibleForFree: true,
      timeRequired: `PT${readingMinutes}M`,
      ...(sectionName ? { articleSection: sectionName } : {}),
      ...(keywords ? { keywords } : {}),
      ...(wordCount > 0 ? { wordCount } : {}),
      author: authorName.toLowerCase().includes('noticiero')
        ? { '@id': `${origin}/#organization` }
        : {
            '@type': 'Person',
            name: authorName,
            ...(authorRole ? { jobTitle: authorRole } : {}),
          },
      publisher: { '@id': `${origin}/#organization` },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: breadcrumbs,
    },
  ];

  const faqPairs = extractFaqPairs(readableBlocks);
  if (faqPairs.length > 0) {
    graph.push({
      '@type': 'FAQPage',
      mainEntity: faqPairs.map((f) => ({
        '@type': 'Question',
        name: f.question,
        acceptedAnswer: { '@type': 'Answer', text: f.answer },
      })),
    });
  }

  const jsonLdScript = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(
    /</g,
    '\\u003c',
  );

  const bodyHtml = readableBlocks
    .map((b) => `      <${b.tag}>${escapeHtml(b.text)}</${b.tag}>`)
    .join('\n');

  const html = `<!doctype html>
<html lang="es-EC" prefix="og: https://ogp.me/ns#">
  <head>
    <meta charset="utf-8" />
    <title>${safeTitle}</title>
    <meta name="robots" content="${isNoIndex ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1'}" />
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
    <meta property="og:image:alt" content="${safeHeadline}" />
${extraArticleMeta}

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${safeImage}" />

    <script type="application/ld+json">${jsonLdScript}</script>
  </head>
  <body>
    <main>
      <article>
        <header>
          ${sectionName ? `<p>${escapeHtml(sectionName)}</p>` : ''}
          <h1>${safeHeadline}</h1>
          ${subtitle ? `<p>${safeSubtitle}</p>` : ''}
          <p>Por ${escapeHtml(authorName)}${publishedTime ? ` · ${escapeHtml(publishedTime)}` : ''} · ${readingMinutes} min de lectura</p>
        </header>
        <img src="${safeImage}" alt="${safeHeadline}" />
        <p>${safeDesc}</p>
${bodyHtml}
        <footer>
          <p><a href="${safeUrl}">Ver publicación original en ${escapeHtml(DEFAULT_SITE_NAME)}</a></p>
        </footer>
      </article>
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
