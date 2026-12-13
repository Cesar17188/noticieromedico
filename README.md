# Noticiero Médico Ecuador — Angular + Supabase

Proyecto en **Angular 22** (standalone components + signals) preparado para migrar el blog de [noticieromedico.com](https://www.noticieromedico.com/) desde Wix hacia **Angular + Supabase**, replicando fielmente la identidad visual, paleta cromática (`#2a53c1`, `#1c3781`, `#0e1c40`), tipografía y el formato exacto de visualización de entradas de blog.

## Características incluidas

- **Formato fiel de entrada de blog (`/post/:slug`)**:
  - Submenú horizontal de categorías (`Todas las entradas`, categorías principales, menú `Más` y buscador integrado en `940px`).
  - Hoja editorial de `940px` con avatar circular del autor, nombre, fecha en español (`esDate`), tiempo de lectura, fecha de actualización, marcador de guardado y menú de acciones.
  - Título `H1` (`40px`), imagen destacada con lightbox ampliable y cuerpo editorial `.nm-prose` (`18px`, subtítulos H2/H3, citas con borde izquierdo azul `#2a53c1`, listas, tablas y referencias).
  - Pie de entrada con **Etiquetas** rectangulares, enlace a categoría, botones de compartir (Facebook, X, LinkedIn, copiar enlace, imprimir), contador de visualizaciones, comentarios y botón interactivo de **Me gusta**.
  - Bloque **Entradas recientes** (3 columnas) con enlace `Ver todo` y sección de **Comentarios**.
- **Portada editorial (`/`)**: franja `Suscríbase` y bloques por sección (`Gremiales`, `Actualidad`, `Ciencia y Tecnología`, `Editorial`, `Coleccionable`, `Noticias`, `Consulta Externa`, `Sección Especial: Día Mundial de la Diabetes`, `Salud Mental`) con tarjetas *Text Over Image*.
- **Archivo y filtros (`/contenido`, `/contenido/categories/:slug`, `/contenido/tags/:tag`)**: filtrado por categoría, etiqueta y búsqueda de texto + nube de etiquetas.
- **Panel Editorial (`/admin`)**: autenticación con Supabase Auth y formulario para publicar o eliminar entradas de blog.
- **Modo demostración automático**: si aún no configuras las credenciales de Supabase, el sitio funciona de inmediato con datos de ejemplo de Noticiero Médico y persistencia local.

## Desarrollo local

```bash
npm install
npm start
```

Abrir en `http://localhost:4200`.

## Conectar con Supabase

1. Crea un proyecto en [Supabase](https://supabase.com/).
2. Abre **SQL Editor** y ejecuta en orden:
   - [`supabase/schema.sql`](./supabase/schema.sql) (tablas `categories`, `authors`, `posts`, `comments`, `newsletter_subscribers`, `contact_messages`, políticas RLS y funciones RPC `increment_post_views` e `increment_post_likes`).
   - [`supabase/seed.sql`](./supabase/seed.sql) (categorías oficiales y autores iniciales).
3. Copia tu **Project URL** y **anon public key** (Settings → API) en:
   - `src/environments/environment.ts`
   - `src/environments/environment.prod.ts`
4. (Opcional) Crea un usuario editor en **Authentication → Users** para publicar artículos desde `/admin`.

## Compilación de producción

```bash
npm run build
```
