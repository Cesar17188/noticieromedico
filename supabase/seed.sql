-- ============================================================================
-- Datos iniciales (Seed) para Noticiero Médico Ecuador
-- Ejecutar en el SQL Editor de Supabase después de schema.sql
-- ============================================================================

insert into public.categories (name, slug, description, display_order, is_primary_nav, is_special) values
  ('Ciencia y Tecnología', 'ciencia-y-tecnologia', 'Avances biomédicos, genética clínica, inteligencia artificial y descubrimientos científicos.', 1, true, false),
  ('Editorial', 'editorial', 'Columnas de análisis, bioética y perspectiva académica sobre salud pública en Ecuador.', 2, true, false),
  ('Gremiales', 'gremiales', 'Historia médica, sociedades científicas y actividad gremial del sector salud.', 3, true, false),
  ('Noticias', 'noticias', 'Lo más reciente de la medicina nacional e internacional y aprobaciones regulatorias.', 4, true, false),
  ('Coleccionable', 'coleccionable', 'Monografías clínicas, revisiones de laboratorio y guías de referencia médica.', 5, true, false),
  ('Consulta Externa', 'consulta-externa', 'Actualización práctica basada en evidencia para la consulta ambulatoria y atención primaria.', 6, true, false),
  ('Actualidad', 'actualidad', 'Hallazgos recientes de impacto clínico en epidemiología, nutrición y salud de la mujer.', 7, true, false),
  ('Salud Mental', 'salud-mental', 'Psiquiatría clínica, psicología, neurociencias y prevención en bienestar emocional.', 8, true, false),
  ('Agenda', 'agenda', 'Congresos médicos nacionales e internacionales, simposios y jornadas científicas.', 9, false, false),
  ('Día Mundial de la Diabetes', 'dia-mundial-de-la-diabetes', 'Sección especial dedicada a prevención, diagnóstico temprano y remisión de la diabetes tipo 2.', 10, false, true),
  ('Especiales', 'especiales', 'Coberturas monográficas y fechas conmemorativas de salud pública.', 11, false, true)
on conflict (slug) do nothing;

insert into public.authors (full_name, slug, role_title, bio, avatar_url) values
  ('Noticiero Médico', 'noticiero-medico', 'Redacción Científica', 'Equipo editorial de Noticiero Médico Ecuador, primera revista ecuatoriana dedicada a la salud y ciencia médica.', '/images/author-noticiero-medico.jpg'),
  ('Dr. César Paz y Miño', 'cesar-paz-y-mino', 'Médico Genetista e Investigador', 'Especialista en genética médica, genómica y divulgación científica en Ecuador.', '/images/author-noticiero-medico.jpg'),
  ('Dr. Víctor Manuel Pacheco', 'victor-manuel-pacheco', 'Endocrinólogo · Academia Ecuatoriana de Medicina', 'Expresidente de la Sociedad Ecuatoriana de Endocrinología e historiador de la medicina.', '/images/author-noticiero-medico.jpg'),
  ('Dr. Enrique Terán', 'enrique-teran', 'Médico Farmacólogo y Salubrista', 'Investigador en salud pública, farmacología clínica y epidemiología en Ecuador.', '/images/author-noticiero-medico.jpg'),
  ('Dr. Ramiro Salazar Irigoyen', 'ramiro-salazar-irigoyen', 'Patólogo Clínico', 'Especialista en laboratorio clínico y diagnóstico precoz de enfermedades cardiovasculares.', '/images/author-noticiero-medico.jpg')
on conflict (slug) do nothing;

-- Ejemplo de inserción de una entrada de prueba (las demás pueden migrarse por CSV/script)
insert into public.posts (
  title, slug, excerpt, content_html, cover_image_url, author_id, category_id,
  tags, reading_time_minutes, views_count, likes_count, is_featured, published_at
)
select
  'Tratamiento del dolor de hombro',
  'tratamiento-del-dolor-de-hombro',
  'El dolor de hombro es una condición común y discapacitante que se gestiona con mayor frecuencia en atención primaria. Una revisión clínica reciente resume el abordaje escalonado basado en evidencia.',
  '<p>El dolor de hombro es una de las consultas musculoesqueléticas más frecuentes en atención primaria y consulta externa, representando una causa importante de discapacidad laboral y deterioro en la calidad de vida.</p><h2>Evaluación clínica inicial</h2><p>Una anamnesis detallada y la exploración dirigida permiten diferenciar la patología del manguito rotador, la capsulitis adhesiva, la osteoartritis glenohumeral y el dolor referido de origen cervical.</p><blockquote>La rehabilitación kinésica estructurada constituye la primera línea terapéutica en la mayoría de los cuadros no traumáticos de dolor de hombro.</blockquote><h3>Manejo farmacológico e intervencionista</h3><ul><li>Antiinflamatorios no esteroideos tópicos u orales por períodos breves según riesgo cardiovascular y gastrointestinal.</li><li>Infiltración subacromial de corticosteroides en casos de dolor persistente que limite la fisioterapia.</li><li>Derivación oportuna a traumatología ante roturas completas agudas o signos de alarma neurológicos.</li></ul>',
  '/images/posts/dolor-hombro.jpg',
  (select id from public.authors where slug = 'noticiero-medico' limit 1),
  (select id from public.categories where slug = 'consulta-externa' limit 1),
  array['consulta externa', 'dolor de hombro', 'tratamiento del dolor', 'atención primaria'],
  4,
  318,
  24,
  true,
  '2026-11-01T03:38:03Z'
where not exists (select 1 from public.posts where slug = 'tratamiento-del-dolor-de-hombro');
