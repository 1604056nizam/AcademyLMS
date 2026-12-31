export const WHATSAPP_E164_REGEX = /^\+[1-9]\d{6,14}$/;

export function normalizeWhatsAppNumber(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : `+${digits}`;
}

export function isValidWhatsAppNumber(normalized: string): boolean {
  return WHATSAPP_E164_REGEX.test(normalized);
}
