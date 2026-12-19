import { useState } from 'react';
import { ArrowRight, Download, HelpCircle } from 'lucide-react';
import { chooseHypothesisTask, getHypothesisLog } from '../api/hypotheses';
import type { ApiAbilityHypothesis, ApiHypothesisTask } from '../types/api';

interface UnsureAbilitiesPanelProps {
  items: ApiAbilityHypothesis[];
  onStart: (hypothesis: ApiAbilityHypothesis) => void;
}

export function UnsureAbilitiesPanel({ items, onStart }: UnsureAbilitiesPanelProps) {
  const [choice, setChoice] = useState<ApiHypothesisTask | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) return null;

  const findTask = async (item: ApiAbilityHypothesis) => {
    if (item.session_id) {
      onStart(item);
      return;
    }
    setBusyId(item.id);
    setError(null);
    try {
      setChoice(await chooseHypothesisTask(item.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '没有找到任务，请稍后再试。');
    } finally {
      setBusyId(null);
    }
  };

  const downloadLog = async () => {
    setError(null);
    try {
      const blob = new Blob([JSON.stringify(await getHypothesisLog(), null, 2)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = '能力变化记录.json';
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '下载失败，请稍后再试。');
    }
  };

  return (
    <section aria-label="还不确定的能力" className="mx-auto mt-4 w-full max-w-3xl rounded-2xl border border-amber-200 bg-amber-50/50 p-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-stone-900"><HelpCircle className="h-4 w-4 text-amber-700" />还不确定的能力（{items.length}）</h3>
          <p className="mt-1 text-xs text-stone-600">挑一个，做个小任务试试，再由你决定像不像你。</p>
        </div>
        <button type="button" onClick={() => void downloadLog()} className="flex items-center gap-1 text-xs text-stone-600 underline underline-offset-2"><Download className="h-3.5 w-3.5" />下载变化记录</button>
      </div>
      <ul className="mt-3 space-y-2">
        {items.map(item => (
          <li key={item.id} className="rounded-xl border border-amber-100 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-stone-900">{item.proposal.title}</p>
                <p className="mt-0.5 text-xs leading-5 text-stone-600">{item.proposal.description}</p>
              </div>
              {choice?.hypothesis.id !== item.id && (
                <button type="button" disabled={busyId !== null} onClick={() => void findTask(item)} className="craft-btn-secondary shrink-0 px-4 py-2 text-xs disabled:opacity-50">
                  {busyId === item.id ? '正在找任务…' : item.awaiting_decision ? '做完了，去决定' : item.session_id ? '接着做' : '做个小任务试试'}
                </button>
              )}
            </div>
            {choice?.hypothesis.id === item.id && (
              <div className="mt-3 rounded-lg bg-stone-50 p-3">
                <p className="text-xs font-semibold text-stone-900">推荐任务：{choice.task_title}</p>
                <p className="mt-1 text-xs leading-5 text-stone-600">{choice.reason}</p>
                <button type="button" onClick={() => onStart(choice.hypothesis)} className="craft-btn-black mt-2 flex items-center gap-1.5 px-4 py-2 text-xs">开始做<ArrowRight className="h-3.5 w-3.5" /></button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-2 text-xs text-rose-700">{error}</p>}
    </section>
  );
}
