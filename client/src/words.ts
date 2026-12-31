/** A stretch of time in milliseconds, put into words such as 2m 10s. */
export function length(ms: number) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : s ? `${m}m ${s}s` : `${m}m`;
}
