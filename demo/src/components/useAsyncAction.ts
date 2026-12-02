import { useCallback, useEffect, useRef, useState } from 'react';

export type Phase = 'idle' | 'submitting' | 'success' | 'error';

export function useAsyncAction() {
  const [phase, setPhase] = useState<Phase>('idle');
  const [message, setMessage] = useState('');
  const mounted = useRef(true);
  const lock = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async (fn: () => { ok: boolean; message: string }) => {
    if (lock.current) return false;
    lock.current = true;
    setPhase('submitting');
    setMessage('');
    await new Promise((resolve) => setTimeout(resolve, 280));
    if (!mounted.current) return false;
    try {
      const result = fn();
      if (!mounted.current) return result.ok;
      setPhase(result.ok ? 'success' : 'error');
      setMessage(result.message);
      return result.ok;
    } catch {
      if (mounted.current) {
        setPhase('error');
        setMessage('Gagal memproses. Tidak ada data yang berubah.');
      }
      return false;
    } finally {
      lock.current = false;
    }
  }, []);

  return { phase, message, busy: phase === 'submitting', run, setPhase, setMessage };
}
