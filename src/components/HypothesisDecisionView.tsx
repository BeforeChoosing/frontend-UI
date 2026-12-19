import { useState } from 'react';
import { decideHypothesis } from '../api/hypotheses';
import type {
  ApiAbilityHypothesis,
  ApiDynamicTrialSession,
  ApiHypothesisDecision,
  ApiTrialTaskDefinition,
} from '../types/api';

const OPTIONS: Array<{ value: ApiHypothesisDecision; label: string; hint: string }> = [
  { value: 'accept', label: '像我', hint: '放进我的能力卡' },
  { value: 'revise', label: '改一下再收', hint: '换成更准确的说法' },
  { value: 'uncertain', label: '还是不确定', hint: '先留着，以后再试' },
  { value: 'reject', label: '不像我', hint: '以后不再提它' },
];

interface HypothesisDecisionViewProps {
  hypothesis: ApiAbilityHypothesis;
  task: ApiTrialTaskDefinition;
  session: ApiDynamicTrialSession;
  onDecided: (result: ApiAbilityHypothesis) => Promise<unknown> | void;
}

export function HypothesisDecisionView({ hypothesis, task, session, onDecided }: HypothesisDecisionViewProps) {
  const { proposal } = hypothesis;
  const [decision, setDecision] = useState<ApiHypothesisDecision | null>(null);
  const [title, setTitle] = useState(proposal.title);
  const [description, setDescription] = useState(proposal.description);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const evaluation = session.evaluation;
  const changed = Boolean(title.trim() && description.trim())
    && (title.trim() !== proposal.title || description.trim() !== proposal.description);

  const submit = async () => {
    if (!decision || saving) return;
    setSaving(true);
    setError(null);
    try {
      const result = await decideHypothesis(hypothesis.id, {
        session_id: session.id,
        decision,
        ...(decision === 'revise' ? { title: title.trim(), description: description.trim() } : {}),
      });
      await onDecided(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请再试一次。');
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto min-h-[calc(100vh-64px)] max-w-3xl px-5 py-8">
      <div className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
        <p className="text-xs text-stone-500">任务做完了，现在由你决定</p>
        <h1 className="mt-1 font-serif text-xl text-stone-900">“{proposal.title}”像你吗？</h1>
        <p className="mt-2 text-sm leading-6 text-stone-600">{proposal.description}</p>

        <section className="mt-5 rounded-2xl border border-stone-200 p-4">
          <h2 className="text-sm font-semibold text-stone-900">你在任务里写了什么</h2>
          <dl className="mt-2 max-h-72 space-y-3 overflow-y-auto">
            {task.steps.filter(step => session.answer.step_answers[step.id]?.trim()).map(step => (
              <div key={step.id}>
                <dt className="text-xs text-stone-500">{step.title}</dt>
                <dd className="mt-0.5 whitespace-pre-line text-sm leading-6 text-stone-800">{session.answer.step_answers[step.id]}</dd>
              </div>
            ))}
          </dl>
        </section>

        {evaluation && (
          <section className="mt-3 rounded-2xl bg-stone-50 p-4 text-sm leading-6 text-stone-700">
            <h2 className="text-sm font-semibold text-stone-900">AI 对整个任务的看法，仅供参考</h2>
            {evaluation.strengths?.[0] && <p className="mt-1">做得好的：{evaluation.strengths[0]}</p>}
            {evaluation.gaps?.[0] && <p className="mt-1">还可以加强：{evaluation.gaps[0]}</p>}
          </section>
        )}

        <div className="mt-5 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="你的决定">
          {OPTIONS.map(option => (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={decision === option.value}
              disabled={saving}
              onClick={() => setDecision(option.value)}
              className={`rounded-2xl border p-3 text-left ${decision === option.value ? 'border-stone-900 bg-stone-900 text-white' : 'border-stone-200 bg-white text-stone-900'}`}
            >
              <span className="block text-sm font-semibold">{option.label}</span>
              <span className={`mt-0.5 block text-xs ${decision === option.value ? 'text-stone-300' : 'text-stone-500'}`}>{option.hint}</span>
            </button>
          ))}
        </div>

        {decision === 'revise' && (
          <div className="mt-3 grid gap-2">
            <label className="text-xs text-stone-600">名称
              <input value={title} maxLength={80} onChange={event => setTitle(event.target.value)} className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900" />
            </label>
            <label className="text-xs text-stone-600">说明
              <textarea value={description} maxLength={240} rows={3} onChange={event => setDescription(event.target.value)} className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900" />
            </label>
          </div>
        )}

        {error && <p role="alert" className="mt-3 text-xs text-rose-700">{error}</p>}
        <button type="button" disabled={!decision || saving || (decision === 'revise' && !changed)} onClick={() => void submit()} className="craft-btn-black mt-5 px-5 py-2.5 text-sm disabled:opacity-40">
          {saving ? '正在保存…' : '保存我的决定'}
        </button>
      </div>
    </div>
  );
}
