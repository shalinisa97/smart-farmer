import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from '../services/api';

/**
 * Small data-fetching hook: GET a path, expose { data, loading, error, reload, setData }.
 * Requests are aborted on unmount / dependency change so stale responses never win.
 */
export function useApi(path, { enabled = true, initialData = null } = {}, deps = []) {
  const [data, setData] = useState(initialData);
  const [loading, setLoading] = useState(Boolean(enabled && path));
  const [error, setError] = useState(null);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    if (!enabled || !path) {
      setLoading(false);
      return undefined;
    }
    const controller = new AbortController();
    const mySeq = ++seq.current;
    setLoading(true);
    setError(null);
    apiGet(path, { signal: controller.signal })
      .then((res) => {
        if (mySeq === seq.current) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        if (mySeq === seq.current) {
          setError(err);
          setLoading(false);
        }
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, enabled, tick, ...deps]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, setData, loading, error, reload, setError };
}

/** Debounce a fast-changing value (used for text search filters). */
export function useDebounced(value, delay = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delay);
    return () => clearTimeout(t);
  }, [value, delay]);
  return v;
}

/** Close a popover/dropdown when clicking outside its ref. */
export function useClickOutside(ref, handler, enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    const onDown = (e) => {
      if (ref.current && !ref.current.contains(e.target)) handler?.(e);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [ref, handler, enabled]);
}
