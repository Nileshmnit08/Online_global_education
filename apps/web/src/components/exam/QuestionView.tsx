'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState } from 'react';
import { isSupported, itemsOf, type AnswerData, type AttemptQuestion } from '@/lib/exam';
import { cx } from '../ui';

const choice = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm has-[:checked]:border-(--accent) has-[:checked]:bg-(--accent-soft)';
const box = 'w-full rounded-lg border border-slate-300 bg-white p-3 text-sm disabled:bg-slate-50';

/** Shows one question and edits its answer. Only what the API sends a student is used: there is no answer key here. */
export function QuestionView({ question, data, disabled, onChange }: {
  question: AttemptQuestion;
  data: AnswerData;
  disabled: boolean;
  onChange: (data: AnswerData, delay?: number) => void;
}) {
  const { questionType: type, questionText, options = [] } = question.questionSnapshot;
  const sorted = [...options].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  const label = `Answer for question ${question.sequenceNumber}`;
  let input;

  if (!isSupported(question)) {
    input = <p role="note" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">This type of question cannot be answered in this version of the portal. It will count as unanswered. Please tell your tutor.</p>;
  } else if (type === 'MCQ_SINGLE') {
    input = (
      <fieldset disabled={disabled} className="space-y-2">
        <legend className="sr-only">{label}</legend>
        {sorted.map((o) => (
          <label key={o.sequenceNumber} className={choice}>
            <input type="radio" name={`q-${question.id}`} checked={data.selectedOptionSequence === o.sequenceNumber} onChange={() => onChange({ selectedOptionSequence: o.sequenceNumber })} className="size-5" />
            <span className="break-words">{o.optionText}</span>
          </label>
        ))}
      </fieldset>
    );
  } else if (type === 'MCQ_MULTIPLE') {
    const chosen = Array.isArray(data.selectedOptionSequences) ? (data.selectedOptionSequences as number[]) : [];
    input = (
      <fieldset disabled={disabled} className="space-y-2">
        <legend className="sr-only">{label}. Select all that apply.</legend>
        <p className="text-xs text-slate-500">Select all that apply.</p>
        {sorted.map((o) => (
          <label key={o.sequenceNumber} className={choice}>
            <input type="checkbox" checked={chosen.includes(o.sequenceNumber)} className="size-5"
              onChange={(e) => onChange({ selectedOptionSequences: e.target.checked ? [...chosen, o.sequenceNumber].sort((a, b) => a - b) : chosen.filter((n) => n !== o.sequenceNumber) })} />
            <span className="break-words">{o.optionText}</span>
          </label>
        ))}
      </fieldset>
    );
  } else if (type === 'TRUE_FALSE') {
    input = (
      <fieldset disabled={disabled} className="grid grid-cols-2 gap-2">
        <legend className="sr-only">{label}</legend>
        {[true, false].map((value) => (
          <label key={String(value)} className={choice}>
            <input type="radio" name={`q-${question.id}`} checked={data.selectedAnswer === value} onChange={() => onChange({ selectedAnswer: value })} className="size-5" />
            {value ? 'True' : 'False'}
          </label>
        ))}
      </fieldset>
    );
  } else if (type === 'NUMERICAL') {
    input = <NumberInput label={label} value={data.numericValue} disabled={disabled} onChange={onChange} />;
  } else if (type === 'FILL_BLANK' || type === 'SHORT_ANSWER') {
    input = (
      <input aria-label={label} disabled={disabled} maxLength={type === 'FILL_BLANK' ? 500 : 2000} value={typeof data.textAnswer === 'string' ? data.textAnswer : ''}
        onChange={(e) => onChange({ textAnswer: e.target.value }, 700)} className={cx(box, 'min-h-11')} autoComplete="off" />
    );
  } else if (type === 'LONG_ANSWER') {
    input = (
      <textarea aria-label={label} disabled={disabled} maxLength={20000} rows={10} value={typeof data.textAnswer === 'string' ? data.textAnswer : ''}
        onChange={(e) => onChange({ textAnswer: e.target.value }, 900)} className={box} />
    );
  } else if (type === 'MATCH_FOLLOWING') {
    const left = itemsOf(question, 'leftItems');
    // Listed alphabetically so that their order says nothing about which one belongs where.
    const right = [...new Set(itemsOf(question, 'rightItems'))].sort((a, b) => a.localeCompare(b));
    const pairs = Array.isArray(data.pairs) ? (data.pairs as { left: string; right: string }[]) : [];
    input = (
      <ul className="space-y-2">
        {left.map((item) => (
          <li key={item} className="grid items-center gap-2 sm:grid-cols-2">
            <label htmlFor={`m-${question.id}-${item}`} className="text-sm font-semibold break-words">{item}</label>
            <select id={`m-${question.id}-${item}`} disabled={disabled} className={cx(box, 'min-h-11')} value={pairs.find((p) => p.left === item)?.right ?? ''}
              onChange={(e) => onChange({ pairs: [...pairs.filter((p) => p.left !== item), ...(e.target.value ? [{ left: item, right: e.target.value }] : [])] })}>
              <option value="">Choose…</option>
              {right.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </li>
        ))}
      </ul>
    );
  } else {
    input = <OrderingInput question={question} data={data} disabled={disabled} onChange={onChange} />;
  }

  return (
    <div className="space-y-4">
      <p className="text-base break-words whitespace-pre-wrap">{questionText}</p>
      {input}
    </div>
  );
}

function NumberInput({ label, value, disabled, onChange }: { label: string; value: unknown; disabled: boolean; onChange: (d: AnswerData, delay?: number) => void }) {
  // Typed text is kept as typed, so "-" or "4." can be on the way to a number.
  const [text, setText] = useState(typeof value === 'number' ? String(value) : '');
  const bad = text.trim() !== '' && !Number.isFinite(Number(text));
  return (
    <div>
      <input aria-label={label} aria-invalid={bad} inputMode="decimal" disabled={disabled} value={text} autoComplete="off" className={cx(box, 'min-h-11 max-w-xs')}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          onChange(e.target.value.trim() !== '' && Number.isFinite(n) ? { numericValue: n } : {}, 700);
        }} />
      {bad && <p role="alert" className="mt-1 text-xs text-red-600">Enter a number. This is not saved until it is one.</p>}
    </div>
  );
}

function OrderingInput({ question, data, disabled, onChange }: { question: AttemptQuestion; data: AnswerData; disabled: boolean; onChange: (d: AnswerData, delay?: number) => void }) {
  const given = itemsOf(question, 'items');
  const saved = Array.isArray(data.orderedItems) ? (data.orderedItems as string[]) : null;
  const order = saved ?? given;
  const move = (from: number, to: number) => {
    const next = [...order];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onChange({ orderedItems: next });
  };
  return (
    <div>
      <p className="mb-2 text-xs text-slate-500">{saved ? 'Your order:' : 'Items are shown in a mixed order. Move them to put them in order, or keep this order.'}</p>
      <ol className="space-y-2">
        {order.map((item, i) => (
          <li key={item} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1 text-sm">
            <span className="w-6 text-slate-500">{i + 1}.</span>
            <span className="min-w-0 flex-1 break-words">{item}</span>
            <button type="button" disabled={disabled || i === 0} onClick={() => move(i, i - 1)} aria-label={`Move ${item} up`} className="flex size-11 items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-30"><ArrowUp className="size-4" /></button>
            <button type="button" disabled={disabled || i === order.length - 1} onClick={() => move(i, i + 1)} aria-label={`Move ${item} down`} className="flex size-11 items-center justify-center rounded-lg hover:bg-slate-100 disabled:opacity-30"><ArrowDown className="size-4" /></button>
          </li>
        ))}
      </ol>
      {!saved && <button type="button" disabled={disabled} onClick={() => onChange({ orderedItems: given })} className="mt-2 min-h-11 text-sm font-semibold text-(--accent) underline">Keep this order</button>}
    </div>
  );
}
