import { isValidE164, normalizeBrazilianWhatsappPhone } from '@/lib/whatsapp/phone-utils';

/**
 * Matches strings that are only phone/LID digits, JIDs, punctuation, or
 * whitespace — never a real human pushName.
 * Examples: "5548988003260", "+55 48 98800-3260", "247931416395799",
 * "247931416395799@lid", "5548988003260@c.us".
 */
const NUMERIC_OR_JID_PATTERN =
  /^[+\d().:\s-]+(?:@(?:c\.us|s\.whatsapp\.net|lid|g\.us))?$/i;

/**
 * WhatsApp Linked IDs (LIDs) are opaque 14–15 digit identifiers that are NOT
 * phone numbers (e.g. "247931416395799", "11163022704704").
 *
 * Brazilian E.164 phone numbers are 12–13 digits starting with "55".
 * Any 14+ digit string that does not look like a normal country-code phone
 * (or any JID ending in `@lid`) must never be stored as a contact phone.
 */
export function isLidJid(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().toLowerCase().endsWith('@lid');
}

export function isGroupJid(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim().toLowerCase().endsWith('@g.us');
}

/**
 * Heuristic to identify legacy LID digits that were previously persisted into
 * `contacts.phone` without the `@lid` suffix (such as 14–15 digit numbers like
 * "247931416395799" or "11163022704704").
 */
export function isLikelyLidDigits(digits: string | null | undefined): boolean {
  const clean = String(digits || '').replace(/\D/g, '');
  if (!clean) return false;
  // Standard Brazilian phones are 12 or 13 digits starting with 55.
  if (clean.startsWith('55') && (clean.length === 12 || clean.length === 13)) {
    return false;
  }
  // WhatsApp LIDs are 14-15+ digits (and occasionally 13+ digits starting with
  // prefixes that are not valid Brazilian numbers). Treat 14+ digit strings
  // outside standard E.164 lengths or >15 digits as LID-like.
  if (clean.length >= 14) return true;
  return false;
}

/**
 * Extract a normalized E.164-like phone number (digits only, with Brazilian
 * 9th-digit normalization -> e.g. `5548988003260`) from a WAHA JID or raw
 * phone string. Returns `''` for `@lid`, `@g.us`, `status@broadcast`, or
 * non-phone values.
 */
export function extractNormalizedPhone(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const lower = trimmed.toLowerCase();
  if (
    lower === 'status@broadcast' ||
    lower.endsWith('@lid') ||
    lower.endsWith('@g.us') ||
    lower.endsWith('@broadcast') ||
    lower.endsWith('@newsletter')
  ) {
    return '';
  }

  // Strip JID domain and device suffix (e.g. "5548988003260:12@s.whatsapp.net" -> "5548988003260")
  const userPart = trimmed.split('@')[0].split(':')[0];
  const digits = userPart.replace(/\D/g, '');
  if (!digits) return '';

  // Reject opaque LID numbers even if the `@lid` suffix was stripped upstream.
  if (isLikelyLidDigits(digits)) return '';

  const normalized = normalizeBrazilianWhatsappPhone(digits);
  return isValidE164(normalized) ? normalized : '';
}

/**
 * Returns true if `value` is a real display name (pushName / saved name)
 * rather than empty text, a phone number, a LID, a JID, or the instance's own
 * name.
 */
export function isUsablePushName(
  value: string | null | undefined,
  blockedNames: Array<string | null | undefined> = []
): boolean {
  if (!value || typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (NUMERIC_OR_JID_PATTERN.test(trimmed)) return false;

  const lower = trimmed.toLowerCase();
  if (lower === 'unknown' || lower === 'desconhecido') return false;

  for (const blocked of blockedNames) {
    if (blocked && blocked.trim().toLowerCase() === lower) {
      return false;
    }
  }
  return true;
}

/**
 * Pick the first usable human pushName from a prioritized list of candidates.
 */
export function pickPushName(
  candidates: Array<string | null | undefined>,
  blockedNames: Array<string | null | undefined> = []
): string | null {
  for (const candidate of candidates) {
    if (isUsablePushName(candidate, blockedNames)) {
      return candidate!.trim();
    }
  }
  return null;
}

/**
 * Returns true when an existing contact's `name` is empty or just a placeholder
 * (phone number, LID digits, JID, channel name, or instance pushName) and
 * should be overwritten once a real pushName is available.
 */
export function isPlaceholderContactName(
  existingName: string | null | undefined,
  extras: {
    phone?: string | null;
    lidDigits?: string | null;
    channelName?: string | null;
    mePushName?: string | null;
  } = {}
): boolean {
  if (!existingName || !existingName.trim()) return true;
  const trimmed = existingName.trim();
  if (NUMERIC_OR_JID_PATTERN.test(trimmed)) return true;

  const lower = trimmed.toLowerCase();
  if (lower === 'unknown' || lower === 'desconhecido') return true;

  const compare = [
    extras.phone,
    extras.lidDigits,
    extras.channelName,
    extras.mePushName,
  ];
  for (const val of compare) {
    if (val && val.trim().toLowerCase() === lower) return true;
  }
  return false;
}
