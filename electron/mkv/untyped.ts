import { LIMITS } from '../../shared/limits';

/** Readers for parsed JSON and XML. A value of an unexpected type gives the fallback instead of an error. */

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/** The XML parser returns an element that occurs once as a plain value, and only repeated ones as an array. */
export function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return value === undefined || value === null ? [] : [value];
}

export function asText(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value.slice(0, LIMITS.mediaTextLength) : fallback;
}

export function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}
