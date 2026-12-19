import { useCallback, useEffect, useRef, useState } from 'react';
import { listHypotheses } from '../api/hypotheses';
import type { ApiAbilityHypothesis } from '../types/api';

/** Abilities the student is still unsure about, loaded per account. */
export function useHypotheses(enabled: boolean, accountId?: string) {
  const [items, setItems] = useState<ApiAbilityHypothesis[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const generationRef = useRef(0);

  const refresh = useCallback(async () => {
    const generation = ++generationRef.current;
    if (!enabled || !accountId) {
      setItems([]);
      setLoadedFor(null);
      return;
    }
    let next: ApiAbilityHypothesis[] | null = null;
    try {
      next = await listHypotheses();
    } catch (cause) {
      console.warn('读取还不确定的能力失败。', cause);
    }
    if (generationRef.current !== generation) return;
    if (next) setItems(next);
    setLoadedFor(accountId);
  }, [accountId, enabled]);

  useEffect(() => {
    setItems([]);
    void refresh();
  }, [refresh]);

  return {
    pending: items.filter(item => item.status === 'pending'),
    ready: Boolean(accountId) && loadedFor === accountId,
    refresh,
  };
}
