import { Author, BlogPost, Category, PostComment } from '../models/blog.models';

export const SEED_CATEGORIES: Category[] = [
  {
    id: 'cat-gremiales',
    name: 'Gremiales',
    slug: 'gremiales',
    description: 'Historia médica, sociedades científicas y actividad gremial del sector salud.',
    section_subtitle: 'Dr. Víctor Manuel Pacheco · Sociedades Científicas',
    display_order: 1,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'featured',
    home_posts_limit: 1,
    featured_post_ids: ['post-1'],
  },
  {
    id: 'cat-actualidad',
    name: 'Actualidad',
    slug: 'actualidad',
    description: 'Hallazgos recientes de impacto clínico en epidemiología, nutrición y salud de la mujer.',
    display_order: 2,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'grid-3',
    home_posts_limit: 3,
    featured_post_ids: ['post-9', 'post-10', 'post-11'],
  },
  {
    id: 'cat-ciencia',
    name: 'Ciencia y Tecnología',
    slug: 'ciencia-y-tecnologia',
    description: 'Avances biomédicos, genética clínica, inteligencia artificial y descubrimientos científicos.',
    section_subtitle: 'Dr. César Paz y Miño · Redacción Científica',
    display_order: 3,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'grid-2',
    home_posts_limit: 4,
    featured_post_ids: ['post-5', 'post-6'],
  },
  {
    id: 'cat-editorial',
    name: 'Editorial',
    slug: 'editorial',
    description: 'Columnas de análisis, bioética y perspectiva académica sobre salud pública en Ecuador.',
    section_subtitle: 'Dr. Enrique Terán',
    display_order: 4,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'featured',
    home_posts_limit: 1,
    featured_post_ids: ['post-12'],
  },
  {
    id: 'cat-coleccionable',
    name: 'Coleccionable',
    slug: 'coleccionable',
    description: 'Monografías clínicas, revisiones de laboratorio y guías de referencia médica.',
    section_subtitle: 'Dr. Ramiro Salazar Irigoyen',
    display_order: 5,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'editorial',
    home_posts_limit: 2,
    featured_post_ids: ['post-13'],
  },
  {
    id: 'cat-noticias',
    name: 'Noticias',
    slug: 'noticias',
    description: 'Lo más reciente de la medicina nacional e internacional y aprobaciones regulatorias.',
    display_order: 6,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'grid-3',
    home_posts_limit: 3,
    featured_post_ids: ['post-20', 'post-21', 'post-22'],
  },
  {
    id: 'cat-consulta-externa',
    name: 'Consulta Externa',
    slug: 'consulta-externa',
    description: 'Actualización práctica basada en evidencia para la consulta ambulatoria y atención primaria.',
    display_order: 7,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'grid-3',
    home_posts_limit: 3,
    featured_post_ids: ['post-2', 'post-3', 'post-4'],
  },
  {
    id: 'cat-diabetes',
    name: 'Día Mundial de la Diabetes',
    slug: 'dia-mundial-de-la-diabetes',
    description: 'Sección especial dedicada a prevención, diagnóstico temprano y remisión de la diabetes tipo 2.',
    display_order: 8,
    is_primary_nav: false,
    is_special: true,
    show_on_home: true,
    home_layout: 'special',
    home_posts_limit: 3,
    featured_post_ids: ['post-17', 'post-18', 'post-19'],
  },
  {
    id: 'cat-salud-mental',
    name: 'Salud Mental',
    slug: 'salud-mental',
    description: 'Psiquiatría clínica, psicología, neurociencias y prevención en bienestar emocional.',
    display_order: 9,
    is_primary_nav: true,
    is_special: false,
    show_on_home: true,
    home_layout: 'grid-3',
    home_posts_limit: 3,
    featured_post_ids: ['post-14', 'post-15', 'post-16'],
  },
  {
    id: 'cat-agenda',
    name: 'Agenda',
    slug: 'agenda',
    description: 'Congresos médicos nacionales e internacionales, simposios y jornadas científicas.',
    display_order: 10,
    is_primary_nav: false,
    is_special: false,
    show_on_home: false,
    home_layout: 'grid-3',
    home_posts_limit: 3,
    featured_post_ids: ['post-23'],
  },
  {
    id: 'cat-especiales',
    name: 'Especiales',
    slug: 'especiales',
    description: 'Coberturas monográficas y fechas conmemorativas de salud pública.',
    display_order: 11,
    is_primary_nav: false,
    is_special: true,
    show_on_home: false,
    home_layout: 'special',
    home_posts_limit: 3,
    featured_post_ids: [],
  },
];

export const SEED_AUTHORS: Record<string, Author> = {
  redaccion: {
    id: 'auth-redaccion',
    full_name: 'Noticiero Médico',
    slug: 'noticiero-medico',
    role_title: 'Redacción Científica',
    bio: 'Equipo editorial de Noticiero Médico Ecuador, primera revista ecuatoriana dedicada a la salud y ciencia médica.',
    avatar_url: '/images/author-noticiero-medico.jpg',
  },
  pacheco: {
    id: 'auth-pacheco',
    full_name: 'Dr. Víctor Manuel Pacheco',
    slug: 'victor-manuel-pacheco',
    role_title: 'Sociedad Ecuatoriana de Endocrinología · Expresidente',
    bio: 'Endocrinólogo, docente e integrante del Taller de Historia de la Salud de la Universidad Andina Simón Bolívar y la Academia Ecuatoriana de Medicina.',
    avatar_url: '/images/author-noticiero-medico.jpg',
  },
  pazymino: {
    id: 'auth-pazymino',
    full_name: 'Dr. César Paz y Miño',
    slug: 'cesar-paz-y-mino',
    role_title: 'Médico Genetista e Investigador',
    bio: 'Especialista en genética médica, genómica clínica y divulgación científica en Ecuador.',
    avatar_url: '/images/author-noticiero-medico.jpg',
  },
  teran: {
    id: 'auth-teran',
    full_name: 'Dr. Enrique Terán',
    slug: 'enrique-teran',
    role_title: 'Médico Farmacólogo y Salubrista',
    bio: 'Investigador en salud pública, farmacología clínica y epidemiología.',
    avatar_url: '/images/author-noticiero-medico.jpg',
  },
  salazar: {
    id: 'auth-salazar',
    full_name: 'Dr. Ramiro Salazar Irigoyen',
    slug: 'ramiro-salazar-irigoyen',
    role_title: 'Patólogo Clínico',
    bio: 'Especialista en laboratorio clínico, biomarcadores cardiovasculares y diagnóstico precoz.',
    avatar_url: '/images/author-noticiero-medico.jpg',
  },
};

const cat = (slug: string): Category =>
  SEED_CATEGORIES.find((c) => c.slug === slug) ?? SEED_CATEGORIES[0];

export const SEED_POSTS: BlogPost[] = [
  {
    id: 'post-1',
    title: 'HISTORIA DE LA SOCIEDAD DE ENDOCRINOLOGÍA– ECUADOR: BORGES, EL GABO Y DIEGO VIGA',
    slug: 'historia-de-la-sociedad-de-endocrinologia-ecuador-borges-el-gabo-y-diego-viga',
    subtitle: 'Memoria histórica, literatura y medicina en el desarrollo de la endocrinología ecuatoriana',
    excerpt:
      'Dr. Víctor Manuel Pacheco — Sociedad Ecuatoriana de Endocrinología. Un recorrido por los hitos fundacionales de la especialidad en Ecuador y su diálogo inesperado con la literatura hispanoamericana.',
    content_html: `
      <p><strong>Dr. Víctor Manuel Pacheco</strong><br/>Sociedad Ecuatoriana de Endocrinología · Expresidente.<br/>Taller de Historia de la Salud – Universidad Andina Simón Bolívar · Academia Ecuatoriana de Medicina.</p>
      <p>La historia de las sociedades médicas en el Ecuador no puede comprenderse únicamente como una sucesión de actas y congresos; es también la crónica de médicos humanistas que articularon el rigor clínico con el pensamiento filosófico, la docencia universitaria y la sensibilidad literaria.</p>
      <h2>Los pioneros de la endocrinología ecuatoriana</h2>
      <p>Desde mediados del siglo XX, el estudio de las enfermedades tiroideas —particularmente el bocio endémico en la región andina— impulsó una generación de investigadores ecuatorianos que colocaron al país en el mapa científico latinoamericano. Las campañas de yodación de la sal y los estudios metabólicos de altura marcaron un antes y un después en la salud pública nacional.</p>
      <blockquote>La medicina que desconoce su propia historia corre el riesgo de perder el sentido humanístico que le dio origen.</blockquote>
      <h2>Encuentros con la literatura: Borges, García Márquez y Diego Viga</h2>
      <p>La figura del Dr. Paul Engel —conocido en el mundo literario como <strong>Diego Viga</strong>—, médico endocrinólogo, investigador y novelista radicado en Quito, simboliza esa convergencia irrepetible entre laboratorio y narrativa. Sus estudios sobre fisiología endocrina convivieron con una prolífica obra literaria que dialogó con las grandes corrientes latinoamericanas del siglo XX.</p>
      <h3>Legado para las nuevas generaciones</h3>
      <ul>
        <li>Consolidación de los Congresos Nacionales de Endocrinología como espacios de educación médica continua.</li>
        <li>Integración de la investigación epidemiológica en diabetes, tiroides y metabolismo óseo en el Ecuador.</li>
        <li>Preservación de la memoria institucional a través de la Academia Ecuatoriana de Medicina.</li>
      </ul>
      <div class="nm-references">
        <strong>Referencias históricas:</strong> Archivos de la Sociedad Ecuatoriana de Endocrinología (SEE); Memorias del Taller de Historia de la Salud, UASB Quito.
      </div>
    `,
    cover_image_url: '/images/posts/endocrinologia.jpg',
    cover_image_caption: 'Archivo histórico de la Sociedad Ecuatoriana de Endocrinología.',
    author: SEED_AUTHORS['pacheco'],
    category: cat('gremiales'),
    tags: ['gremiales', 'endocrinología', 'historia de la medicina', 'ecuador'],
    reading_time_minutes: 4,
    views_count: 642,
    likes_count: 38,
    comments_count: 2,
    is_featured: true,
    is_published: true,
    published_at: '2026-11-11T02:19:43Z',
  },
  {
    id: 'post-2',
    title: 'Tratamiento del dolor de hombro',
    slug: 'tratamiento-del-dolor-de-hombro',
    excerpt:
      'El dolor de hombro es una condición común y discapacitante que se gestiona con mayor frecuencia en atención primaria. Una revisión clínica publicada en JAMA Internal Medicine actualiza el enfoque escalonado.',
    content_html: `
      <p>El dolor de hombro es una condición musculoesquelética frecuente y potencialmente discapacitante que se atiende mayoritariamente en consulta externa y atención primaria. Aproximadamente una de cada cinco consultas por dolor articular en adultos involucra la cintura escapular.</p>
      <h2>Evaluación diagnóstica orientada a la clínica</h2>
      <p>Antes de solicitar estudios de imagen avanzados, la historia clínica detallada y las maniobras semiológicas permiten clasificar la mayoría de los cuadros en cuatro grupos principales: patología del manguito rotador, capsulitis adhesiva (hombro congelado), artrosis glenohumeral o acromioclavicular y dolor referido cervical.</p>
      <blockquote>La resonancia magnética rara vez modifica la conducta inicial en pacientes sin traumatismo agudo ni signos de alarma neurológicos o sistémicos.</blockquote>
      <h2>Abordaje terapéutico escalonado</h2>
      <h3>1. Educación y rehabilitación kinésica</h3>
      <p>La terapia física dirigida al fortalecimiento escapulotorácico y del manguito rotador representa la intervención con mayor evidencia a mediano y largo plazo, superando el reposo prolongado que favorece la rigidez articular.</p>
      <h3>2. Manejo farmacológico e infiltraciones</h3>
      <ul>
        <li><strong>Analgésicos y AINE:</strong> indicados en ciclos cortos priorizando perfil de seguridad gástrica, renal y cardiovascular.</li>
        <li><strong>Infiltración subacromial de corticosteroides:</strong> útil para proporcionar una ventana de alivio que facilite el progreso de la fisioterapia en tendinopatías dolorosas o bursitis.</li>
        <li><strong>Criterios de derivación quirúrgica:</strong> roturas completas agudas en pacientes activos, inestabilidad recurrente o fracaso terapéutico tras 3 a 6 meses de rehabilitación bien conducida.</li>
      </ul>
      <div class="nm-references">
        <strong>Fuente:</strong> Revisión clínica sobre manejo del dolor de hombro en atención primaria, <em>JAMA Internal Medicine</em>. Adaptación editorial para Noticiero Médico Ecuador.
      </div>
    `,
    cover_image_url: '/images/posts/dolor-hombro.jpg',
    cover_image_caption: 'Valoración semiológica y terapéutica del hombro doloroso en atención primaria.',
    author: SEED_AUTHORS['redaccion'],
    category: cat('consulta-externa'),
    tags: ['consulta externa', 'dolor de hombro', 'tratamiento del dolor', 'atención primaria'],
    reading_time_minutes: 4,
    views_count: 489,
    likes_count: 27,
    comments_count: 1,
    is_featured: false,
    is_published: true,
    published_at: '2026-11-01T03:38:03Z',
  },
  {
    id: 'post-3',
    title: 'Hepatitis alcohólica aguda (HAA), intoxicación aguda y abstinencia de alcohol',
    slug: 'hepatitis-alcoholica-aguda-haa-intoxicacion-aguda-y-abstinencia-de-alcohol',
    excerpt:
      'El alcohol sigue siendo la sustancia psicoactiva más utilizada y representa una alta carga asistencial en urgencias. Revisamos los criterios diagnósticos, estratificación de gravedad y manejo clínico.',
    content_html: `
      <p>El consumo nocivo de alcohol continúa siendo uno de los principales determinantes de morbilidad hepática y consultas en servicios de urgencias a nivel mundial. El reconocimiento precoz de la <strong>hepatitis alcohólica aguda (HAA)</strong> y del síndrome de abstinencia resulta crítico para reducir la mortalidad a 28 días.</p>
      <h2>Diagnóstico y estratificación pronóstica</h2>
      <p>La HAA se caracteriza por ictericia de aparición reciente en pacientes con consumo elevado y sostenido de alcohol, acompañada de elevación moderada de transaminasas con relación AST/ALT mayor a 2 y bilirrubina sérica elevada.</p>
      <ul>
        <li><strong>Índice de Maddrey (DF):</strong> un valor ≥ 32 identifica formas graves con indicación de evaluar corticoterapia.</li>
        <li><strong>Puntaje MELD:</strong> valores superiores a 20 predicen mortalidad elevada a corto plazo.</li>
        <li><strong>Modelo de Lille al día 7:</strong> evalúa respuesta temprana a prednisolona para decidir continuación o suspensión.</li>
      </ul>
      <h2>Manejo de la abstinencia y soporte nutricional</h2>
      <p>El protocolo debe integrar profilaxis de encefalopatía de Wernicke con tiamina parenteral previa a glucosa, control estricto del síndrome de abstinencia mediante escalas validadas (CIWA-Ar) y soporte nutricional enteral temprano con aporte calórico y proteico adecuado.</p>
      <blockquote>La abstinencia sostenida y el abordaje multidisciplinario de adicciones constituyen el principal determinante de supervivencia a largo plazo tras un episodio de HAA.</blockquote>
    `,
    cover_image_url: '/images/posts/hepatitis-alcoholica.webp',
    author: SEED_AUTHORS['redaccion'],
    category: cat('consulta-externa'),
    tags: ['consulta externa', 'hepatología', 'alcohol', 'urgencias'],
    reading_time_minutes: 5,
    views_count: 376,
    likes_count: 19,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-01T03:37:59Z',
  },
  {
    id: 'post-4',
    title: 'Importancia de la detección temprana de enfermedad arterial periférica',
    slug: 'importancia-de-la-deteccion-temprana-de-enfermedad-arterial-periferica',
    excerpt:
      'La enfermedad arterial periférica (EAP) suele subdiagnosticarse en consulta ambulatoria pese a ser un potente marcador de riesgo cardiovascular global. El índice tobillo-brazo sigue siendo clave.',
    content_html: `
      <p>La enfermedad arterial periférica (EAP) afecta a millones de adultos mayores de 50 años, especialmente personas con diabetes mellitus, tabaquismo activo, hipertensión arterial o dislipidemia. Sin embargo, más de la mitad de los pacientes permanecen asintomáticos o presentan síntomas atípicos en extremidades inferiores.</p>
      <h2>El índice tobillo-brazo (ITB) en la práctica diaria</h2>
      <p>El cálculo del ITB mediante Doppler portátil constituye una herramienta no invasiva, rápida y de alta especificidad. Un valor igual o inferior a 0,90 confirma el diagnóstico de EAP e implica un riesgo marcadamente incrementado de infarto agudo de miocardio y accidente cerebrovascular.</p>
      <h3>Pilares del manejo preventivo</h3>
      <ul>
        <li>Cese absoluto del tabaquismo con apoyo farmacológico y conductual.</li>
        <li>Estatinas de alta intensidad y control estricto de presión arterial y hemoglobina glucosilada.</li>
        <li>Terapia antiagregante y programa supervisado de caminata terapéutica.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/og-hero.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('consulta-externa'),
    tags: ['consulta externa', 'cardiología', 'prevención cardiovascular'],
    reading_time_minutes: 3,
    views_count: 295,
    likes_count: 15,
    comments_count: 0,
    is_published: true,
    published_at: '2026-10-28T15:10:00Z',
  },
  {
    id: 'post-5',
    title: 'La inteligencia artificial aprende a preguntar antes de diagnosticar: aplicaciones y límites en genética clínica y genómica',
    slug: 'la-inteligencia-artificial-aprende-a-preguntar-antes-de-diagnosticar',
    excerpt:
      'Dr. César Paz y Miño analiza cómo los sistemas conversacionales de IA entrenados para formular preguntas diagnósticas complementan —sin sustituir— el criterio clínico en genética médica.',
    content_html: `
      <p><strong>Dr. César Paz y Miño</strong><br/>Médico Genetista e Investigador.</p>
      <p>La incorporación de modelos avanzados de inteligencia artificial en la medicina clínica ha dado un giro sustancial: pasar de algoritmos que únicamente clasifican imágenes o variantes genómicas hacia sistemas capaces de conducir una entrevista diagnóstica iterativa, formulando preguntas pertinentes antes de sugerir hipótesis.</p>
      <h2>Utilidad en el cribado de enfermedades raras y genómica</h2>
      <p>En genética clínica, la odisea diagnóstica de los pacientes con enfermedades poco frecuentes suele extenderse durante años. Las herramientas de soporte basadas en IA permiten integrar fenotipos complejos (fenotipado profundo), antecedentes familiares y hallazgos de secuenciación exómica para priorizar genes candidatos.</p>
      <blockquote>La inteligencia artificial amplifica la capacidad analítica del médico, pero el diagnóstico genético exige empatía, asesoramiento bioético y juicio clínico insustituibles.</blockquote>
      <h2>Límites actuales y desafíos éticos</h2>
      <ul>
        <li>Sesgos derivados de bases de datos genómicas con baja representación de poblaciones latinoamericanas y andinas.</li>
        <li>Necesidad de validación clínica prospectiva y auditoría de alucinaciones diagnósticas.</li>
        <li>Protección estricta de la confidencialidad de los datos genéticos y consentimiento informado.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/evaluacion-salud-mental.jpg',
    author: SEED_AUTHORS['pazymino'],
    category: cat('ciencia-y-tecnologia'),
    tags: ['ciencia y tecnología', 'inteligencia artificial', 'genética clínica', 'genómica'],
    reading_time_minutes: 6,
    views_count: 814,
    likes_count: 54,
    comments_count: 3,
    is_featured: true,
    is_published: true,
    published_at: '2026-10-30T14:20:00Z',
  },
  {
    id: 'post-6',
    title: 'Fagos para combatir la resistencia a los antibióticos',
    slug: 'fagos-para-combatir-la-resistencia-a-los-antibioticos',
    excerpt:
      'Ante el avance global de bacterias multirresistentes, la fagoterapia resurge con ensayos clínicos controlados e ingeniería de bacteriófagos de precisión.',
    content_html: `
      <p>La resistencia antimicrobiana constituye una de las mayores amenazas sanitarias del siglo XXI. Frente a patógenos prioritarios como <em>Pseudomonas aeruginosa</em>, <em>Klebsiella pneumoniae</em> y <em>Staphylococcus aureus</em> resistente a meticilina, la terapia con bacteriófagos ha cobrado renovado impulso científico.</p>
      <h2>¿Cómo actúan los bacteriófagos terapéuticos?</h2>
      <p>Los fagos son virus altamente específicos que infectan y lisan únicamente a su bacteria diana, preservando la microbiota comensal del paciente. Además, pueden actuar de manera sinérgica con antibióticos convencionales, restaurando en ciertos casos la sensibilidad bacteriana.</p>
      <ul>
        <li>Mayor penetración en biopelículas (biofilms) asociadas a prótesis y dispositivos médicos.</li>
        <li>Desarrollo de bancos estandarizados y cócteles de fagos personalizados.</li>
        <li>Retos regulatorios para su estandarización farmacéutica a escala hospitalaria.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/og-hero.jpg',
    author: SEED_AUTHORS['pazymino'],
    category: cat('ciencia-y-tecnologia'),
    tags: ['ciencia y tecnología', 'infectología', 'resistencia antibiótica', 'biotecnología'],
    reading_time_minutes: 4,
    views_count: 521,
    likes_count: 31,
    comments_count: 0,
    is_published: true,
    published_at: '2026-10-25T11:00:00Z',
  },
  {
    id: 'post-7',
    title: 'Biomarcador puede predecir la recurrencia en el cáncer de mama',
    slug: 'biomarcador-puede-predecir-la-recurrencia-en-el-cancer-de-mama',
    excerpt:
      'La detección ultrasensible de ADN tumoral circulante (ctDNA) mediante biopsia líquida permite anticipar recaídas moleculares meses antes que los estudios de imagen convencionales.',
    content_html: `
      <p>Estudios traslacionales recientes confirman que la monitorización longitudinal de ADN tumoral circulante (ctDNA) tras el tratamiento adyuvante del cáncer de mama temprano identifica enfermedad mínima residual con elevada precisión.</p>
      <h2>Impacto en la oncología de precisión</h2>
      <p>Identificar precozmente a las pacientes con mayor riesgo de recaída abre la puerta a estrategias terapéuticas adaptativas, al tiempo que podría evitar sobretratamientos en quienes mantienen negatividad molecular sostenida.</p>
    `,
    cover_image_url: '/images/posts/diabetes-2.png',
    author: SEED_AUTHORS['redaccion'],
    category: cat('ciencia-y-tecnologia'),
    tags: ['ciencia y tecnología', 'oncología', 'cáncer de mama', 'biomarcadores'],
    reading_time_minutes: 3,
    views_count: 412,
    likes_count: 22,
    comments_count: 0,
    is_published: true,
    published_at: '2026-10-22T09:30:00Z',
  },
  {
    id: 'post-8',
    title: 'Beneficio glucémico del GIP en diabetes tipo 2',
    slug: 'beneficio-glucemico-del-gip-en-dt2',
    excerpt:
      'Los agonistas duales GIP/GLP-1 consolidan un nuevo paradigma metabólico al mejorar la sensibilidad a la insulina, reducir la HbA1c y favorecer la pérdida ponderal sostenida.',
    content_html: `
      <p>La comprensión renovada del polipéptido insulinotrópico dependiente de glucosa (GIP) ha transformado la farmacoterapia de la diabetes tipo 2 (DT2) y la obesidad. Cuando se combina con la activación del receptor de GLP-1, el coagonismo ofrece efectos complementarios sobre la célula beta pancreática y el tejido adiposo.</p>
      <h2>Evidencia clínica destacada</h2>
      <p>Los ensayos clínicos de fase III demuestran reducciones superiores en hemoglobina glucosilada y peso corporal respecto a monoterapias previas, manteniendo un perfil de tolerabilidad gastrointestinal manejable con titulación gradual.</p>
    `,
    cover_image_url: '/images/posts/diabetes-1.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('ciencia-y-tecnologia'),
    tags: ['ciencia y tecnología', 'diabetes tipo 2', 'glp-1', 'endocrinología'],
    reading_time_minutes: 4,
    views_count: 465,
    likes_count: 29,
    comments_count: 0,
    is_published: true,
    published_at: '2026-10-19T16:40:00Z',
  },
  {
    id: 'post-9',
    title: 'Relación de los nitritos de la dieta con el cáncer de colon rectal',
    slug: 'relacion-de-los-nitritos-de-la-dieta-con-el-cancer-de-colon-rectal',
    excerpt:
      'Nuevos datos epidemiológicos refuerzan la asociación entre el consumo habitual de carnes procesadas conservadas con nitritos y el incremento en el riesgo de neoplasias colorrectales.',
    content_html: `
      <p>El cáncer colorrectal se posiciona entre las neoplasias con mayor incidencia en América Latina, con un preocupante incremento en adultos menores de 50 años. Entre los factores ambientales modificables, los patrones dietéticos ocupan un lugar central.</p>
      <h2>Mecanismos biológicos propuestos</h2>
      <p>Los nitritos y nitratos añadidos a embutidos y carnes curadas pueden formar compuestos N-nitrosos (NOC) en el tracto gastrointestinal, moléculas con capacidad mutagénica sobre el epitelio colónico, especialmente en dietas pobres en fibra y antioxidantes vegetales.</p>
      <h3>Recomendaciones preventivas</h3>
      <ul>
        <li>Limitar el consumo de carnes procesadas y priorizar fuentes proteicas frescas y leguminosas.</li>
        <li>Aumentar el aporte diario de fibra dietética, frutas y vegetales ricos en vitamina C y polifenoles.</li>
        <li>Cumplir con el tamizaje oportuno de cáncer colorrectal a partir de los 45 años o antes si existen antecedentes familiares.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/diabetes-3.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('actualidad'),
    tags: ['actualidad', 'oncología', 'nutrición', 'cáncer colorrectal'],
    reading_time_minutes: 4,
    views_count: 534,
    likes_count: 26,
    comments_count: 1,
    is_published: true,
    published_at: '2026-11-05T13:15:00Z',
  },
  {
    id: 'post-10',
    title: 'El mapeo del clítoris y la salud de la mujer',
    slug: 'el-mapeo-del-clitoris-y-la-salud-de-la-mujer',
    excerpt:
      'Avances en neuroanatomía pélvica femenina redefinen la cirugía ginecológica conservadora y el abordaje clínico de la salud sexual femenina.',
    content_html: `
      <p>Durante décadas, la anatomía completa del clítoris y su rica inervación sensitiva recibieron una cobertura insuficiente en los textos clásicos de anatomía médica. Investigaciones histológicas y de resonancia magnética de alta resolución han permitido trazar mapas precisos de sus fibras nerviosas.</p>
      <h2>Relevancia quirúrgica y clínica</h2>
      <p>Este conocimiento detallado resulta fundamental para reducir lesiones neurovasculares durante procedimientos uroginecológicos, reconstructivos y oncológicos pélvicos, elevando la calidad de vida postoperatoria de las pacientes.</p>
    `,
    cover_image_url: '/images/posts/aceite-lavanda.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('actualidad'),
    tags: ['actualidad', 'salud de la mujer', 'ginecología', 'anatomía'],
    reading_time_minutes: 3,
    views_count: 618,
    likes_count: 34,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-03T10:45:00Z',
  },
  {
    id: 'post-11',
    title: 'El ciclo menstrual, embarazo y menopausia influencian la glucemia',
    slug: 'el-ciclo-menstrual-embarazo-y-menopausia-influencian-la-glucemia',
    excerpt:
      'Las fluctuaciones de estrógenos y progesterona a lo largo de la vida reproductiva modifican la sensibilidad a la insulina y exigen personalización del monitoreo glucémico.',
    content_html: `
      <p>El monitoreo continuo de glucosa (MCG) ha permitido documentar con precisión cómo las variaciones hormonales fisiológicas de la mujer impactan en la variabilidad glucémica diaria.</p>
      <h2>Etapas clave del metabolismo femenino</h2>
      <ul>
        <li><strong>Fase lútea del ciclo menstrual:</strong> el ascenso de progesterona suele inducir una resistencia insulínica leve y mayores requerimientos basales en mujeres con diabetes tipo 1.</li>
        <li><strong>Embarazo:</strong> la vigilancia estricta de la glucemia previene macrosomía y complicaciones materno-fetales.</li>
        <li><strong>Transición menopáusica:</strong> la caída estrogénica favorece la redistribución adiposa visceral y aumenta el riesgo cardiometabólico.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/diabetes-1.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('actualidad'),
    tags: ['actualidad', 'diabetes', 'salud de la mujer', 'endocrinología'],
    reading_time_minutes: 4,
    views_count: 447,
    likes_count: 23,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-02T08:20:00Z',
  },
  {
    id: 'post-12',
    title: 'El fenómeno de El Niño y la salud en el Ecuador: proteger los avances, cerrar las brechas',
    slug: 'el-fenomeno-de-el-nino-y-la-salud-en-el-ecuador',
    excerpt:
      'Dr. Enrique Terán reflexiona sobre la preparación del sistema sanitario ecuatoriano frente a eventos climáticos extremos, enfermedades vectoriales y vulnerabilidad hídrica.',
    content_html: `
      <p><strong>Dr. Enrique Terán</strong></p>
      <p>Los eventos climáticos extremos asociados a la variabilidad del Pacífico tropical representan mucho más que un desafío meteorológico: constituyen una prueba directa para la resiliencia de la salud pública en el Ecuador.</p>
      <h2>Riesgos epidemiológicos prioritarios</h2>
      <p>El incremento de temperaturas y precipitaciones intensas favorece la proliferación de vectores transmisores de dengue y malaria, a la vez que compromete el acceso a agua segura y eleva el riesgo de leptospirosis y enfermedades diarreicas agudas en zonas costeras y amazónicas.</p>
      <blockquote>La preparación sanitaria basada en vigilancia epidemiológica temprana salva más vidas y resulta más sostenible que la respuesta reactiva ante desastres.</blockquote>
      <p>Fortalecer el primer nivel de atención, asegurar cadenas de suministro de medicamentos esenciales y coordinar acciones intersectoriales con gobiernos locales son medidas urgentes para proteger los avances sanitarios alcanzados.</p>
    `,
    cover_image_url: '/images/posts/gremiales-pais.jpg',
    author: SEED_AUTHORS['teran'],
    category: cat('editorial'),
    tags: ['editorial', 'salud pública', 'ecuador', 'cambio climático'],
    reading_time_minutes: 5,
    views_count: 589,
    likes_count: 41,
    comments_count: 2,
    is_featured: true,
    is_published: true,
    published_at: '2026-10-29T18:00:00Z',
  },
  {
    id: 'post-13',
    title: 'EL LABORATORIO CLÍNICO EN LA DETECCIÓN PRECOZ DE LA ENFERMEDAD CORONARIA',
    slug: 'el-laboratorio-clinico-en-la-deteccion-precoz-de-la-enfermedad-coronaria',
    excerpt:
      'Dr. Ramiro Salazar Irigoyen presenta una revisión coleccionable sobre perfil lipídico ampliado, ApoB, lipoproteína(a), PCR ultrasensible y troponinas de alta sensibilidad.',
    content_html: `
      <p><strong>Dr. Ramiro Salazar Irigoyen</strong></p>
      <p>La cardiopatía isquémica continúa liderando las causas de mortalidad en adultos en el Ecuador. El laboratorio clínico moderno aporta herramientas de gran sensibilidad que trascienden el perfil lipídico convencional para estratificar el riesgo coronario de forma precoz.</p>
      <h2>Marcadores emergentes de alto valor predictivo</h2>
      <ul>
        <li><strong>Apolipoproteína B (ApoB):</strong> refleja el número total de partículas aterogénicas circulantes.</li>
        <li><strong>Lipoproteína(a) [Lp(a)]:</strong> factor de riesgo genéticamente determinado cuya medición se recomienda al menos una vez en la vida adulta.</li>
        <li><strong>Proteína C reactiva ultrasensible (hs-PCR):</strong> evalúa inflamación vascular de bajo grado.</li>
        <li><strong>Troponinas cardíacas de alta sensibilidad:</strong> clave tanto en urgencias como en la valoración de daño miocárdico subclínico.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/og-hero.jpg',
    author: SEED_AUTHORS['salazar'],
    category: cat('coleccionable'),
    tags: ['coleccionable', 'laboratorio clínico', 'cardiología', 'biomarcadores'],
    reading_time_minutes: 6,
    views_count: 503,
    likes_count: 33,
    comments_count: 1,
    is_published: true,
    published_at: '2026-10-27T12:00:00Z',
  },
  {
    id: 'post-14',
    title: 'La ideación suicida en adolescentes',
    slug: 'la-ideacion-suicida-en-adolescentes',
    excerpt:
      'Los adolescentes con ideación suicida presentan probabilidades significativamente mayores de intentos posteriores, incluso cuando los síntomas iniciales parecen transitorios. Claves de tamizaje clínico.',
    content_html: `
      <p>La salud mental en la adolescencia exige atención prioritaria desde la consulta pediátrica, medicina familiar y entornos escolares. Estudios longitudinales recientes confirman que cualquier manifestación de ideación suicida requiere evaluación estructurada y plan de seguridad inmediato.</p>
      <h2>Factores de riesgo y señales de alerta</h2>
      <ul>
        <li>Cambios bruscos en el patrón de sueño, aislamiento social o descenso súbito del rendimiento escolar.</li>
        <li>Presencia de depresión mayor, ansiedad severa, acoso escolar o consumo de sustancias.</li>
        <li>Exposición a autolesiones previas o pérdidas afectivas recientes.</li>
      </ul>
      <blockquote>Preguntar de forma directa, empática y libre de juicios sobre pensamientos de autolesión no induce el riesgo; por el contrario, abre una vía esencial de protección.</blockquote>
      <h2>Intervención temprana</h2>
      <p>Involucrar a la familia en un plan de seguridad escrito, restringir el acceso a medios letales y garantizar seguimiento estrecho por salud mental reducen significativamente la recurrencia de crisis.</p>
    `,
    cover_image_url: '/images/posts/salud-mental-adolescentes.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('salud-mental'),
    tags: ['salud mental', 'adolescentes', 'psiquiatría', 'prevención'],
    reading_time_minutes: 4,
    views_count: 672,
    likes_count: 45,
    comments_count: 2,
    is_published: true,
    published_at: '2026-11-01T03:38:20Z',
  },
  {
    id: 'post-15',
    title: 'Efectos antidepresivos del aceite de lavanda',
    slug: 'efectos-antidepresivos-del-aceite-de-lavanda',
    excerpt:
      'El trastorno depresivo mayor (TDM) se caracteriza por ánimo deprimido, anhedonia y fatiga. Revisamos la evidencia reciente sobre preparados estandarizados de lavanda como coadyuvante.',
    content_html: `
      <p>El trastorno depresivo mayor (TDM) representa una de las principales causas de años vividos con discapacidad. Junto a la psicoterapia y los antidepresivos de primera línea, existe interés clínico creciente en fitofármacos estandarizados con perfil favorable de tolerabilidad.</p>
      <h2>Resumen de la evidencia clínica</h2>
      <p>Ensayos aleatorizados con extracto oral estandarizado de <em>Lavandula angustifolia</em> han mostrado mejoras modestas pero estadísticamente significativas en síntomas ansiosos y depresivos leves a moderados, modulando canales de calcio dependientes de voltaje y la transmisión serotoninérgica.</p>
      <p>Los especialistas subrayan que estos preparados no reemplazan el tratamiento estándar en depresión moderada a grave, pero pueden valorarse bajo supervisión médica en cuadros seleccionados.</p>
    `,
    cover_image_url: '/images/posts/aceite-lavanda.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('salud-mental'),
    tags: ['salud mental', 'depresión', 'farmacología', 'psiquiatría'],
    reading_time_minutes: 3,
    views_count: 498,
    likes_count: 28,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-01T03:38:16Z',
  },
  {
    id: 'post-16',
    title: 'Nueva evaluación de salud mental identifica una variedad de trastornos psiquiátricos',
    slug: 'nueva-evaluacion-de-salud-mental-identifica-una-variedad-de-trastornos-psiquiatricos',
    excerpt:
      'Una nueva evaluación breve de 13 preguntas combina varios instrumentos de cribado en una sola herramienta validada para atención primaria.',
    content_html: `
      <p>El tiempo limitado en consulta ambulatoria suele dificultar la aplicación separada de cuestionarios para depresión, ansiedad, trastorno bipolar y estrés postraumático. Una nueva escala transdiagnóstica de 13 ítems busca resolver esta brecha clínica.</p>
      <h2>Ventajas para la atención primaria</h2>
      <p>En estudios de validación multicéntricos, la herramienta demostró alta sensibilidad para detectar comorbilidad psiquiátrica en menos de cinco minutos, facilitando la derivación oportuna y la planificación terapéutica integral.</p>
    `,
    cover_image_url: '/images/posts/evaluacion-salud-mental.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('salud-mental'),
    tags: ['salud mental', 'tamizaje', 'atención primaria', 'psiquiatría'],
    reading_time_minutes: 3,
    views_count: 356,
    likes_count: 17,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-01T03:38:11Z',
  },
  {
    id: 'post-17',
    title: 'Día Mundial de la Diabetes: Acción temprana contra la diabetes',
    slug: 'dia-mundial-de-la-diabetes-accion-temprana',
    excerpt:
      'El 14 de noviembre se conmemora el Día Mundial de la Diabetes. El lema "Acción temprana contra la diabetes" destaca la importancia del diagnóstico oportuno y la educación del paciente.',
    content_html: `
      <p>Cada <strong>14 de noviembre</strong> se conmemora el Día Mundial de la Diabetes, fecha instituida por la Federación Internacional de Diabetes (FID) y la Organización Mundial de la Salud en homenaje al nacimiento de Sir Frederick Banting.</p>
      <h2>¿Por qué priorizar la acción temprana?</h2>
      <p>Un porcentaje significativo de adultos con diabetes tipo 2 permanece sin diagnóstico durante años, período durante el cual progresan silenciosamente las complicaciones microvasculares (retinopatía, nefropatía y neuropatía) y macrovasculares.</p>
      <ul>
        <li>Tamizaje sistemático con glucosa en ayunas y HbA1c en adultos con sobrepeso, hipertensión o antecedentes familiares.</li>
        <li>Acceso equitativo a educación diabetológica, automonitoreo y terapias con beneficio cardiorrenal demostrado.</li>
        <li>Promoción de entornos saludables en escuelas y lugares de trabajo.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/diabetes-1.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('dia-mundial-de-la-diabetes'),
    tags: ['día mundial de la diabetes', 'diabetes', 'prevención', 'endocrinología'],
    reading_time_minutes: 3,
    views_count: 540,
    likes_count: 36,
    comments_count: 1,
    is_published: true,
    published_at: '2026-11-11T02:11:10Z',
  },
  {
    id: 'post-18',
    title: 'Prevención de la diabetes tipo 2: estrategias desde etapas tempranas',
    slug: 'prevencion-de-la-diabetes-tipo-2',
    excerpt:
      'La diabetes tipo 2 suele desarrollarse silenciosamente durante muchos años. Intervenir en la etapa de prediabetes reduce en más de un 50 % la progresión clínica.',
    content_html: `
      <p>La diabetes tipo 2 (DT2) suele desarrollarse de manera progresiva durante años antes de su diagnóstico formal, aunque los esfuerzos preventivos a menudo comienzan tarde. Identificar la resistencia insulínica y la prediabetes ofrece una ventana terapéutica decisiva.</p>
      <h2>Intervenciones con mayor impacto</h2>
      <p>Los programas estructurados de estilo de vida orientados a una reducción ponderal del 5 % al 7 %, combinados con al menos 150 minutos semanales de actividad física moderada y entrenamiento de fuerza, han demostrado eficacia superior sostenida a largo plazo.</p>
    `,
    cover_image_url: '/images/posts/diabetes-2.png',
    author: SEED_AUTHORS['redaccion'],
    category: cat('dia-mundial-de-la-diabetes'),
    tags: ['día mundial de la diabetes', 'diabetes tipo 2', 'prevención'],
    reading_time_minutes: 4,
    views_count: 423,
    likes_count: 25,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-11T02:11:07Z',
  },
  {
    id: 'post-19',
    title: 'Dieta y ejercicio producen remisión de la diabetes tipo 2',
    slug: 'dieta-y-ejercicio-producen-remision-de-la-diabetes',
    excerpt:
      'Las dietas estructuradas de baja energía combinadas con actividad física supervisada pueden inducir la remisión metabólica sostenida en pacientes con DT2 de reciente diagnóstico.',
    content_html: `
      <p>Diversos ensayos clínicos internacionales han confirmado que la remisión de la diabetes tipo 2 —definida como valores de HbA1c inferiores a 6,5 % sostenidos sin fármacos hipoglucemiantes— es alcanzable en una proporción importante de pacientes con diagnóstico menor a seis años.</p>
      <h2>Claves del protocolo clínico</h2>
      <p>La reducción de grasa ectópica hepática y pancreática mediante intervención nutricional guiada y ejercicio progresivo permite recuperar la secreción temprana de insulina y mejorar la sensibilidad periférica.</p>
    `,
    cover_image_url: '/images/posts/diabetes-3.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('dia-mundial-de-la-diabetes'),
    tags: ['día mundial de la diabetes', 'nutrición', 'remisión diabetes', 'ejercicio'],
    reading_time_minutes: 4,
    views_count: 486,
    likes_count: 31,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-11T02:10:54Z',
  },
  {
    id: 'post-20',
    title: 'La FDA aprueba inyección basal de insulina una vez por semana',
    slug: 'la-fda-aprueba-inyeccion-basal-de-insulina-una-vez-por-semana',
    excerpt:
      'La aprobación regulatoria de una insulina basal semanal busca simplificar la adherencia terapéutica en adultos con diabetes, reduciendo de 365 a 52 inyecciones anuales.',
    content_html: `
      <p>La Administración de Alimentos y Medicamentos de los Estados Unidos (FDA) ha dado luz verde a una nueva formulación de insulina basal de administración semanal, diseñada para mantener un perfil farmacocinético plano y estable durante siete días.</p>
      <h2>Impacto esperado en la práctica clínica</h2>
      <p>Al disminuir la carga de inyecciones diarias, esta innovación terapéutica apunta a superar la inercia clínica en el inicio de insulinoterapia y mejorar la adherencia a largo plazo en pacientes con diabetes tipo 2.</p>
    `,
    cover_image_url: '/images/posts/diabetes-1.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('noticias'),
    tags: ['noticias', 'fda', 'insulina', 'diabetes'],
    reading_time_minutes: 3,
    views_count: 710,
    likes_count: 44,
    comments_count: 1,
    is_published: true,
    published_at: '2026-10-26T14:00:00Z',
  },
  {
    id: 'post-21',
    title: 'Las noticias más leídas en Noticiero Médico, Octubre 2026',
    slug: 'las-noticias-mas-leidas-noticiero-medico-octubre-2026',
    excerpt:
      'Recopilación mensual con los artículos científicos, actualizaciones terapéuticas y editoriales que generaron mayor interés entre los profesionales de la salud del Ecuador.',
    content_html: `
      <p>Presentamos el resumen mensual de las publicaciones más consultadas por nuestra comunidad médica durante octubre de 2026, abarcando genética clínica, cardiología preventiva, endocrinología y salud mental.</p>
      <ol>
        <li>Inteligencia artificial diagnóstica y genómica clínica.</li>
        <li>Aprobación de insulina basal de aplicación semanal.</li>
        <li>Biomarcadores de laboratorio en detección precoz coronaria.</li>
        <li>Salud mental en adolescentes y nuevas escalas de cribado.</li>
      </ol>
    `,
    cover_image_url: '/images/posts/endocrinologia.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('noticias'),
    tags: ['noticias', 'resumen mensual', 'ecuador'],
    reading_time_minutes: 2,
    views_count: 625,
    likes_count: 29,
    comments_count: 0,
    is_published: true,
    published_at: '2026-10-31T17:30:00Z',
  },
  {
    id: 'post-22',
    title: 'El Día Mundial de la Menopausia 2026',
    slug: 'el-dia-mundial-de-la-menopausia-2026',
    excerpt:
      'Actualización internacional sobre terapia hormonal menopáusica individualizada, salud ósea y prevención cardiovascular en la mujer madura.',
    content_html: `
      <p>Con motivo del Día Mundial de la Menopausia, sociedades internacionales de endocrinología y ginecología destacan la importancia de abordar esta etapa con rigor científico y medicina personalizada.</p>
      <p>La evaluación integral debe incluir síntomas vasomotores, salud urogenital, densidad mineral ósea, perfil lipídico y bienestar emocional.</p>
    `,
    cover_image_url: '/images/posts/aceite-lavanda.jpg',
    author: SEED_AUTHORS['redaccion'],
    category: cat('noticias'),
    tags: ['noticias', 'menopausia', 'salud de la mujer'],
    reading_time_minutes: 3,
    views_count: 390,
    likes_count: 21,
    comments_count: 0,
    is_published: true,
    published_at: '2026-10-18T10:00:00Z',
  },
  {
    id: 'post-23',
    title: 'XXI Congreso Nacional de Endocrinología',
    slug: 'xxi-congreso-nacional-de-endocrinologia',
    excerpt:
      'La Sociedad Ecuatoriana de Endocrinología convoca al XXI Congreso Nacional con conferencistas internacionales, simposios clínicos y presentación de trabajos libres.',
    content_html: `
      <p>La Sociedad Ecuatoriana de Endocrinología invita a médicos especialistas, residentes, internistas y profesionales de la salud al <strong>XXI Congreso Nacional de Endocrinología</strong>.</p>
      <h2>Ejes temáticos del programa científico</h2>
      <ul>
        <li>Avances en diabetes tipo 1, tipo 2 y tecnologías de monitoreo continuo.</li>
        <li>Patología tiroidea nodular y cáncer diferenciado de tiroides.</li>
        <li>Obesidad como enfermedad crónica y nuevas terapias incretínicas.</li>
        <li>Metabolismo óseo, osteoporosis y endocrinología reproductiva.</li>
      </ul>
    `,
    cover_image_url: '/images/posts/congreso-endocrino.png',
    author: SEED_AUTHORS['redaccion'],
    category: cat('agenda'),
    tags: ['agenda', 'congresos médicos', 'endocrinología', 'ecuador'],
    reading_time_minutes: 2,
    views_count: 512,
    likes_count: 34,
    comments_count: 0,
    is_published: true,
    published_at: '2026-11-16T13:15:21Z',
  },
];

export const SEED_COMMENTS: PostComment[] = [
  {
    id: 'cmt-1',
    post_id: 'post-1',
    author_name: 'Dra. Patricia Morales',
    content:
      'Excelente reseña histórica del Dr. Pacheco. Recordar el aporte del Dr. Paul Engel (Diego Viga) enriquece profundamente nuestra identidad médica en el Ecuador.',
    is_approved: true,
    created_at: '2026-11-12T14:30:00Z',
  },
  {
    id: 'cmt-2',
    post_id: 'post-1',
    author_name: 'Dr. Carlos Andrade',
    content: 'Muy valiosa publicación para compartir con los residentes de medicina interna y endocrinología.',
    is_approved: true,
    created_at: '2026-11-13T09:15:00Z',
  },
  {
    id: 'cmt-3',
    post_id: 'post-2',
    author_name: 'Dr. Luis Fernando Reyes',
    content:
      'Muy claro el enfoque escalonado. En atención primaria suele sobreindicarse resonancia magnética antes de completar un ciclo adecuado de fisioterapia.',
    is_approved: true,
    created_at: '2026-11-02T16:20:00Z',
  },
  {
    id: 'cmt-4',
    post_id: 'post-5',
    author_name: 'Dra. Sofía Herrera',
    content:
      'Coincido plenamente en la necesidad de bases genómicas representativas de nuestra población andina y mestiza antes de generalizar modelos de IA.',
    is_approved: true,
    created_at: '2026-10-31T11:45:00Z',
  },
];
