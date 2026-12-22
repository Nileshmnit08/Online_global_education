'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { CourseGate } from '@/components/course/CourseGate';
import { CurriculumTree } from '@/components/course/CurriculumTree';
import { LearningHeader, ProgressPanel } from '@/components/course/LearningHeader';
import { AskTutorButton } from '@/components/student/ask-tutor/AskTutorDialog';
import { LessonVideo } from '@/components/course/LessonVideo';
import { MaterialRow } from '@/components/course/MaterialRow';
import { useApi } from '@/components/query';
import { Button, buttonClass, Card, ErrorState, LoadingState } from '@/components/ui';
import { useOutline } from '@/hooks/student';
import { api } from '@/lib/api';
import {
  isPlayableVideo,
  learningPaths,
  lessonPosition,
  safeUrl,
  studentResources,
  type LessonPayload,
  type OutlineLesson,
} from '@/lib/course';

function Step({ lesson, label, href }: { lesson: OutlineLesson | null; label: string; href: string }) {
  if (!lesson) return <Button variant="outline" disabled>{label}</Button>;
  return <Link href={href} className={buttonClass('outline')} title={lesson.title}>{label}</Link>;
}

function Lesson({ data }: { data: LessonPayload }) {
  const pathname = usePathname();
  const paths = learningPaths(pathname);
  const { lesson, courseId, contentBlocks, progress } = data;
  const outline = useOutline(courseId);
  const queryClient = useQueryClient();
  const modules = outline.data?.modules ?? [];
  const { module, previous, next } = lessonPosition(modules, lesson.id);
  const completed = progress?.lessonStatus === 'COMPLETED';
  const resources = studentResources(data.resources);
  const videos = resources.flatMap((r) => {
    const url = safeUrl(r.videoPlayback?.playbackUrl);
    return url && isPlayableVideo(url, !!r.signedUrl) ? [{ id: r.id, url, title: r.resource!.title, position: r.videoPlayback?.resumePositionSeconds }] : [];
  });
  const objectives = (Array.isArray(lesson.learningObjectives) ? lesson.learningObjectives : []).filter(
    (o): o is string => typeof o === 'string' && !!o.trim(),
  );

  const post = (action: 'start' | 'complete', body: object) =>
    api(`/learning/lessons/${encodeURIComponent(lesson.id)}/${action}`, {
      method: 'POST',
      body: JSON.stringify({ deviceId: 'web-browser', ...body }),
    });

  // Opening records "in progress" and the resume point. It never completes a lesson.
  const start = useMutation({ mutationFn: () => post('start', {}), onSuccess: () => queryClient.invalidateQueries() });
  const complete = useMutation({
    mutationFn: () => post('complete', { eventId: crypto.randomUUID(), occurredAt: new Date().toISOString(), confirmedCompletion: true }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    start.mutate();
  }, [start]);

  const tree = (
    <CurriculumTree
      modules={modules}
      currentLessonId={lesson.id}
      open="current"
      lessonHref={(id) => paths.lessonHref(courseId, id)}
    />
  );

  return (
    <>
      <LearningHeader courseId={courseId} outline={outline.data} />
      <nav aria-label="Breadcrumb" className="text-xs text-slate-500 wrap-anywhere">
        <Link href={paths.courseHref(courseId)} className="font-semibold text-(--accent)">{outline.data?.course.courseName ?? 'Course'}</Link>
        {module && <> › {module.title}</>} › <span>{lesson.title}</span>
      </nav>
      {outline.isError && <ErrorState message="The course contents could not be loaded." onRetry={() => void outline.refetch()} />}
      {/* Lesson first on small screens, with the contents collapsed above it; side by side from large. */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <details className="rounded-xl border border-slate-200 bg-white p-3 lg:hidden">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold">Course contents</summary>
          {tree}
        </details>
        <Card className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase text-slate-500">{lesson.lessonType} · {lesson.durationMinutes} min</p>
              <h2 className="text-xl font-bold wrap-anywhere">{lesson.title}</h2>
            </div>
            {completed ? (
              <p className="flex min-h-11 items-center gap-2 text-sm font-semibold text-green-700">
                <CheckCircle2 className="size-5" aria-hidden />Completed
              </p>
            ) : (
              <Button
                variant="accent"
                busy={complete.isPending}
                disabled={(!start.isSuccess && !progress) || complete.isPending}
                onClick={() => !complete.isPending && complete.mutate()}
              >
                Mark as Complete
              </Button>
            )}
          </div>
          {complete.isError && (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
              <span>{complete.error.message}</span>
              <button type="button" onClick={() => !complete.isPending && complete.mutate()} className="font-semibold underline">
                Retry
              </button>
            </div>
          )}
          {start.isError && <ErrorState message="Your progress could not be recorded." onRetry={() => start.mutate()} />}
          {!completed && lesson.lessonType === 'VIDEO' && lesson.durationMinutes > 0 && (
            <p className="text-xs text-slate-500">
              A video lesson can be completed after 80% of its length has been watched here. Watching faster than normal speed does not count the extra, and videos opened on another site are not counted.
            </p>
          )}
          {lesson.description && <p className="text-sm text-slate-600 wrap-anywhere">{lesson.description}</p>}
          {objectives.length > 0 && (
            <section>
              <h3 className="text-sm font-bold">Learning objectives</h3>
              <ul className="list-disc pl-5 text-sm text-slate-700">{objectives.map((o) => <li key={o} className="wrap-anywhere">{o}</li>)}</ul>
            </section>
          )}
          {videos.map((v) => <LessonVideo key={v.id} lessonId={lesson.id} src={v.url} title={v.title} position={v.position} />)}
          {contentBlocks.map((block) => {
            const url = safeUrl(block.contentPayload.url);
            return (
              <section key={block.id} className="rounded-lg bg-slate-50 p-4">
                {block.title && <h3 className="text-sm font-bold">{block.title}</h3>}
                <p className="mt-1 text-sm whitespace-pre-wrap wrap-anywhere">{String(block.contentPayload.text ?? block.contentPayload.html ?? '')}</p>
                {url && <a href={url} target="_blank" rel="noreferrer" className="text-sm font-semibold text-(--accent) underline">Open linked content</a>}
              </section>
            );
          })}
          {!contentBlocks.length && !resources.length && <p className="text-sm text-slate-500">This lesson has no content yet.</p>}
          {resources.length > 0 && (
            <section>
              <h3 className="text-sm font-bold">Lesson materials</h3>
              <ul className="divide-y divide-slate-100">{resources.map((link) => <MaterialRow key={link.id} lessonId={lesson.id} link={link} />)}</ul>
            </section>
          )}
          <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 pt-4">
            <Step lesson={previous} label="← Previous lesson" href={previous ? paths.lessonHref(courseId, previous.id) : '#'} />
            <Link href={paths.curriculumHref(courseId)} className={buttonClass('outline')}>Back to Course</Link>
            {!paths.tutorLearn && <AskTutorButton context={{ courseId, moduleId: module?.id, lessonId: lesson.id }} />}
            <Step lesson={next} label="Next lesson →" href={next ? paths.lessonHref(courseId, next.id) : '#'} />
          </div>
        </Card>
        <div className="min-w-0 space-y-4">
          <aside aria-label="Course contents" className="hidden lg:block">{tree}</aside>
          <ProgressPanel courseId={courseId} outline={outline.data} moduleId={module?.id} />
        </div>
      </div>
    </>
  );
}

/** Shared lesson player for both Student and Tutor Learn Mode. */
export function LessonPlayer({ lessonId }: { lessonId: string }) {
  const lesson = useApi<LessonPayload>(`/learning/lessons/${encodeURIComponent(lessonId)}`, { refetchOnMount: 'always' });
  return (
    <CourseGate query={lesson} thing="lesson">
      {/* A cached copy would restart a video at an old position, so a fresh one is awaited. */}
      {(data) => (lesson.isFetchedAfterMount ? <Lesson key={data.lesson.id} data={data} /> : <LoadingState label="Loading lesson" />)}
    </CourseGate>
  );
}
