/**
 * ============================================================================
 * Noticiero Médico Ecuador — Script ETL: Wix -> Supabase
 * ============================================================================
 * Migra de forma idempotente (re-ejecutable sin duplicar):
 *  1. Categorías (blog/v3/categories) -> public.categories
 *  2. Miembros / Autores (members/v1/members) -> public.authors
 *  3. Entradas de Blog (blog/v3/posts + tags + richContent + imágenes a blog-media) -> public.posts
 *  4. Contactos y Comunidad (contacts/v4/contacts + members) -> public.contacts
 *
 * Uso:
 *   node --env-file=.env scripts/migrate-wix.mjs --step=categories
 *   node --env-file=.env scripts/migrate-wix.mjs --step=authors
 *   node --env-file=.env scripts/migrate-wix.mjs --step=posts --limit=10
 *   node --env-file=.env scripts/migrate-wix.mjs --step=posts
 *   node --env-file=.env scripts/migrate-wix.mjs --step=contacts
 *   node --env-file=.env scripts/migrate-wix.mjs --step=sync
 *   node --env-file=.env scripts/migrate-wix.mjs --step=sync-latest --since=2026-11-25
 *   node --env-file=.env scripts/migrate-wix.mjs --step=sync-metrics
 *   node --env-file=.env scripts/migrate-wix.mjs --step=all
 *
 * Opciones adicionales:
 *   --limit=N          Limita el número de posts a migrar (ideal para prueba piloto)
 *   --offset=N         Salta los primeros N posts (para reanudar lotes grandes)
 *   --since=YYYY-MM-DD Re-sincroniza posts publicados desde esta fecha (además de todos los faltantes)
 *   --skip-media       Mantiene las URLs de Wix sin subir imágenes al bucket blog-media
 */

import { createClient } from '@supabase/supabase-js';

// ============================================================================
// CONFIGURACIÓN Y ARGUMENTOS CLI
// ============================================================================
const WIX_API_KEY = process.env.WIX_API_KEY?.trim();
const WIX_SITE_ID = process.env.WIX_SITE_ID?.trim();
const SUPABASE_URL = process.env.SUPABASE_URL?.trim();
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

if (!WIX_API_KEY || !WIX_SITE_ID || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error(
    '❌ Faltan variables en .env. Verifica WIX_API_KEY, WIX_SITE_ID, SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY.',
  );
  process.exit(1);
}

const args = Object.fromEntries(
  process.argv.slice(2).map((arg) => {
    const clean = arg.replace(/^--/, '');
    const [k, v] = clean.split('=');
    return [k, v ?? 'true'];
  }),
);

const STEP = args.step || 'all';
const LIMIT = args.limit ? parseInt(args.limit, 10) : null;
const OFFSET = args.offset ? parseInt(args.offset, 10) : 0;
const SINCE = args.since ? String(args.since).trim() : null;
const SKIP_MEDIA = args['skip-media'] === 'true';

const WIX_HEADERS = {
  Authorization: WIX_API_KEY,
  'wix-site-id': WIX_SITE_ID,
  'Content-Type': 'application/json',
};

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const MEDIA_BUCKET = 'blog-media';
const uploadedMediaCache = new Map();

// ============================================================================
// UTILIDADES GENERALES Y CLIENTE WIX CON REINTENTOS
// ============================================================================
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function wixPost(endpoint, body, retries = 3) {
  const url = `https://www.wixapis.com${endpoint}`;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: WIX_HEADERS,
        body: JSON.stringify(body),
      });
      if (res.status === 429 || res.status >= 500) {
        const wait = attempt * 1500;
        console.warn(`⚠️ Wix ${res.status} en ${endpoint}, reintentando en ${wait}ms...`);
        await sleep(wait);
        continue;
      }
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(`Wix ${res.status} en ${endpoint}: ${json.message || JSON.stringify(json)}`);
      }
      return json;
    } catch (err) {
      if (attempt === retries) throw err;
      await sleep(attempt * 1200);
    }
  }
}

/**
 * Convierte cualquier referencia Wix Media (wix:image://v1/..., mediaId o URL) en URL descargable.
 */
function resolveWixImageUrl(srcOrId) {
  if (!srcOrId) return null;
  if (typeof srcOrId === 'object') {
    if (srcOrId.url && srcOrId.url.startsWith('http')) return srcOrId.url;
    if (srcOrId.id) return resolveWixImageUrl(srcOrId.id);
    if (srcOrId.src) return resolveWixImageUrl(srcOrId.src);
    return null;
  }
  const str = String(srcOrId).trim();
  if (!str) return null;
  if (str.startsWith('http://') || str.startsWith('https://')) return str;
  if (str.startsWith('wix:image://v1/')) {
    const rest = str.replace('wix:image://v1/', '');
    const mediaId = rest.split('/')[0];
    return `https://static.wixstatic.com/media/${mediaId}`;
  }
  if (/^[a-f0-9]+_[a-f0-9]+~mv2\./i.test(str) || str.includes('~mv2.')) {
    return `https://static.wixstatic.com/media/${str}`;
  }
  return null;
}

/**
 * Descarga una imagen de Wix y la sube al bucket público 'blog-media' en Supabase Storage.
 */
async function mirrorImageToSupabase(wixImageRef, folder = 'posts') {
  const sourceUrl = resolveWixImageUrl(wixImageRef);
  if (!sourceUrl) return null;
  if (SKIP_MEDIA) return sourceUrl;
  if (uploadedMediaCache.has(sourceUrl)) return uploadedMediaCache.get(sourceUrl);

  try {
    const fileNameRaw = sourceUrl.split('/media/')[1]?.split('/')[0] || `img-${Date.now()}.jpg`;
    const safeFileName = fileNameRaw.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storagePath = `wix/${folder}/${safeFileName}`;

    const res = await fetch(sourceUrl);
    if (!res.ok) {
      uploadedMediaCache.set(sourceUrl, sourceUrl);
      return sourceUrl;
    }

    const contentType = res.headers.get('content-type') || 'image/jpeg';
    const arrayBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);

    const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(storagePath, buffer, {
      contentType,
      upsert: true,
    });

    if (error) {
      console.warn(`⚠️ No se pudo subir ${safeFileName} a ${MEDIA_BUCKET}: ${error.message}`);
      uploadedMediaCache.set(sourceUrl, sourceUrl);
      return sourceUrl;
    }

    const { data } = supabase.storage.from(MEDIA_BUCKET).getPublicUrl(storagePath);
    uploadedMediaCache.set(sourceUrl, data.publicUrl);
    return data.publicUrl;
  } catch (err) {
    console.warn(`⚠️ Error reflejando imagen ${sourceUrl}: ${err.message}`);
    uploadedMediaCache.set(sourceUrl, sourceUrl);
    return sourceUrl;
  }
}

// ============================================================================
// CONVERSOR WIX RICH CONTENT (RICOS JSON) -> HTML SEMÁNTICO + MARKDOWN
// ============================================================================
function renderTextNode(node) {
  const textData = node.textData;
  if (!textData) return { html: '', md: '' };

  let html = escapeHtml(textData.text || '');
  let md = textData.text || '';
  const decorations = textData.decorations || [];

  for (const dec of decorations) {
    switch (dec.type) {
      case 'BOLD':
        html = `<strong>${html}</strong>`;
        md = `**${md}**`;
        break;
      case 'ITALIC':
        html = `<em>${html}</em>`;
        md = `*${md}*`;
        break;
      case 'UNDERLINE':
        html = `<u>${html}</u>`;
        break;
      case 'COLOR': {
        const styles = [];
        if (dec.colorData?.foreground) styles.push(`color:${dec.colorData.foreground}`);
        if (dec.colorData?.background) styles.push(`background-color:${dec.colorData.background}`);
        if (styles.length) html = `<span style="${styles.join(';')}">${html}</span>`;
        break;
      }
      case 'FONT_SIZE': {
        const val = dec.fontSizeData?.value;
        const unit = (dec.fontSizeData?.unit || 'PX').toLowerCase();
        if (val) html = `<span style="font-size:${val}${unit}">${html}</span>`;
        break;
      }
      case 'LINK': {
        const href = dec.linkData?.link?.url || '';
        if (href) {
          html = `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${html}</a>`;
          md = `[${md}](${href})`;
        }
        break;
      }
      case 'ANCHOR':
        break;
      default:
        break;
    }
  }

  return { html, md };
}

async function renderNodes(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return { html: '', md: '' };
  const htmlParts = [];
  const mdParts = [];

  for (const node of nodes) {
    switch (node.type) {
      case 'TEXT': {
        const r = renderTextNode(node);
        htmlParts.push(r.html);
        mdParts.push(r.md);
        break;
      }

      case 'PARAGRAPH': {
        const inner = await renderNodes(node.nodes);
        const align = node.paragraphData?.textStyle?.textAlignment;
        const alignAttr =
          align && align !== 'AUTO' && align !== 'LEFT'
            ? ` style="text-align:${align.toLowerCase()}"`
            : '';
        if (inner.html.trim()) {
          htmlParts.push(`<p${alignAttr}>${inner.html}</p>`);
          mdParts.push(`${inner.md}\n`);
        }
        break;
      }

      case 'HEADING': {
        const level = Math.min(6, Math.max(2, node.headingData?.level || 2));
        const inner = await renderNodes(node.nodes);
        if (inner.html.trim()) {
          htmlParts.push(`<h${level}>${inner.html}</h${level}>`);
          mdParts.push(`${'#'.repeat(level)} ${inner.md}\n`);
        }
        break;
      }

      case 'BLOCKQUOTE': {
        const inner = await renderNodes(node.nodes);
        if (inner.html.trim()) {
          htmlParts.push(`<blockquote>${inner.html}</blockquote>`);
          mdParts.push(`> ${inner.md.trim()}\n`);
        }
        break;
      }

      case 'BULLETED_LIST': {
        const inner = await renderNodes(node.nodes);
        htmlParts.push(`<ul>${inner.html}</ul>`);
        mdParts.push(`${inner.md}\n`);
        break;
      }

      case 'ORDERED_LIST': {
        const inner = await renderNodes(node.nodes);
        htmlParts.push(`<ol>${inner.html}</ol>`);
        mdParts.push(`${inner.md}\n`);
        break;
      }

      case 'LIST_ITEM': {
        const inner = await renderNodes(node.nodes);
        htmlParts.push(`<li>${inner.html}</li>`);
        mdParts.push(`- ${inner.md.trim()}`);
        break;
      }

      case 'IMAGE': {
        const imgData = node.imageData;
        const srcUrl = await mirrorImageToSupabase(imgData?.image?.src, 'inline');
        const alt = escapeHtml(imgData?.altText || imgData?.caption || '');
        const caption = imgData?.caption ? `<figcaption>${escapeHtml(imgData.caption)}</figcaption>` : '';
        if (srcUrl) {
          htmlParts.push(`<figure><img src="${srcUrl}" alt="${alt}" loading="lazy" />${caption}</figure>`);
          mdParts.push(`![${imgData?.altText || ''}](${srcUrl})\n`);
        }
        break;
      }

      case 'GALLERY': {
        const items = node.galleryData?.items || [];
        for (const item of items) {
          const srcUrl = await mirrorImageToSupabase(item?.image?.media?.src, 'inline');
          const alt = escapeHtml(item?.altText || item?.title || '');
          const caption = item?.title ? `<figcaption>${escapeHtml(item.title)}</figcaption>` : '';
          if (srcUrl) {
            htmlParts.push(`<figure><img src="${srcUrl}" alt="${alt}" loading="lazy" />${caption}</figure>`);
            mdParts.push(`![${item?.title || ''}](${srcUrl})\n`);
          }
        }
        break;
      }

      case 'TABLE': {
        const rowsHtml = [];
        for (const row of node.nodes || []) {
          const cellsHtml = [];
          for (const cell of row.nodes || []) {
            const inner = await renderNodes(cell.nodes);
            cellsHtml.push(`<td>${inner.html}</td>`);
          }
          rowsHtml.push(`<tr>${cellsHtml.join('')}</tr>`);
        }
        htmlParts.push(`<table><tbody>${rowsHtml.join('')}</tbody></table>`);
        break;
      }

      case 'DIVIDER':
        htmlParts.push('<hr />');
        mdParts.push('---\n');
        break;

      case 'VIDEO': {
        const videoUrl = node.videoData?.video?.src?.url || '';
        if (videoUrl) {
          htmlParts.push(
            `<p><a href="${escapeHtml(videoUrl)}" target="_blank" rel="noopener noreferrer">Ver video adjunto</a></p>`,
          );
          mdParts.push(`[Video](${videoUrl})\n`);
        }
        break;
      }

      case 'LINK_PREVIEW': {
        const lp = node.linkPreviewData;
        const href = lp?.link?.url || '';
        const title = lp?.title || href;
        if (href) {
          htmlParts.push(
            `<p><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(title)}</a></p>`,
          );
          mdParts.push(`[${title}](${href})\n`);
        }
        break;
      }

      case 'HTML': {
        const raw = node.htmlData?.html;
        if (raw) htmlParts.push(raw);
        break;
      }

      default: {
        if (Array.isArray(node.nodes) && node.nodes.length > 0) {
          const inner = await renderNodes(node.nodes);
          htmlParts.push(inner.html);
          mdParts.push(inner.md);
        }
        break;
      }
    }
  }

  return {
    html: htmlParts.join('\n'),
    md: mdParts.join('\n'),
  };
}

// ============================================================================
// PASO 1: MIGRAR CATEGORÍAS
// ============================================================================
async function migrateCategories() {
  console.log('\n📂 [PASO 1] Migrando categorías desde Wix...');
  let offset = 0;
  const pageSize = 50;
  const allCats = [];

  while (true) {
    const res = await wixPost('/blog/v3/categories/query', {
      query: { paging: { limit: pageSize, offset } },
    });
    const batch = res.categories || [];
    allCats.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  console.log(`   Encontradas ${allCats.length} categorías en Wix.`);

  const primaryNames = new Set([
    'ciencia y tecnología',
    'editorial',
    'gremiales',
    'noticias',
    'coleccionable',
    'consulta externa',
    'actualidad',
    'salud mental',
  ]);

  let ok = 0;
  for (let i = 0; i < allCats.length; i++) {
    const c = allCats[i];
    const name = (c.label || c.title || 'Sin categoría').trim();
    const slug = (c.slug || slugify(name)).toLowerCase();
    const lower = name.toLowerCase();
    const isPrimary = primaryNames.has(lower);
    const isSpecial = lower.includes('especial') || lower.includes('diabetes') || lower.includes('hipertensi');

    const payload = {
      wix_id: c.id,
      name,
      slug,
      description: c.description || null,
      display_order: typeof c.displayPosition === 'number' ? c.displayPosition + 1 : i + 1,
      is_primary_nav: isPrimary,
      is_special: isSpecial,
      show_on_home: isPrimary || lower === 'diadiabetes' || lower === 'día mundial de la diabetes',
      home_layout: lower === 'gremiales' || lower === 'editorial' ? 'featured' : isSpecial ? 'special' : 'grid-3',
      home_posts_limit: lower === 'gremiales' || lower === 'editorial' ? 1 : 3,
      seo_title: c.title || name,
      seo_description: c.description || null,
    };

    const { error } = await supabase
      .from('categories')
      .upsert(payload, { onConflict: 'wix_id' });

    if (error) {
      // Si el slug ya existía sin wix_id, actualizarlo por slug
      const retry = await supabase
        .from('categories')
        .upsert(payload, { onConflict: 'slug' });
      if (retry.error) {
        console.error(`   ❌ Categoría "${name}": ${retry.error.message}`);
        continue;
      }
    }
    ok++;
  }

  console.log(`✅ Categorías migradas correctamente: ${ok}/${allCats.length}`);
}

// ============================================================================
// PASO 2: MIGRAR AUTORES / MIEMBROS
// ============================================================================
async function migrateAuthors() {
  console.log('\n✍️  [PASO 2] Migrando autores / miembros desde Wix...');
  let offset = 0;
  const pageSize = 100;
  const allMembers = [];

  while (true) {
    const res = await wixPost('/members/v1/members/query', {
      query: { paging: { limit: pageSize, offset } },
    });
    const batch = res.members || [];
    allMembers.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  console.log(`   Encontrados ${allMembers.length} miembros en Wix.`);

  // Asegurar autor editorial por defecto
  await supabase.from('authors').upsert(
    {
      full_name: 'Noticiero Médico',
      slug: 'noticiero-medico',
      role_title: 'Redacción Científica',
      bio: 'Equipo editorial de Noticiero Médico Ecuador.',
      avatar_url: '/images/author-noticiero-medico.jpg',
    },
    { onConflict: 'slug' },
  );

  let ok = 0;
  for (const m of allMembers) {
    const nickname = m.profile?.nickname?.trim();
    if (!nickname) continue;
    const slug = m.profile?.slug || `${slugify(nickname)}-${m.id.slice(0, 6)}`;
    const avatar = await mirrorImageToSupabase(m.profile?.photo?.url, 'avatars');

    const payload = {
      wix_member_id: m.id,
      full_name: nickname,
      slug,
      role_title: m.profile?.title || null,
      avatar_url: avatar || '/images/author-noticiero-medico.jpg',
    };

    const { error } = await supabase
      .from('authors')
      .upsert(payload, { onConflict: 'wix_member_id' });

    if (error) {
      await supabase.from('authors').upsert(payload, { onConflict: 'slug' });
    }
    ok++;
  }

  console.log(`✅ Autores migrados correctamente: ${ok}`);
}

// ============================================================================
// PASO 3: MIGRAR ENTRADAS DE BLOG (POSTS + TAGS + RICH CONTENT + IMÁGENES)
// ============================================================================
async function fetchAllWixTagsMap() {
  const tagMap = new Map();
  let offset = 0;
  const pageSize = 100;

  while (true) {
    const res = await wixPost('/blog/v3/tags/query', {
      query: { paging: { limit: pageSize, offset } },
    });
    const batch = res.tags || [];
    for (const t of batch) {
      if (t.id && t.label) tagMap.set(t.id, t.label.trim().toLowerCase());
    }
    if (batch.length < pageSize) break;
    offset += pageSize;
  }
  return tagMap;
}

function extractSeoFromWix(seoData) {
  const tags = seoData?.tags || [];
  let seoTitle = null;
  let seoDesc = null;
  let seoKeywords = null;
  let seoCanonical = null;
  let seoNoIndex = false;

  for (const t of tags) {
    if (t.type === 'title' && t.children) seoTitle = t.children;
    if (t.type === 'meta' && t.props?.name === 'description') seoDesc = t.props.content;
    if (t.type === 'meta' && t.props?.name === 'keywords') seoKeywords = t.props.content;
    if (t.type === 'meta' && t.props?.name === 'robots' && /noindex/i.test(t.props.content || '')) {
      seoNoIndex = true;
    }
    if (t.type === 'link' && t.props?.rel === 'canonical') seoCanonical = t.props.href;
  }
  return { seoTitle, seoDesc, seoKeywords, seoCanonical, seoNoIndex };
}

async function migratePosts() {
  console.log(
    `\n📰 [PASO 3] Migrando entradas de blog desde Wix... (offset=${OFFSET}, limit=${LIMIT ?? 'TODOS'}, skipMedia=${SKIP_MEDIA})`,
  );

  // Cargar diccionarios locales para mapear IDs de Wix -> UUIDs de Supabase
  const [{ data: cats }, { data: authors }, tagMap] = await Promise.all([
    supabase.from('categories').select('id, wix_id, slug'),
    supabase.from('authors').select('id, wix_member_id, slug'),
    fetchAllWixTagsMap(),
  ]);

  const catByWixId = new Map((cats || []).filter((c) => c.wix_id).map((c) => [c.wix_id, c.id]));
  const authorByWixId = new Map(
    (authors || []).filter((a) => a.wix_member_id).map((a) => [a.wix_member_id, a.id]),
  );
  const defaultAuthorId = (authors || []).find((a) => a.slug === 'noticiero-medico')?.id ?? null;

  console.log(
    `   Diccionarios listos: ${catByWixId.size} categorías, ${authorByWixId.size} autores, ${tagMap.size} etiquetas.`,
  );

  let currentOffset = OFFSET;
  const pageSize = 50;
  let processed = 0;
  let succeeded = 0;
  let failed = 0;

  while (true) {
    const remaining = LIMIT ? LIMIT - processed : pageSize;
    if (LIMIT && remaining <= 0) break;
    const fetchLimit = Math.min(pageSize, remaining);

    const res = await wixPost('/blog/v3/posts/query', {
      query: {
        paging: { limit: fetchLimit, offset: currentOffset },
        sort: [{ fieldName: 'firstPublishedDate', order: 'DESC' }],
      },
      fieldsets: ['RICH_CONTENT', 'CONTENT_TEXT', 'URL', 'METRICS', 'SEO'],
    });

    const batch = res.posts || [];
    if (batch.length === 0) break;

    for (const p of batch) {
      processed++;
      try {
        // 1. Convertir richContent a HTML + Markdown (y subir imágenes inline si aplica)
        let contentHtml = '';
        let contentMd = p.contentText || '';

        if (p.richContent?.nodes?.length) {
          const rendered = await renderNodes(p.richContent.nodes);
          contentHtml = rendered.html;
          if (rendered.md.trim()) contentMd = rendered.md;
        }

        if (!contentHtml.trim()) {
          const fallbackParagraphs = (p.contentText || p.excerpt || '')
            .split(/\n+/)
            .filter(Boolean)
            .map((line) => `<p>${escapeHtml(line)}</p>`)
            .join('\n');
          contentHtml = fallbackParagraphs || '<p></p>';
        }

        // 2. Imagen de portada
        const rawCover =
          p.media?.wixMedia?.image?.url ||
          p.media?.wixMedia?.image?.id ||
          p.coverMedia?.image?.url ||
          p.coverMedia?.image?.id ||
          null;
        const coverUrl = (await mirrorImageToSupabase(rawCover, 'covers')) || '/images/posts/og-hero.jpg';

        // 3. Categoría, autor y etiquetas
        const firstCatWixId = (p.categoryIds || [])[0];
        const categoryId = firstCatWixId ? (catByWixId.get(firstCatWixId) ?? null) : null;
        const authorId = (p.memberId && authorByWixId.get(p.memberId)) || defaultAuthorId;

        const tagNames = new Set();
        for (const tid of p.tagIds || []) {
          const lbl = tagMap.get(tid);
          if (lbl) tagNames.add(lbl);
        }
        for (const h of p.hashtags || []) {
          if (h) tagNames.add(String(h).replace(/^#/, '').trim().toLowerCase());
        }

        // 4. SEO
        const seo = extractSeoFromWix(p.seoData);
        const slug = (p.slug || slugify(p.title || p.id)).trim();
        const excerpt = (p.excerpt || p.contentText || p.title || '').slice(0, 320).trim();

        const payload = {
          wix_id: p.id,
          title: (p.title || 'Sin título').trim(),
          slug,
          excerpt,
          content_html: contentHtml,
          content_markdown: contentMd,
          wix_rich_content: p.richContent || null,
          cover_image_url: coverUrl,
          author_id: authorId,
          category_id: categoryId,
          tags: [...tagNames],
          reading_time_minutes: Math.max(1, Number(p.minutesToRead) || 3),
          views_count: Number(p.metrics?.views) || 0,
          likes_count: Number(p.metrics?.likes) || 0,
          is_featured: Boolean(p.featured || p.pinned),
          is_published: true,
          seo_title: seo.seoTitle,
          seo_description: seo.seoDesc,
          seo_keywords: seo.seoKeywords,
          seo_canonical_url: seo.seoCanonical,
          seo_no_index: seo.seoNoIndex,
          published_at: p.firstPublishedDate || new Date().toISOString(),
          updated_at: p.lastPublishedDate || p.firstPublishedDate || new Date().toISOString(),
        };

        const { error } = await supabase.from('posts').upsert(payload, { onConflict: 'wix_id' });
        if (error) {
          // Manejo de colisión de slug (p. ej. títulos duplicados en Wix)
          if (error.code === '23505' && error.message.includes('slug')) {
            payload.slug = `${slug}-${p.id.slice(0, 6)}`;
            const retry = await supabase.from('posts').upsert(payload, { onConflict: 'wix_id' });
            if (retry.error) throw new Error(retry.error.message);
          } else {
            throw new Error(error.message);
          }
        }
        succeeded++;
      } catch (err) {
        failed++;
        console.error(`   ❌ Error en post [${p.id}] "${p.title}": ${err.message}`);
      }

      if (processed % 10 === 0 || (LIMIT && processed === LIMIT)) {
        console.log(
          `   Progreso posts: ${processed} procesados | ✅ ${succeeded} ok | ❌ ${failed} errores (offset actual: ${currentOffset + batch.length})`,
        );
      }
    }

    if (batch.length < fetchLimit) break;
    currentOffset += batch.length;
  }

  console.log(`\n✅ Migración de entradas finalizada: ${succeeded} exitosas, ${failed} con error.`);
}

// ============================================================================
// PASO 4: MIGRAR CONTACTOS Y MIEMBROS DE COMUNIDAD (CRM)
// ============================================================================
async function migrateContacts() {
  console.log('\n👥 [PASO 4] Migrando contactos y comunidad desde Wix...');

  // Cargar mapa de miembros indexado por contactId
  const membersByContactId = new Map();
  let mOffset = 0;
  while (true) {
    const res = await wixPost('/members/v1/members/query', {
      query: { paging: { limit: 100, offset: mOffset } },
    });
    const batch = res.members || [];
    for (const m of batch) {
      if (m.contactId) membersByContactId.set(m.contactId, m);
    }
    if (batch.length < 100) break;
    mOffset += 100;
  }

  let offset = 0;
  const pageSize = 100;
  let ok = 0;
  let failed = 0;

  while (true) {
    const res = await wixPost('/contacts/v4/contacts/query', {
      query: { paging: { limit: pageSize, offset } },
    });
    const batch = res.contacts || [];
    if (batch.length === 0) break;

    for (const c of batch) {
      const email = c.primaryInfo?.email || c.primaryEmail?.email || null;
      const member = membersByContactId.get(c.id);
      const rawStatus = c.primaryEmail?.subscriptionStatus || 'NOT_SET';
      const validStatuses = new Set(['SUBSCRIBED', 'UNSUBSCRIBED', 'PENDING', 'NOT_SET']);

      const rawLabels = c.info?.labelKeys;
      const labels = Array.isArray(rawLabels)
        ? rawLabels
        : Array.isArray(rawLabels?.items)
          ? rawLabels.items
          : [];

      const payload = {
        wix_contact_id: c.id,
        wix_member_id: member?.id || c.memberInfo?.memberId || null,
        email: email ? email.trim().toLowerCase() : null,
        first_name: c.info?.name?.first || null,
        last_name: c.info?.name?.last || null,
        phone: c.primaryInfo?.phone || null,
        subscription_status: validStatuses.has(rawStatus) ? rawStatus : 'NOT_SET',
        labels,
        source: 'wix_etl',
        is_community_member: Boolean(member || c.memberInfo?.memberId),
        member_nickname: member?.profile?.nickname || null,
        member_slug: member?.profile?.slug || null,
        avatar_url:
          member?.profile?.photo?.url ||
          (typeof c.picture?.image === 'string' ? c.picture.image : c.picture?.image?.url) ||
          null,
        member_status: member?.status || null,
        wix_created_at: c.createdDate || null,
      };

      const { error } = await supabase
        .from('contacts')
        .upsert(payload, { onConflict: 'wix_contact_id' });

      if (error) {
        // Si otro contacto de Wix ya tenía el mismo email, guardamos sin email duplicado
        if (error.code === '23505' && error.message.includes('email')) {
          payload.email = null;
          const retry = await supabase
            .from('contacts')
            .upsert(payload, { onConflict: 'wix_contact_id' });
          if (!retry.error) {
            ok++;
            continue;
          }
        }
        failed++;
        console.error(`   ❌ Contacto [${c.id}]: ${error.message}`);
      } else {
        ok++;
      }
    }

    if (batch.length < pageSize) break;
    offset += batch.length;
  }

  console.log(`✅ Contactos migrados correctamente: ${ok} ok, ${failed} con error.`);
}

// ============================================================================
// SINCRONIZACIÓN INCREMENTAL (NUEVAS CATEGORÍAS + POSTS NUEVOS + MÉTRICAS)
// ============================================================================
async function fetchAllSupabasePostsLight() {
  const rows = [];
  const pageSize = 1000;
  for (let page = 0; page < 10; page++) {
    const { data, error } = await supabase
      .from('posts')
      .select('id, wix_id, slug, views_count, likes_count, reading_time_minutes, published_at')
      .range(page * pageSize, page * pageSize + pageSize - 1);
    if (error) throw new Error(`Error leyendo posts existentes en Supabase: ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < pageSize) break;
  }
  return rows;
}

/**
 * Inserta ÚNICAMENTE categorías nuevas de Wix que aún no existen en Supabase,
 * sin sobrescribir orden, visibilidad en inicio, límites ni destacados del admin.
 */
async function syncNewCategoriesOnly() {
  console.log('\n📂 [SYNC] Verificando categorías nuevas en Wix (preservando ajustes del admin)...');
  let offset = 0;
  const pageSize = 50;
  const allCats = [];

  while (true) {
    const res = await wixPost('/blog/v3/categories/query', {
      query: { paging: { limit: pageSize, offset } },
    });
    const batch = res.categories || [];
    allCats.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  const { data: existingCats } = await supabase
    .from('categories')
    .select('id, wix_id, slug, display_order');
  const existingByWix = new Set((existingCats || []).filter((c) => c.wix_id).map((c) => c.wix_id));
  const existingBySlug = new Set((existingCats || []).map((c) => String(c.slug || '').toLowerCase()));
  let maxOrder = (existingCats || []).reduce((m, c) => Math.max(m, Number(c.display_order) || 0), 0);

  let inserted = 0;
  let linkedWixId = 0;

  for (const c of allCats) {
    const name = (c.label || c.title || 'Sin categoría').trim();
    const slug = (c.slug || slugify(name)).toLowerCase();

    if (existingByWix.has(c.id)) continue;

    if (existingBySlug.has(slug)) {
      // Solo enlazar wix_id si ya existía por slug sin tocar ajustes visuales
      const match = (existingCats || []).find((ec) => String(ec.slug || '').toLowerCase() === slug);
      if (match && !match.wix_id) {
        await supabase.from('categories').update({ wix_id: c.id }).eq('id', match.id);
        linkedWixId++;
      }
      continue;
    }

    const lower = name.toLowerCase();
    const isSpecial =
      lower.includes('especial') || lower.includes('diabetes') || lower.includes('hipertensi');
    maxOrder++;

    const { error } = await supabase.from('categories').insert({
      wix_id: c.id,
      name,
      slug,
      description: c.description || null,
      display_order: maxOrder,
      is_primary_nav: false,
      is_special: isSpecial,
      show_on_home: false,
      home_layout: isSpecial ? 'special' : 'grid-3',
      home_posts_limit: 3,
      seo_title: c.title || name,
      seo_description: c.description || null,
    });
    if (!error) {
      inserted++;
      console.log(`   ➕ Nueva categoría sincronizada: "${name}" (${slug})`);
    }
  }

  console.log(
    `✅ Categorías verificadas: ${inserted} nuevas insertadas, ${linkedWixId} enlazadas por slug (sin modificar ajustes existentes).`,
  );
}

/**
 * Trae desde Wix únicamente las entradas nuevas que faltan en Supabase (y opcionalmente
 * las publicadas desde --since=YYYY-MM-DD), reflejando sus imágenes en blog-media.
 */
async function syncLatestPosts() {
  const sinceTs = SINCE ? new Date(SINCE).getTime() : null;
  console.log(
    `\n📰 [SYNC] Importando entradas nuevas desde Wix... (since=${SINCE ?? 'solo faltantes'}, skipMedia=${SKIP_MEDIA})`,
  );

  const [existingPosts, { data: cats }, { data: authors }, tagMap] = await Promise.all([
    fetchAllSupabasePostsLight(),
    supabase.from('categories').select('id, wix_id, slug'),
    supabase.from('authors').select('id, wix_member_id, slug'),
    fetchAllWixTagsMap(),
  ]);

  const existingWixIds = new Set(existingPosts.filter((p) => p.wix_id).map((p) => p.wix_id));
  const catByWixId = new Map((cats || []).filter((c) => c.wix_id).map((c) => [c.wix_id, c.id]));
  const authorByWixId = new Map(
    (authors || []).filter((a) => a.wix_member_id).map((a) => [a.wix_member_id, a.id]),
  );
  const defaultAuthorId = (authors || []).find((a) => a.slug === 'noticiero-medico')?.id ?? null;

  console.log(
    `   En Supabase: ${existingPosts.length} posts (${existingWixIds.size} con wix_id). Revisando nuevos en Wix...`,
  );

  let currentOffset = 0;
  const pageSize = 50;
  let consecutiveCleanPages = 0;
  let insertedOrUpdated = 0;
  let failed = 0;
  const syncedTitles = [];

  while (true) {
    const res = await wixPost('/blog/v3/posts/query', {
      query: {
        paging: { limit: pageSize, offset: currentOffset },
        sort: [{ fieldName: 'firstPublishedDate', order: 'DESC' }],
      },
      fieldsets: ['RICH_CONTENT', 'CONTENT_TEXT', 'URL', 'METRICS', 'SEO'],
    });

    const batch = res.posts || [];
    if (batch.length === 0) break;

    let pageTouched = 0;
    let oldestInPageTs = Number.POSITIVE_INFINITY;

    for (const p of batch) {
      const pubTs = p.firstPublishedDate ? new Date(p.firstPublishedDate).getTime() : 0;
      if (pubTs && pubTs < oldestInPageTs) oldestInPageTs = pubTs;

      const isMissing = !existingWixIds.has(p.id);
      const isInSinceWindow = Boolean(sinceTs && pubTs >= sinceTs);
      if (!isMissing && !isInSinceWindow) continue;

      pageTouched++;
      try {
        let contentHtml = '';
        let contentMd = p.contentText || '';

        if (p.richContent?.nodes?.length) {
          const rendered = await renderNodes(p.richContent.nodes);
          contentHtml = rendered.html;
          if (rendered.md.trim()) contentMd = rendered.md;
        }

        if (!contentHtml.trim()) {
          const fallbackParagraphs = (p.contentText || p.excerpt || '')
            .split(/\n+/)
            .filter(Boolean)
            .map((line) => `<p>${escapeHtml(line)}</p>`)
            .join('\n');
          contentHtml = fallbackParagraphs || '<p></p>';
        }

        const rawCover =
          p.media?.wixMedia?.image?.url ||
          p.media?.wixMedia?.image?.id ||
          p.coverMedia?.image?.url ||
          p.coverMedia?.image?.id ||
          null;
        const coverUrl =
          (await mirrorImageToSupabase(rawCover, 'covers')) || '/images/posts/og-hero.jpg';

        const firstCatWixId = (p.categoryIds || [])[0];
        const categoryId = firstCatWixId ? (catByWixId.get(firstCatWixId) ?? null) : null;
        const authorId = (p.memberId && authorByWixId.get(p.memberId)) || defaultAuthorId;

        const tagNames = new Set();
        for (const tid of p.tagIds || []) {
          const lbl = tagMap.get(tid);
          if (lbl) tagNames.add(lbl);
        }
        for (const h of p.hashtags || []) {
          if (h) tagNames.add(String(h).replace(/^#/, '').trim().toLowerCase());
        }

        const seo = extractSeoFromWix(p.seoData);
        const slug = (p.slug || slugify(p.title || p.id)).trim();
        const excerpt = (p.excerpt || p.contentText || p.title || '').slice(0, 320).trim();

        const payload = {
          wix_id: p.id,
          title: (p.title || 'Sin título').trim(),
          slug,
          excerpt,
          content_html: contentHtml,
          content_markdown: contentMd,
          wix_rich_content: p.richContent || null,
          cover_image_url: coverUrl,
          author_id: authorId,
          category_id: categoryId,
          tags: [...tagNames],
          reading_time_minutes: Math.max(1, Number(p.minutesToRead) || 3),
          views_count: Number(p.metrics?.views) || 0,
          likes_count: Number(p.metrics?.likes) || 0,
          is_featured: Boolean(p.featured || p.pinned),
          is_published: true,
          seo_title: seo.seoTitle,
          seo_description: seo.seoDesc,
          seo_keywords: seo.seoKeywords,
          seo_canonical_url: seo.seoCanonical,
          seo_no_index: seo.seoNoIndex,
          published_at: p.firstPublishedDate || new Date().toISOString(),
          updated_at: p.lastPublishedDate || p.firstPublishedDate || new Date().toISOString(),
        };

        const { error } = await supabase.from('posts').upsert(payload, { onConflict: 'wix_id' });
        if (error) {
          if (error.code === '23505' && error.message.includes('slug')) {
            payload.slug = `${slug}-${p.id.slice(0, 6)}`;
            const retry = await supabase.from('posts').upsert(payload, { onConflict: 'wix_id' });
            if (retry.error) throw new Error(retry.error.message);
          } else {
            throw new Error(error.message);
          }
        }
        existingWixIds.add(p.id);
        insertedOrUpdated++;
        syncedTitles.push(`${p.firstPublishedDate?.slice(0, 10) || 'sin-fecha'} | ${payload.title}`);
      } catch (err) {
        failed++;
        console.error(`   ❌ Error sincronizando post [${p.id}] "${p.title}": ${err.message}`);
      }
    }

    if (pageTouched === 0) {
      consecutiveCleanPages++;
      if (!sinceTs || oldestInPageTs < sinceTs) {
        if (consecutiveCleanPages >= 2) break;
      }
    } else {
      consecutiveCleanPages = 0;
    }

    if (batch.length < pageSize) break;
    currentOffset += batch.length;
  }

  console.log(`✅ Entradas nuevas/recientes sincronizadas: ${insertedOrUpdated} ok, ${failed} con error.`);
  if (syncedTitles.length > 0) {
    console.log('   Detalle de entradas sincronizadas:');
    for (const line of syncedTitles.slice(0, 40)) {
      console.log(`    • ${line}`);
    }
    if (syncedTitles.length > 40) {
      console.log(`    ... y ${syncedTitles.length - 40} más.`);
    }
  }
}

/**
 * Actualiza masivamente las métricas (vistas, me gusta, tiempo de lectura) de TODAS
 * las entradas en Supabase consultando Wix en modo ligero (sin descargar richContent).
 */
async function syncMetrics() {
  console.log('\n📊 [SYNC] Actualizando vistas, me gusta y tiempo de lectura desde Wix...');
  const existingPosts = await fetchAllSupabasePostsLight();
  const byWixId = new Map(existingPosts.filter((p) => p.wix_id).map((p) => [p.wix_id, p]));

  let offset = 0;
  const pageSize = 100;
  let scanned = 0;
  const pendingUpdates = [];

  while (true) {
    const res = await wixPost('/blog/v3/posts/query', {
      query: {
        paging: { limit: pageSize, offset },
        sort: [{ fieldName: 'firstPublishedDate', order: 'DESC' }],
      },
      fieldsets: ['METRICS'],
    });
    const batch = res.posts || [];
    if (batch.length === 0) break;

    for (const p of batch) {
      scanned++;
      const current = byWixId.get(p.id);
      if (!current) continue;

      const wixViews = Math.max(0, Number(p.metrics?.views) || 0);
      const wixLikes = Math.max(0, Number(p.metrics?.likes) || 0);
      const wixMinutes = Math.max(1, Number(p.minutesToRead) || Number(current.reading_time_minutes) || 3);

      const nextViews = Math.max(Number(current.views_count) || 0, wixViews);
      const nextLikes = Math.max(Number(current.likes_count) || 0, wixLikes);

      if (
        nextViews !== (Number(current.views_count) || 0) ||
        nextLikes !== (Number(current.likes_count) || 0) ||
        wixMinutes !== (Number(current.reading_time_minutes) || 0)
      ) {
        pendingUpdates.push({
          id: current.id,
          views_count: nextViews,
          likes_count: nextLikes,
          reading_time_minutes: wixMinutes,
          deltaViews: nextViews - (Number(current.views_count) || 0),
        });
      }
    }

    if (batch.length < pageSize) break;
    offset += batch.length;
  }

  console.log(
    `   Escaneados ${scanned} posts en Wix. Entradas con métricas por actualizar: ${pendingUpdates.length}.`,
  );

  let updated = 0;
  let errors = 0;
  let totalViewsAdded = 0;
  const concurrency = 15;

  for (let i = 0; i < pendingUpdates.length; i += concurrency) {
    const chunk = pendingUpdates.slice(i, i + concurrency);
    const results = await Promise.all(
      chunk.map((item) =>
        supabase
          .from('posts')
          .update({
            views_count: item.views_count,
            likes_count: item.likes_count,
            reading_time_minutes: item.reading_time_minutes,
          })
          .eq('id', item.id),
      ),
    );
    for (let j = 0; j < results.length; j++) {
      if (results[j].error) {
        errors++;
      } else {
        updated++;
        totalViewsAdded += chunk[j].deltaViews;
      }
    }
    if ((i + concurrency) % 150 === 0 || i + concurrency >= pendingUpdates.length) {
      console.log(`   Progreso métricas: ${Math.min(i + concurrency, pendingUpdates.length)}/${pendingUpdates.length}`);
    }
  }

  console.log(
    `✅ Métricas actualizadas: ${updated} entradas actualizadas (+${totalViewsAdded} vistas sincronizadas), ${errors} errores.`,
  );
}

// ============================================================================
// EJECUCIÓN PRINCIPAL
// ============================================================================
(async () => {
  console.log('============================================================');
  console.log(' Noticiero Médico Ecuador — Migración ETL Wix -> Supabase');
  console.log(` Paso seleccionado: ${STEP}`);
  console.log('============================================================');

  // Prueba rápida de acceso a Supabase antes de iniciar
  const probe = await supabase.from('categories').select('id').limit(1);
  if (probe.error) {
    console.error(`\n❌ Error de acceso a Supabase: ${probe.error.message}`);
    console.error(
      '👉 Ejecuta la sección 9 (GRANT) de supabase/schema.sql en el SQL Editor de Supabase y vuelve a intentar.',
    );
    process.exit(1);
  }

  const start = Date.now();
  if (STEP === 'categories' || STEP === 'all') await migrateCategories();
  if (STEP === 'authors' || STEP === 'all') await migrateAuthors();
  if (STEP === 'posts' || STEP === 'all') await migratePosts();
  if (STEP === 'contacts' || STEP === 'all') await migrateContacts();
  if (STEP === 'sync-latest' || STEP === 'sync') {
    await syncNewCategoriesOnly();
    await syncLatestPosts();
  }
  if (STEP === 'sync-metrics' || STEP === 'sync') {
    await syncMetrics();
  }

  const secs = ((Date.now() - start) / 1000).toFixed(1);
  console.log(`\n🎉 Proceso ETL terminado en ${secs}s.`);
})().catch((err) => {
  console.error('\n💥 Error fatal en ETL:', err);
  process.exit(1);
});
