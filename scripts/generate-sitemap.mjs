import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const ENV_PROD_PATH = path.join(ROOT_DIR, 'src', 'environments', 'environment.prod.ts');

const SITE_URL = (process.env.SITE_URL || 'https://www.noticieromedico.com').replace(/\/+$/, '');

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toIsoDate(raw, fallbackDate) {
  if (!raw) return fallbackDate;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return fallbackDate;
  return d.toISOString().split('T')[0];
}

async function readSupabasePublicConfig() {
  const fromEnvUrl = process.env.SUPABASE_URL?.trim();
  const fromEnvKey = process.env.SUPABASE_ANON_KEY?.trim();
  if (fromEnvUrl && fromEnvKey) {
    return { url: fromEnvUrl.replace(/\/+$/, ''), key: fromEnvKey };
  }

  try {
    const content = await fs.readFile(ENV_PROD_PATH, 'utf8');
    const urlMatch = content.match(/supabaseUrl\s*:\s*['"]([^'"]+)['"]/);
    const keyMatch = content.match(/supabaseAnonKey\s*:\s*['"]([^'"]+)['"]/);
    if (urlMatch?.[1] && keyMatch?.[1]) {
      return { url: urlMatch[1].replace(/\/+$/, ''), key: keyMatch[1] };
    }
  } catch {
    // Fallback sin credenciales
  }
  return null;
}

async function fetchJson(url, anonKey) {
  const res = await fetch(url, {
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} al consultar ${url}`);
  }
  return res.json();
}

async function fetchAllCategories(config) {
  const url = `${config.url}/rest/v1/categories?select=slug,display_order,is_special&order=display_order.asc&limit=500`;
  const rows = await fetchJson(url, config.key);
  return Array.isArray(rows) ? rows : [];
}

async function fetchAllPublishedPosts(config) {
  const all = [];
  const pageSize = 1000;
  for (let page = 0; page < 15; page++) {
    const offset = page * pageSize;
    const url =
      `${config.url}/rest/v1/posts?` +
      `select=slug,updated_at,published_at,seo_no_index` +
      `&is_published=eq.true` +
      `&order=published_at.desc` +
      `&limit=${pageSize}&offset=${offset}`;
    const rows = await fetchJson(url, config.key);
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const row of rows) {
      if (!row.seo_no_index && row.slug) {
        all.push(row);
      }
    }
    if (rows.length < pageSize) break;
  }
  return all;
}

function buildSitemapXml(entries) {
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];

  for (const entry of entries) {
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(entry.loc)}</loc>`);
    if (entry.lastmod) {
      lines.push(`    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`);
    }
    if (entry.changefreq) {
      lines.push(`    <changefreq>${escapeXml(entry.changefreq)}</changefreq>`);
    }
    if (entry.priority) {
      lines.push(`    <priority>${escapeXml(entry.priority)}</priority>`);
    }
    lines.push('  </url>');
  }

  lines.push('</urlset>');
  return `${lines.join('\n')}\n`;
}

async function main() {
  const today = new Date().toISOString().split('T')[0];
  const entries = [];
  const seenLocs = new Set();

  const pushEntry = (pathSuffix, opts = {}) => {
    const cleanPath = pathSuffix === '/' ? '' : pathSuffix.startsWith('/') ? pathSuffix : `/${pathSuffix}`;
    const loc = `${SITE_URL}${cleanPath}`;
    if (seenLocs.has(loc)) return;
    seenLocs.add(loc);
    entries.push({
      loc,
      lastmod: opts.lastmod || today,
      changefreq: opts.changefreq || 'weekly',
      priority: opts.priority || '0.7',
    });
  };

  // 1. Rutas principales del portal
  pushEntry('/', { changefreq: 'daily', priority: '1.0' });
  pushEntry('/edicion-actual', { changefreq: 'daily', priority: '0.9' });
  pushEntry('/contenido', { changefreq: 'daily', priority: '0.9' });
  pushEntry('/contenido/categories/especiales', { changefreq: 'weekly', priority: '0.8' });
  pushEntry('/quienes-somos', { changefreq: 'monthly', priority: '0.6' });
  pushEntry('/contacto', { changefreq: 'monthly', priority: '0.6' });

  let categoriesCount = 0;
  let postsCount = 0;

  const config = await readSupabasePublicConfig();
  if (config) {
    try {
      const [categories, posts] = await Promise.all([
        fetchAllCategories(config),
        fetchAllPublishedPosts(config),
      ]);

      for (const cat of categories) {
        if (!cat?.slug) continue;
        pushEntry(`/contenido/categories/${encodeURIComponent(cat.slug)}`, {
          changefreq: 'weekly',
          priority: '0.8',
        });
        categoriesCount++;
      }

      for (const post of posts) {
        const lastmod = toIsoDate(post.updated_at || post.published_at, today);
        pushEntry(`/post/${encodeURIComponent(post.slug)}`, {
          lastmod,
          changefreq: 'monthly',
          priority: '0.7',
        });
        postsCount++;
      }
    } catch (err) {
      console.warn(
        `[sitemap] No se pudo consultar Supabase (${err?.message || err}). Se mantendrán las rutas base.`,
      );
      // Si ya existe un sitemap.xml previo con más URLs, no lo pisamos en caso de falla temporal de red
      const targetPath = path.join(PUBLIC_DIR, 'sitemap.xml');
      try {
        const existing = await fs.readFile(targetPath, 'utf8');
        if (existing.includes('<url>') && existing.split('<url>').length > entries.length + 1) {
          console.warn('[sitemap] Se conservó public/sitemap.xml existente.');
          return;
        }
      } catch {
        // No existía previamente: escribir con las rutas base
      }
    }
  }

  await fs.mkdir(PUBLIC_DIR, { recursive: true });
  const xml = buildSitemapXml(entries);
  await fs.writeFile(path.join(PUBLIC_DIR, 'sitemap.xml'), xml, 'utf8');

  console.log(
    `[sitemap] Generado public/sitemap.xml con ${entries.length} URLs (${categoriesCount} categorías, ${postsCount} entradas publicadas) para ${SITE_URL}.`,
  );
}

main().catch((err) => {
  console.error('[sitemap] Error generando sitemap.xml:', err);
  process.exitCode = 1;
});
