import { useEffect, useState } from 'react';

export function useLoad<T>(load: () => Promise<T>, version = 0) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<unknown>();
  const [pending, setPending] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setPending(true);
    setError(undefined);
    void load().then(
      (value) => { if (active) setData(value); },
      (cause: unknown) => { if (active) setError(cause); },
    ).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [load, attempt, version]);

  return { data, setData, error, pending, retry: () => setAttempt((value) => value + 1) };
}
