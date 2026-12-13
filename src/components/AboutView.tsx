import React from 'react';
import {
  ArrowLeft,
  Award,
  Captions,
  Compass,
  Film,
  Flame,
  Gamepad2,
  Globe,
  HelpCircle,
  MessageCircle,
  Palette,
  ShieldCheck,
  Smile,
  Sparkles,
  StickyNote,
  Upload,
  Users,
  Zap,
} from 'lucide-react';

interface AboutViewProps {
  onBackHome: () => void;
  onOpenRegister: () => void;
  onOpenUpload: () => void;
  onOpenCustomizer: () => void;
}

const HIGHLIGHTS = [
  {
    icon: <Film className="w-4 h-4 rex-accent-text" />,
    title: 'Videos Largos sin enterrar a nadie',
    desc: 'Nuestro algoritmo mixto combina publicaciones recién subidas y canales con pocos suscriptores junto a los más valorados. Así tu primer documental o tutorial siempre recibe visibilidad real en portada.',
  },
  {
    icon: <Sparkles className="w-4 h-4 rex-accent-text" />,
    title: '4 formatos + Idiomas del mundo',
    desc: 'Sube Videos Largos, Imágenes/Memes/GIFs desde tu dispositivo, Microblogging de texto y Pistas de Audio. Todo cuenta con calificación de 1 a 5 estrellas en tiempo real y sección de Otros Idiomas.',
  },
  {
    icon: <Smile className="w-4 h-4 rex-accent-text" />,
    title: '89 Memeticones + GIFs en todo',
    desc: 'Exprésate con memeticones clásicos estilo Memedroid y GIFs animados en los comentarios de videos, imágenes, textos, audios, foro, muros de grupos y en el Chat Global y Chat Privado.',
  },
  {
    icon: <Palette className="w-4 h-4 rex-accent-text" />,
    title: 'Canales de la vieja escuela + Temas',
    desc: 'Personaliza tu canal con GIF de perfil y banner, bandera circular de tu país, música automática de perfil y elige entre temas como RexLand 2009, Cuánto Cabrón 2010 o Frutiger Aero (Vista / 7).',
  },
  {
    icon: <StickyNote className="w-4 h-4 rex-accent-text" />,
    title: 'Anotaciones, Subtítulos CC y Snake',
    desc: 'Crea anotaciones flotantes sobre cualquier video con tiempos exactos, colabora en subtítulos comunitarios (.SRT/.VTT) o presiona las flechas del teclado con el video pausado para jugar al Snake oculto.',
  },
  {
    icon: <Zap className="w-4 h-4 rex-accent-text" />,
    title: 'Foro, Grupos y Chat con Zumbido',
    desc: 'Participa en hilos por categoría, únete a grupos públicos o privados con código y conversa en tiempo real. En el chat privado puedes enviar imágenes/GIFs y usar el botón clásico de Zumbido.',
  },
  {
    icon: <Award className="w-4 h-4 rex-accent-text" />,
    title: 'Rankings Mensuales, Puntos y Rangos',
    desc: 'Cada publicación, comentario, voto de moderación o hilo te suma puntos para subir de nivel, ganar medallas, competir en el Ranking de Usuarios estilo Memedroid y entrar en los Mejores Videos del Mes.',
  },
  {
    icon: <ShieldCheck className="w-4 h-4 rex-accent-text" />,
    title: 'Comunidad protegida y privada',
    desc: 'Moderación comunitaria, filtro automático contra gore real y contenido XXX (sin censurar memes ni humor normal), reportes de usuarios, sesiones persistentes seguras y ajustes de privacidad.',
  },
];

export const AboutView: React.FC<AboutViewProps> = ({
  onBackHome,
  onOpenRegister,
  onOpenUpload,
  onOpenCustomizer,
}) => {
  return (
    <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackHome}
          className="inline-flex items-center gap-1.5 text-xs font-medium opacity-80 hover:opacity-100 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Volver a portada</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenCustomizer}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 rex-accent-text" />
            <span>Probar temas (Cuánto Cabrón / Frutiger Aero)</span>
          </button>
          <button
            type="button"
            onClick={onOpenRegister}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" />
            <span>Crear mi canal</span>
          </button>
        </div>
      </div>

      {/* Hero Intro */}
      <section className="rex-themed-surface rex-bevel p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2 max-w-3xl">
            <div className="inline-flex items-center gap-1.5 text-xs font-mono-nums rex-accent-text font-bold">
              <HelpCircle className="w-4 h-4" />
              <span>GUÍA RÁPIDA PARA NUEVOS MIEMBROS</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold leading-tight">
              ¿De qué trata RexLand?
            </h1>
            <p className="text-sm opacity-90 leading-relaxed">
              RexLand es una plataforma independiente de <strong>videos largos, memes, microblogging y música</strong> con el espíritu libre y personalizable del internet de <strong>2008–2010</strong>. Aquí no mandan algoritmos cerrados que esconden a los canales pequeños ni diseños fríos sin personalidad: cada miembro construye su espacio y la comunidad decide qué brilla cada mes.
            </p>
          </div>

          <img
            src="/assets/aistudio/Polish_20261212_151718367_c8793e22.jpg"
            alt="RexLand"
            className="h-14 w-auto rounded-[4px] bg-white px-2.5 py-1 border border-black/25 object-contain shrink-0"
          />
        </div>

        <div className="pt-3 border-t rex-divider flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold rex-green-btn rounded-[2px] border border-white/20 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Subir mi primera publicación</span>
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rex-dark-btn rex-themed-border cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 rex-accent-text" />
            <span>Explorar la portada</span>
          </button>
        </div>
      </section>

      {/* Feature Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {HIGHLIGHTS.map((item) => (
          <article key={item.title} className="rex-themed-surface rex-bevel p-4 space-y-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rex-subpanel rex-themed-border">{item.icon}</div>
              <h2 className="text-sm font-bold">{item.title}</h2>
            </div>
            <p className="text-xs sm:text-sm opacity-85 leading-relaxed">{item.desc}</p>
          </article>
        ))}
      </div>

      {/* Quick 4-Step Checklist */}
      <section className="rex-themed-surface rex-bevel p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold rex-accent-text">
          <Flame className="w-4 h-4" />
          <span>¿CÓMO EMPEZAR EN 1 MINUTO?</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rex-subpanel rex-themed-border space-y-1">
            <div className="font-mono-nums font-bold rex-accent-text">PASO 1 · TU CANAL</div>
            <p className="opacity-85">
              Regístrate eligiendo tu país (aparecerá un circulito con tu bandera en tu avatar) y tu sesión quedará guardada aunque cierres la pestaña.
            </p>
          </div>
          <div className="p-3 rex-subpanel rex-themed-border space-y-1">
            <div className="font-mono-nums font-bold rex-accent-text">PASO 2 · ESTILO PROPIO</div>
            <p className="opacity-85">
              Abre <strong>Personalizar</strong> para subir un GIF como avatar o banner, poner música en tu perfil o activar el tema Cuánto Cabrón o Frutiger Aero.
            </p>
          </div>
          <div className="p-3 rex-subpanel rex-themed-border space-y-1">
            <div className="font-mono-nums font-bold rex-accent-text">PASO 3 · PUBLICA Y CALIFICA</div>
            <p className="opacity-85">
              Sube videos largos, memes, textos o audios. Vota con 1 a 5 estrellas, añade subtítulos/anotaciones y usa memeticones en comentarios.
            </p>
          </div>
          <div className="p-3 rex-subpanel rex-themed-border space-y-1">
            <div className="font-mono-nums font-bold rex-accent-text">PASO 4 · COMUNIDAD</div>
            <p className="opacity-85">
              Entra al Foro, Grupos o Chat (con imágenes, GIFs y Zumbido privado), modera contenido nuevo y escala en el Ranking Mensual.
            </p>
          </div>
        </div>

        <div className="pt-2 flex flex-wrap items-center gap-4 text-[11px] opacity-75 font-mono-nums">
          <span className="inline-flex items-center gap-1">
            <Captions className="w-3.5 h-3.5 rex-accent-text" /> Subtítulos CC abiertos
          </span>
          <span className="inline-flex items-center gap-1">
            <Gamepad2 className="w-3.5 h-3.5 rex-accent-text" /> Snake oculto al pausar un video + flechas
          </span>
          <span className="inline-flex items-center gap-1">
            <Globe className="w-3.5 h-3.5 rex-accent-text" /> Multi-idioma
          </span>
          <span className="inline-flex items-center gap-1">
            <MessageCircle className="w-3.5 h-3.5 rex-accent-text" /> Chat Global &amp; Privado en vivo
          </span>
        </div>
      </section>
    </div>
  );
};
