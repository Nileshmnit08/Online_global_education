'use client';

import { CheckCircle2, Eye, FileText, Layers, Search, ShieldAlert, X } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { control, Labelled } from '@/components/admin-courses/shared';
import { Button, buttonClass, Card, EmptyState, ErrorState, LoadingState, StatCard, cx } from '@/components/ui';
import { api } from '@/lib/api';
import { words } from '@/lib/discovery';
import { useDebounced } from '@/lib/useDebounced';

export interface TemplateItem {
  key: string;
  name: string;
  category: string;
  subject: string;
  body: string;
  placeholders: string[];
  version: number;
}

interface ValidateTemplateResult {
  valid: boolean;
  templateKey: string;
  version: number;
  renderedSubject: string;
  renderedBody: string;
}

const SAMPLE_VALUES: Record<string, string> = {
  recipientName: 'Rahul Sharma',
  role: 'Student',
  programName: 'IGCSE Mathematics',
  tutorName: 'Dr. Anita Verma',
  classTitle: 'Algebra Foundations',
  startTime: '20 Dec 2026, 10:00 AM',
  assignmentTitle: 'Linear Equations Worksheet',
  dueAt: '22 Dec 2026, 11:59 PM',
  examTitle: 'Mid-Term Mathematics Assessment',
  startAt: '24 Dec 2026, 09:00 AM',
  durationMinutes: '60',
  studentName: 'Rahul Sharma',
  date: '17 Dec 2026',
  invoiceNumber: 'INV-2026-1042',
  dueDate: '25 Dec 2026',
  title: 'Holiday Schedule Update',
  message: 'Classes will resume on 2 January 2027.',
};

export function AdminTemplateLibrary({
  items,
  isLoading,
  error,
  onRetry,
}: {
  items: TemplateItem[];
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
}) {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounced(search, 250);
  const [category, setCategory] = useState('');
  const [selected, setSelected] = useState<TemplateItem | null>(null);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [previewResult, setPreviewResult] = useState<ValidateTemplateResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);

  const categories = useMemo(
    () => Array.from(new Set(items.map((t) => t.category))).sort(),
    [items],
  );

  const totalPlaceholders = useMemo(
    () => new Set(items.flatMap((t) => t.placeholders)).size,
    [items],
  );

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return items.filter((t) => {
      if (category && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.key.toLowerCase().includes(q) ||
        t.subject.toLowerCase().includes(q) ||
        t.placeholders.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [items, debouncedSearch, category]);

  function openPreview(t: TemplateItem) {
    setSelected(t);
    const initial: Record<string, string> = {};
    for (const p of t.placeholders) {
      initial[p] = SAMPLE_VALUES[p] ?? '';
    }
    setVariables(initial);
    setPreviewResult(null);
    setPreviewError(null);
  }

  async function runServerValidation() {
    if (!selected || validating) return;
    setValidating(true);
    setPreviewError(null);
    try {
      const res = await api<ValidateTemplateResult>('/admin/communications/templates/validate', {
        method: 'POST',
        body: JSON.stringify({
          templateKey: selected.key,
          variables,
        }),
      });
      setPreviewResult(res);
    } catch (err) {
      setPreviewResult(null);
      setPreviewError(err instanceof Error ? err.message : 'Validation failed');
    } finally {
      setValidating(false);
    }
  }

  if (isLoading) return <LoadingState label="Loading communication templates..." />;
  if (error) return <ErrorState message={error.message} onRetry={onRetry} />;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={FileText} label="System Templates" value={items.length} note="Defined in backend registry" />
        <StatCard icon={Layers} label="Categories" value={categories.length} note="Standardized message groups" />
        <StatCard icon={CheckCircle2} label="Dynamic Variables" value={totalPlaceholders} note="Validated placeholders" />
        <StatCard
          icon={ShieldAlert}
          label="Custom CRUD / Drafts"
          value="Schema Pending"
          note="Requires DB template model approval"
        />
      </div>

      {/* Honest Gap Disclosure */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2.5 text-xs text-amber-950">
        <span>
          Showing verified backend system templates (<code>SYSTEM_TEMPLATES</code>). Creating, editing, duplicating, or archiving custom templates in the database requires an approved Prisma schema migration.
        </span>
        <Link href="/admin/communications/announcements/new" className="font-semibold text-blue-700 hover:underline">
          Compose Announcement →
        </Link>
      </div>

      {/* Live Preview & Server Validation Panel */}
      {selected && (
        <Card
          title={`Template Preview & Validation: ${selected.name}`}
          action={
            <Button
              variant="outline"
              onClick={() => {
                setSelected(null);
                setPreviewResult(null);
                setPreviewError(null);
              }}
            >
              <X className="size-4" aria-hidden />
              Close
            </Button>
          }
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-3">
              <div className="text-xs text-slate-600">
                Category: <strong>{words(selected.category)}</strong> · Version: <strong>v{selected.version}</strong> · Key: <code>{selected.key}</code>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                <div>
                  <span className="font-semibold text-slate-700">Raw Subject:</span> {selected.subject}
                </div>
                <div>
                  <span className="font-semibold text-slate-700">Raw Body:</span> {selected.body}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  Sample Variable Values (Preview only — does not send messages)
                </div>
                {selected.placeholders.map((p) => (
                  <Labelled key={p} label={`{{${p}}}`}>
                    <input
                      type="text"
                      value={variables[p] ?? ''}
                      onChange={(e) => setVariables((prev) => ({ ...prev, [p]: e.target.value }))}
                      className={control}
                    />
                  </Labelled>
                ))}
              </div>

              <div className="flex gap-2">
                <Button busy={validating} onClick={() => void runServerValidation()}>
                  Validate &amp; Render Preview
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Rendered Channel Preview (In-App / Email)
              </div>
              {previewError && (
                <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {previewError}
                </div>
              )}
              {previewResult ? (
                <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 text-sm">
                  <div className="text-xs font-semibold text-emerald-800">
                    Valid · HTML sanitized · v{previewResult.version}
                  </div>
                  <div className="font-bold text-slate-900">{previewResult.renderedSubject}</div>
                  <p className="whitespace-pre-wrap text-slate-700">{previewResult.renderedBody}</p>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-slate-300 p-4 text-xs text-slate-500">
                  Click <strong>Validate &amp; Render Preview</strong> to run server-side placeholder validation and HTML sanitization.
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Search & Category Filter */}
      <Card title="Template Library">
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Labelled label="Search templates" className="sm:col-span-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate-400" aria-hidden />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name, key, subject, or placeholder..."
                className={cx(control, 'pl-9')}
              />
            </div>
          </Labelled>
          <Labelled label="Category">
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={control}>
              <option value="">All categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {words(c)}
                </option>
              ))}
            </select>
          </Labelled>
        </div>

        {filtered.length === 0 ? (
          <EmptyState title="No templates match your filters" />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((t) => (
              <div key={t.key} className="flex flex-col justify-between rounded-xl border border-slate-200 p-4 text-sm">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-slate-900">
                      <FileText className="size-4 text-blue-600" aria-hidden />
                      {t.name}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                      v{t.version} · {words(t.category)}
                    </span>
                  </div>
                  <div className="mt-2 text-xs font-semibold text-slate-700">Subject: {t.subject}</div>
                  <p className="mt-1 text-xs text-slate-600">{t.body}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {t.placeholders.map((p) => (
                      <code key={p} className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] text-blue-800">
                        {`{{${p}}}`}
                      </code>
                    ))}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-[11px] font-medium text-emerald-700">Active · System</span>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => openPreview(t)}>
                      <Eye className="size-4" aria-hidden />
                      Preview &amp; Validate
                    </Button>
                    <Link
                      href="/admin/communications/announcements/new"
                      className={buttonClass('outline')}
                    >
                      Use
                    </Link>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
