import { ClipboardCheck, Paperclip } from 'lucide-react';
import Link from 'next/link';
import { lessonStatus, type OutlineModule } from '@/lib/course';
import { Badge } from '../student/badge';
import { cx, EmptyState } from '../ui';

const ASSESSMENT = new Set(['PRACTICE', 'INTERACTIVE']);

/** Modules and lessons with completion status. Native <details> gives expand and collapse. */
export function CurriculumTree({ modules, resourceCount, currentLessonId, open = 'all', lessonHref }: {
  modules: OutlineModule[];
  /** Omit where resources are not loaded: no indicator is shown. */
  resourceCount?: (lessonId: string) => number;
  currentLessonId?: string;
  open?: 'all' | 'first' | 'current';
  lessonHref?: (lessonId: string) => string;
}) {
  if (!modules.length) return <EmptyState title="No curriculum available yet">Lessons appear here once they are published.</EmptyState>;
  return (
    <div className="space-y-3">
      {modules.map((module, index) => {
        const done = module.lessons.filter((l) => l.progress?.lessonStatus === 'COMPLETED').length;
        const expanded = open === 'all' || (open === 'first' && index === 0) || module.lessons.some((l) => l.id === currentLessonId);
        return (
          <details key={module.id} open={expanded} className="rounded-xl border border-slate-200 bg-white px-3">
            <summary className="flex min-h-11 cursor-pointer flex-wrap items-center justify-between gap-x-3 py-2">
              <h3 className="min-w-0 text-sm font-bold wrap-anywhere">{module.title}</h3>
              <span className="text-xs text-slate-500">{done} of {module.lessons.length} lessons completed</span>
            </summary>
            <ul className="divide-y divide-slate-100 pb-1">
              {module.lessons.map((lesson) => {
                const count = resourceCount?.(lesson.id) ?? 0;
                return (
                  <li key={lesson.id}>
                    <Link href={lessonHref ? lessonHref(lesson.id) : `/student/learning/${lesson.id}`} aria-current={lesson.id === currentLessonId ? 'page' : undefined}
                      className={cx('flex min-h-11 flex-wrap items-center justify-between gap-2 py-2 text-sm hover:bg-slate-50', lesson.id === currentLessonId && 'font-bold text-(--accent)')}>
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {lesson.title}
                        <span className="block text-xs font-normal text-slate-500">
                          {lesson.lessonType.charAt(0) + lesson.lessonType.slice(1).toLowerCase()} · {lesson.durationMinutes} min{!lesson.isMandatory && ' · Optional'}
                        </span>
                      </span>
                      {ASSESSMENT.has(lesson.lessonType) && <ClipboardCheck className="size-4 shrink-0" aria-label="Includes practice" />}
                      {count > 0 && <span className="flex shrink-0 items-center gap-1 text-xs font-normal text-slate-500"><Paperclip className="size-3.5" aria-hidden />{count} {count === 1 ? 'resource' : 'resources'}</span>}
                      <Badge {...lessonStatus(lesson)} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
