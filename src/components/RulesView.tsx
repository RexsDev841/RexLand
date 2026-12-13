import React from 'react';
import { ArrowLeft, BookOpen, CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';

interface RulesViewProps {
  onBackHome: () => void;
  onOpenModeration: () => void;
}

const COMMUNITY_RULES = [
  {
    number: '01',
    title: 'Convivencia y respeto en toda la plataforma',
    summary:
      'Debate ideas, comenta videos y bromea con memeticones sin cruzar la línea hacia el acoso, amenazas, odio o exposición de datos privados (doxxing).',
    details: [
      'Se permite el humor ácido y la crítica constructiva, pero no los ataques personales ni el hostigamiento continuo a otros usuarios.',
      'Respeta las normas internas de cada grupo público o privado al que te unas.',
    ],
  },
  {
    number: '02',
    title: 'Contenido permitido y seguridad técnica',
    summary:
      'Solo sube videos, imágenes, GIFs, textos y pistas de audio lícitas y seguras para la comunidad.',
    details: [
      'Queda prohibido publicar material ilegal, violencia extrema sin contexto documental, contenido sexual explícito, estafas o enlaces maliciosos.',
      'No intentes explotar formularios, APIs o subidas de archivos para saturar el servidor.',
    ],
  },
  {
    number: '03',
    title: 'Idiomas, categorías y etiquetas honestas',
    summary:
      'Usa títulos descriptivos, elige la categoría adecuada y marca correctamente el idioma de tu publicación.',
    details: [
      'Si subes material en inglés, portugués, francés, japonés u otro idioma distinto al español, selecciona ese idioma para que aparezca en Otros Idiomas.',
      'Evita el clickbait engañoso y el spam repetitivo de etiquetas no relacionadas.',
    ],
  },
  {
    number: '04',
    title: 'Anotaciones, subtítulos comunitarios y memeticones',
    summary:
      'Las herramientas colaborativas existen para mejorar la experiencia de visualización, no para arruinarla.',
    details: [
      'No cubras toda la pantalla del video con anotaciones basura ni borres subtítulos correctos escritos por otros miembros.',
      'En los comentarios, combina texto, memeticones y GIFs sin inundar los hilos con repeticiones vacías.',
    ],
  },
  {
    number: '05',
    title: 'Moderación comunitaria y uso del Zumbido',
    summary:
      'Los votos de moderación y el chat en tiempo real dependen de la buena fe de los miembros.',
    details: [
      'Aprueba o rechaza publicaciones nuevas según las reglas de RexLand, no por revanchas personales.',
      'El botón de Zumbido es exclusivo del chat privado; respeta cuando un contacto te pida bajar la frecuencia.',
    ],
  },
  {
    number: '06',
    title: 'Cuentas, canales y propiedad intelectual',
    summary:
      'Cada creador es responsable del material que aloja en su canal y en los boletines para suscriptores.',
    details: [
      'No suplantes la identidad de otros creadores ni uses nombres de usuario pensados para confundir.',
      'Si compartes material de terceros con fines educativos, de archivo o comentario, acredita siempre la fuente original.',
    ],
  },
];

export const RulesView: React.FC<RulesViewProps> = ({ onBackHome, onOpenModeration }) => {
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver a portada</span>
        </button>

        <button
          type="button"
          onClick={onOpenModeration}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rex-dark-btn rex-themed-border cursor-pointer"
        >
          <ShieldCheck className="w-3.5 h-3.5 rex-accent-text" />
          <span>Ir a Moderación Comunitaria</span>
        </button>
      </div>

      <section className="rex-themed-surface rex-bevel p-5 space-y-2">
        <div className="flex items-center gap-2 text-xs font-mono-nums rex-accent-text">
          <BookOpen className="w-4 h-4" />
          <span>NORMATIVA DE LA COMUNIDAD REXLAND</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold">Reglas de la Página</h1>
        <p className="text-xs sm:text-sm opacity-80 max-w-[75ch] leading-relaxed">
          RexLand funciona con moderación comunitaria y descubrimiento justo para creadores pequeños.
          Al registrarte y publicar videos, imágenes, textos, audios o mensajes en el foro y chat, aceptas respetar estas reglas básicas.
        </p>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {COMMUNITY_RULES.map((rule) => (
          <article key={rule.number} className="rex-themed-surface rex-bevel p-4 space-y-2.5">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-xs font-mono-nums font-bold rex-accent-fill rounded-[2px]">
                REGLA {rule.number}
              </span>
              <h2 className="text-sm font-bold">{rule.title}</h2>
            </div>

            <p className="text-xs opacity-90 leading-relaxed">{rule.summary}</p>

            <ul className="space-y-1.5 pt-1 border-t rex-divider">
              {rule.details.map((detail, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs opacity-75 leading-relaxed">
                  <CheckCircle2 className="w-3.5 h-3.5 rex-accent-text shrink-0 mt-0.5" />
                  <span>{detail}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <section className="rex-themed-surface rex-bevel p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 text-xs opacity-85">
          <ShieldAlert className="w-4 h-4 text-[#facc15] shrink-0 mt-0.5" />
          <span>
            Las publicaciones nuevas pueden ser aprobadas o rechazadas por la comunidad desde la pestaña de Moderación cuando acumulen votos suficientes.
          </span>
        </div>
        <button
          type="button"
          onClick={onOpenModeration}
          className="px-4 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 shrink-0 cursor-pointer"
        >
          Revisar cola de moderación
        </button>
      </section>
    </div>
  );
};
