// Pure fail-closed classification for unattended, read-only browser audits.
export function isProtectionInterstitial(title) {
  if (typeof title !== 'string') return false;
  const text = title.trim().replace(/\s+/g, ' ');
  return /^(?:one moment, please|just a moment|checking your browser|verify you are human)[.!…]*$/i.test(text) ||
    /^attention required!? \| cloudflare[.!…]*$/i.test(text);
}

export function classifyReadOnlyObservation({ httpStatus, title, blockedWrites } = {}) {
  if (isProtectionInterstitial(title)) return 'challenge';
  if (!Number.isInteger(httpStatus) || httpStatus < 200 || httpStatus >= 400) return 'http_error';
  if (!Number.isInteger(blockedWrites) || blockedWrites !== 0) return 'blocked_write_requests';
  return 'observed';
}
