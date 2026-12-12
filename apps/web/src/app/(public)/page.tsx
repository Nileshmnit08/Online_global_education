import { BookOpen, GraduationCap, Users, UserCheck } from 'lucide-react';
import Link from 'next/link';
import { CourseGrid } from '@/components/catalogue';
import { buttonClass, Card } from '@/components/ui';

const BENEFITS = [
  { icon: GraduationCap, title: 'For students', text: 'Follow your courses, submit assignments and track your own progress in one place.' },
  { icon: UserCheck, title: 'For tutors', text: 'Build a verified profile, publish your services, manage availability and review submissions.' },
  { icon: Users, title: 'For parents', text: 'Link your child’s account and follow their learning with their permission.' },
];
const STEPS = [
  ['Create an account', 'Register as a student, tutor or parent.'],
  ['Complete your profile', 'Add the details your role needs.'],
  ['Start learning or teaching', 'Open your portal and pick up where you need to.'],
];

export default function Home() {
  return (
    <>
      <section className="bg-linear-to-br from-blue-50 via-white to-violet-50">
        <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 md:grid-cols-2 md:py-20">
          <div>
            <h1 className="text-4xl font-extrabold leading-tight text-navy-900 md:text-5xl">A Global Online Education Platform</h1>
            <p className="mt-4 max-w-md text-slate-700">Learn, teach and grow without borders. One place for students, tutors and parents.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/register" className={buttonClass()}>Get Started →</Link>
              <Link href="/courses" className={buttonClass('outline')}>Explore Courses</Link>
            </div>
          </div>
          <div aria-hidden className="hidden justify-center gap-4 md:flex">
            {[BookOpen, GraduationCap, Users].map((Icon, i) => (
              <div key={i} className="flex size-28 items-center justify-center rounded-3xl bg-white shadow-lg" style={{ transform: `translateY(${i === 1 ? -24 : 12}px)` }}>
                <Icon className="size-12 text-blue-700" />
              </div>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl space-y-12 px-4 py-12">
        <section aria-labelledby="benefits">
          <h2 id="benefits" className="mb-4 text-2xl font-bold">Who it is for</h2>
          <div className="grid gap-4 md:grid-cols-3">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <Card key={title}>
                <Icon className="mb-2 size-7 text-blue-700" aria-hidden />
                <h3 className="font-bold">{title}</h3>
                <p className="mt-1 text-sm text-slate-600">{text}</p>
              </Card>
            ))}
          </div>
        </section>
        <section aria-labelledby="featured">
          <h2 id="featured" className="mb-4 text-2xl font-bold">Featured courses</h2>
          <CourseGrid limit={6} />
        </section>
        <section aria-labelledby="how">
          <h2 id="how" className="mb-4 text-2xl font-bold">How the platform works</h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <Card className="h-full">
                  <span className="mb-2 flex size-8 items-center justify-center rounded-full bg-blue-600 text-sm font-bold text-white">{i + 1}</span>
                  <h3 className="font-bold">{title}</h3>
                  <p className="mt-1 text-sm text-slate-600">{text}</p>
                </Card>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
