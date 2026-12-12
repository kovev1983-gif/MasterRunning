import { createHash, randomBytes } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireValue(condition, message, status = 400) {
  if (!condition) throw new HttpError(status, message);
}
export function string(value, max, label, optional = false) {
  if (optional && value == null) return '';
  requireValue(
    typeof value === 'string' && value.length <= max && (optional || value.trim()),
    label,
  );
  return value.trim();
}
export function integer(value, min, max, label) {
  requireValue(Number.isSafeInteger(value) && value >= min && value <= max, label);
  return value;
}
export function choice(value, options, label) {
  requireValue(options.includes(value), label);
  return value;
}
export function recordId(value) {
  requireValue(
    typeof value === 'string' && /^[\w-]{10,85}$/.test(value),
    'Некорректный идентификатор',
  );
  return value;
}
export const digest = (value) => createHash('sha256').update(value).digest('hex');
export const token = () => randomBytes(32).toString('base64url');
