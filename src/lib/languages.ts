export interface ContentLanguageOption {
  code: string;
  label: string;
  shortCode: string;
}

export const CONTENT_LANGUAGES: ContentLanguageOption[] = [
  { code: 'es', label: 'Español', shortCode: 'ES' },
  { code: 'en', label: 'English', shortCode: 'EN' },
  { code: 'pt', label: 'Português', shortCode: 'PT' },
  { code: 'fr', label: 'Français', shortCode: 'FR' },
  { code: 'it', label: 'Italiano', shortCode: 'IT' },
  { code: 'de', label: 'Deutsch', shortCode: 'DE' },
  { code: 'ja', label: '日本語 (Japonés)', shortCode: 'JA' },
  { code: 'other', label: 'Otro idioma', shortCode: 'OTRO' },
];

export const NON_SPANISH_LANGUAGES = CONTENT_LANGUAGES.filter((l) => l.code !== 'es');

export const ALLOWED_LANGUAGE_CODES = new Set(CONTENT_LANGUAGES.map((l) => l.code));

export function normalizeContentLanguage(raw: unknown): string {
  const clean = String(raw ?? 'es').trim().toLowerCase();
  return ALLOWED_LANGUAGE_CODES.has(clean) ? clean : 'es';
}

export function getLanguageLabel(code: string | undefined | null): string {
  const clean = String(code ?? 'es').trim().toLowerCase();
  const match = CONTENT_LANGUAGES.find((l) => l.code === clean);
  return match ? match.label : 'Español';
}

export function getLanguageShortCode(code: string | undefined | null): string {
  const clean = String(code ?? 'es').trim().toLowerCase();
  const match = CONTENT_LANGUAGES.find((l) => l.code === clean);
  return match ? match.shortCode : 'ES';
}
