import { useEffect, useState } from 'react';

/** `value`, but only once it has stopped changing for `delay` ms. Keeps a search box from sending one request per keystroke. */
export function useDebounced<T>(value: T, delay = 350): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return settled;
}
