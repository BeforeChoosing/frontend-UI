import { apiRequest } from './client';
import type {
  ApiAbilityHypothesis,
  ApiCardProposal,
  ApiHypothesisDecision,
  ApiHypothesisTask,
} from '../types/api';

const BASE = '/profile/hypotheses';

export function listHypotheses(): Promise<ApiAbilityHypothesis[]> {
  return apiRequest<ApiAbilityHypothesis[]>(BASE);
}

export function saveHypotheses(
  cards: ApiCardProposal[],
  origin: 'experience' | 'task' = 'experience',
): Promise<ApiAbilityHypothesis[]> {
  return apiRequest<ApiAbilityHypothesis[]>(BASE, {
    method: 'POST',
    body: JSON.stringify({ cards, origin }),
  });
}

export function chooseHypothesisTask(id: string): Promise<ApiHypothesisTask> {
  return apiRequest<ApiHypothesisTask>(`${BASE}/${encodeURIComponent(id)}/task`, { method: 'POST' });
}

export function decideHypothesis(
  id: string,
  body: { session_id: string; decision: ApiHypothesisDecision; title?: string; description?: string },
): Promise<ApiAbilityHypothesis> {
  return apiRequest<ApiAbilityHypothesis>(`${BASE}/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function getHypothesisLog(): Promise<unknown[]> {
  return apiRequest<unknown[]>(`${BASE}/log`);
}
