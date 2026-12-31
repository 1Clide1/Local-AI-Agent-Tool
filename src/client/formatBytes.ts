export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 KB';
  // The next unit begins where the rounded number would reach it. Otherwise it would say 1024 KB.
  if (Math.round(bytes / 1024) < 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1023.95 * 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
}
