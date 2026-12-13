import React from 'react';
import { ArrowLeft, CheckSquare, History, Sparkles } from 'lucide-react';

interface ChangelogViewProps {
  onBackHome: () => void;
}

interface ChangelogRelease {
  version: string;
  date: string;
  title: string;
  tag: string;
  items: string[];
}

const RELEASES: ChangelogRelease[] = [
  {
    version: 'v1.6.0',
    date: '13 dic 2026',
    title: 'Reproducción de Videos Reparada, Tema Paint Ultra-Ligero y Centro de Notificaciones',
    tag: 'Actual',
    items: [
      'Se reparó la carga y reproducción de videos largos con peticiones Range HTTP estables (incluyendo rangos al final del archivo y cabecera HEAD), mejor compatibilidad de tipos MIME (.mp4, .mov, .m4v, .webm, .mkv) y botón de reintento directo en el reproductor.',
      'Nuevo tema oficial Paint Clásico (Bajo Consumo) diseñado especialmente para dispositivos de muy bajos recursos: cero desenfoques, cero sombras, cero animaciones y tipografía del sistema instantánea.',
      'Nuevo Sistema y Sección de Notificaciones en tiempo real respaldado en PostgreSQL: campana en la cabecera con contador vivo de alertas no leídas para comentarios, estrellas, suscripciones, boletines, chats privados, zumbidos, foro, grupos y moderación.',
    ],
  },
  {
    version: 'v1.5.0',
    date: '13 dic 2026',
    title: 'Temas Cuánto Cabrón y Frutiger Aero, Seguridad, Sesiones Persistentes, Rankings y Memeticones Totales',
    tag: 'Comunidad y Seguridad',
    items: [
      'Se añadieron los temas visuales oficiales Cuánto Cabrón (2010) y Frutiger Aero (estilo Windows Vista / 7 con vidrio esmerilado y burbujas animadas).',
      'Sesión persistente real: al cerrar o recargar el navegador tu cuenta permanece iniciada mediante cookies seguras HttpOnly respaldadas en PostgreSQL, con opción para cerrar sesión en todos los dispositivos.',
      'Chat Global y Chat Privado multimedia con subida directa de imágenes o GIFs animados y panel completo de Memeticones, ahora también disponibles en microblog, foro, grupos y boletines.',
      'Nuevos rankings oficiales de Mejores Videos del Mes y Ranking de Usuarios tipo Memedroid, junto con el circulito de bandera del país en los avatares.',
      'Filtro balanceado Anti-Gore y Anti-XXX (sin falsos positivos en humor cotidiano), opción para reportar usuarios con cola en Moderación, controles de privacidad y guía "¿De qué trata RexLand?" para recién llegados.',
    ],
  },
  {
    version: 'v1.4.0',
    date: '12 dic 2026',
    title: 'Identidad oficial, Memeticones, Otros Idiomas, Reglas y Changelog',
    tag: 'Identidad',
    items: [
      'Se integró el logotipo oficial de RexLand en cabecera, pie de página e ícono del sitio.',
      'Se incorporaron los 89 memeticones estilo Memedroid con buscador integrado para comentar en videos largos, imágenes/memes, microblog, pistas de audio y respuestas del foro.',
      'Se añadió el selector de idioma al publicar contenido junto con la sección dedicada Otros Idiomas y filtros por idioma (English, Português, Français, Italiano, Deutsch, 日本語 y más).',
      'Se publicaron las páginas oficiales de Reglas de la Página y Changelog accesibles desde la barra superior y el pie de página.',
    ],
  },
  {
    version: 'v1.3.0',
    date: '11 dic 2026',
    title: 'Comunidad completa: Foro, Grupos, Chat con Zumbido, Moderación y Rangos',
    tag: 'Comunidad',
    items: [
      'Foro completo con categorías configurables, hilos de discusión, respuestas con imágenes/GIFs y contadores de actividad.',
      'Grupos públicos y privados con muro propio, gestión de miembros y acceso mediante código de invitación.',
      'Chat Global y Chat Privado en tiempo real sobre WebSockets con estado en línea y botón exclusivo de Zumbido (vibración de pantalla + sonido alerta).',
      'Sistema de Moderación Comunitaria para votar aprobaciones o rechazos de nuevas publicaciones, junto con puntos, niveles, rangos y medallas desbloqueables.',
      'Se dejó la plataforma completamente limpia de contenido de relleno para estrenarse con publicaciones reales de usuarios.',
    ],
  },
  {
    version: 'v1.2.0',
    date: '10 dic 2026',
    title: 'Anotaciones flotantes, Subtítulos comunitarios, Boletines y Snake oculto',
    tag: 'Reproductor',
    items: [
      'Editor interactivo de anotaciones flotantes sobre el reproductor de video con tiempos de inicio/fin, colores, estilos y enlaces a otros videos.',
      'Sistema colaborativo de subtítulos CC editables por cualquier usuario registrado en múltiples idiomas.',
      'Boletines enviados por los creadores a la bandeja de sus suscriptores con opción de adjuntar publicaciones.',
      'Juego oculto de la serpiente (Snake) que se activa al pulsar las flechas del teclado mientras el video está pausado o cargando.',
    ],
  },
  {
    version: 'v1.1.0',
    date: '09 dic 2026',
    title: 'Multi-formato, calificación de 5 estrellas y personalización extrema',
    tag: 'Estudio y Canal',
    items: [
      'Secciones separadas para Videos Largos, Imágenes/Memes, Microblogging de texto y Pistas de Audio.',
      'Calificación en tiempo real de 1 a 5 estrellas en todas las publicaciones y comentarios, además de subida directa de imágenes o GIFs animados en comentarios.',
      'Personalización extrema de canal e interfaz global: colores, tipografías, bordes, patrones retro, avatar/banner con GIF animado y reproductor de música automático en el perfil.',
    ],
  },
  {
    version: 'v1.0.0',
    date: '08 dic 2026',
    title: 'Lanzamiento inicial de RexLand',
    tag: 'Base',
    items: [
      'Registro e inicio de sesión propios almacenados en PostgreSQL (Cloud SQL).',
      'Reproductor HTML5 retro con estética verde, negro y gris oscuro inspirada en 2008-2010.',
      'Algoritmo de portada mixta diseñado para priorizar videos nuevos y canales con pocos suscriptores sin enterrar a los creadores pequeños.',
    ],
  },
];

export const ChangelogView: React.FC<ChangelogViewProps> = ({ onBackHome }) => {
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver a portada</span>
        </button>
      </div>

      <section className="rex-themed-surface rex-bevel p-5 space-y-2">
        <div className="flex items-center gap-2 text-xs font-mono-nums rex-accent-text">
          <History className="w-4 h-4" />
          <span>HISTORIAL DE VERSIONES</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold">Changelog de RexLand</h1>
        <p className="text-xs sm:text-sm opacity-80 max-w-[75ch] leading-relaxed">
          Registro cronológico de mejoras, herramientas para creadores y funciones comunitarias implementadas en la plataforma.
        </p>
      </section>

      <div className="space-y-4">
        {RELEASES.map((release, index) => (
          <article key={release.version} className="rex-themed-surface rex-bevel overflow-hidden">
            <div className="px-4 py-2.5 rex-subpanel border-b rex-divider flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 text-xs font-mono-nums font-bold rounded-[2px] ${
                    index === 0 ? 'rex-accent-fill' : 'rex-subpanel rex-themed-border rex-accent-text'
                  }`}
                >
                  {index === 0 && <Sparkles className="w-3 h-3" />}
                  <span>{release.version}</span>
                </span>
                <span className="text-sm font-bold">{release.title}</span>
              </div>

              <div className="flex items-center gap-2 text-[11px] font-mono-nums opacity-75">
                <span className="px-1.5 py-0.5 rex-subpanel rex-themed-border">{release.tag}</span>
                <span>{release.date}</span>
              </div>
            </div>

            <ul className="p-4 space-y-2">
              {release.items.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm opacity-90 leading-relaxed">
                  <CheckSquare className="w-3.5 h-3.5 rex-accent-text shrink-0 mt-1" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </div>
  );
};
