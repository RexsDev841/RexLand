// Balanced anti-gore and anti-XXX filter:
// Strictly blocks explicit XXX pornography, adult porn sites, CSAM, zoophilia, and extreme real-world gore/snuff,
// while intentionally allowing normal internet humor, gaming violence, and mild Spanish/English profanity.

export interface SafetyCheckResult {
  allowed: boolean;
  reason?: string;
}

const HARD_BLOCK_PATTERNS: Array<{ pattern: RegExp; category: string }> = [
  // Extreme gore & snuff
  {
    pattern: /\b(decapitad[oa]s?|decapitation|descuartizad[oa]s?|dismember(ed|ment)?|gore\s*(extremo|real|video)|snuff\s*(film|video)?|necrofilia|necrophilia|zoofilia|zoophilia|bestiality|pedofilia|pedophilia|csam|child\s*porn|porno\s*infantil|caldo\s*de\s*pollo|violaci[oó]n\s*real|tortura\s*real|ejecuci[oó]n\s*(real|narco)|destripad[oa]s?|v[ií]sceras\s*reales|suicidio\s*en\s*vivo)\b/i,
    category: 'contenido gore extremo o violencia gráfica ilegal',
  },
  // Explicit XXX pornography & adult portals
  {
    pattern: /\b(xxx+|pornhub|xvideos|xnxx|xhamster|redtube|youporn|brazzers|bangbros|chaturbate|stripchat|livejasmin|spankbang|eporner|rule34\.xxx|onlyfans\.com|pornograf[ií]a|pornography|porno\s*(casero|gratis|hd|en\s*vivo|xxx)|sexo\s*expl[ií]cito|explicit\s*sex|gangbang|bukkake|creampie|cumshot|deepthroat|blowjob|handjob|follad[ao]s?\s*(xxx|duro|anal)|sexo\s*anal\s*xxx|packs?\s*(xxx|hot|desnudas)|nudes\s*xxx|hentai\s*xxx|bdsm\s*extremo|penetraci[oó]n\s*expl[ií]cita)\b/i,
    category: 'contenido sexual explícito (XXX)',
  },
];

function normalizeForFilter(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function checkTextSafety(rawText: string): SafetyCheckResult {
  if (!rawText || typeof rawText !== 'string') {
    return { allowed: true };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return { allowed: true };
  }

  const normalized = normalizeForFilter(trimmed);

  for (const rule of HARD_BLOCK_PATTERNS) {
    if (rule.pattern.test(trimmed) || rule.pattern.test(normalized)) {
      return {
        allowed: false,
        reason: `Bloqueado por el filtro de seguridad de RexLand: no se permite ${rule.category}.`,
      };
    }
  }

  return { allowed: true };
}

export function assertCleanCommunityText(
  fields: Array<{ label: string; value?: string | null }>,
): string | null {
  for (const field of fields) {
    if (!field.value) continue;
    const res = checkTextSafety(field.value);
    if (!res.allowed) {
      return `${field.label}: ${res.reason}`;
    }
  }
  return null;
}

export function isUnsafeFilename(filename?: string | null): boolean {
  if (!filename) return false;
  return !checkTextSafety(filename).allowed;
}
