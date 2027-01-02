// A second timer gives a suspended tab a turn to deliver queued replies on
// waking. Never compare wall-clock timestamps across a suspend/resume.
export const ARCHIVE_GRACE_MS = 15_000;

export function archiveWatchdog(expire: () => void, bytes: number, waitMs = 60_000 + Math.ceil(bytes / 1_048_576) * 1000) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const renew = () => {
    clear();
    timer = setTimeout(() => {
      timer = setTimeout(expire, ARCHIVE_GRACE_MS);
    }, waitMs);
  };
  return { clear, renew };
}
