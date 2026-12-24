export const startupTimeouts = [12000, 18000, 24000, 30000] as const;
const retryDelays = [1200, 3000, 6000] as const;

export function isRetryableStartupError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  if ('status' in error && typeof error.status === 'number') {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }
  return error instanceof TypeError || error instanceof SyntaxError ||
    ('name' in error && (error.name === 'AbortError' || error.name === 'TimeoutError'));
}

function waitForRetry(delay: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException('Cancelled', 'AbortError')); return; }
    const abort = () => {
      clearTimeout(timer);
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, delay);
    signal.addEventListener('abort', abort, { once: true });
  });
}

// The initial, read-only session lookup gets longer timeouts on slower networks.
// A fresh login, logout or unmount cancels the entire sequence.
export async function retryStartup<T>(
  request: (timeoutMs: number) => Promise<T>,
  signal: AbortSignal,
  onAttempt: (attempt: number) => void,
): Promise<T> {
  for (let i = 0; i < startupTimeouts.length; i++) {
    if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
    onAttempt(i + 1);
    try {
      const result = await request(startupTimeouts[i]);
      if (signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      return result;
    } catch (error) {
      if (signal.aborted || i === startupTimeouts.length - 1 || !isRetryableStartupError(error)) throw error;
      await waitForRetry(retryDelays[i], signal);
    }
  }
  throw new Error('Startup retries exhausted');
}
