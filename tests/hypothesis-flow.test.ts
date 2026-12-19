import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HypothesisDecisionView } from '../src/components/HypothesisDecisionView';
import { UnsureAbilitiesPanel } from '../src/components/UnsureAbilitiesPanel';
import { isCurrentUserMemoryKey } from '../src/services/userMemory';

const hypothesis: any = {
  id: 'hyp-1', status: 'pending', awaiting_decision: false, session_id: null, task_id: 'F-01',
  proposal: { title: '需求排序能力', description: '把需求按影响排序。' },
};

test('decision page shows the student answer first and preselects nothing', () => {
  const html = renderToStaticMarkup(React.createElement(HypothesisDecisionView, {
    hypothesis,
    task: { steps: [{ id: 's1', title: '第一步' }] } as any,
    session: { id: 'x', answer: { step_answers: { s1: '我自己写的答案' } }, evaluation: { strengths: ['AI看法'], gaps: [] } } as any,
    onDecided: () => undefined,
  }));
  assert.ok(html.indexOf('我自己写的答案') < html.indexOf('AI看法'));
  assert.equal(html.match(/role="radio"/g)?.length, 4);
  assert.doesNotMatch(html, /aria-checked="true"/);
  assert.match(html, /<button[^>]*disabled=""[^>]*>保存我的决定/);
});

test('unsure panel is hidden when empty and offers the right next action', () => {
  const render = (items: any[]) => renderToStaticMarkup(
    React.createElement(UnsureAbilitiesPanel, { items, onStart: () => undefined }));
  assert.equal(render([]), '');
  assert.match(render([hypothesis]), /做个小任务试试/);
  assert.match(render([{ ...hypothesis, session_id: 's' }]), /接着做/);
  assert.match(render([{ ...hypothesis, session_id: 's', awaiting_decision: true }]), /做完了，去决定/);
});

test('demo mode gets no unsure panel and clearing memory removes the open test', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /const unsurePanel = appMode === 'use'/);
  assert.equal(app.match(/onKeepUnsure=\{appMode === 'use' \?/g)?.length, 2);
  assert.equal(isCurrentUserMemoryKey('before-choosing:active-hypothesis:u1', 'u1'), true);
  assert.equal(isCurrentUserMemoryKey('before-choosing:active-hypothesis:u2', 'u1'), false);
});

test('signing out drops the open ability test', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /if \(!auth\.user\?\.id\) setActiveHypothesis\(null\);\n\s*\}, \[auth\.user\?\.id\]\)/);
});
