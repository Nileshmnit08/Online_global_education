import { redirect } from 'next/navigation';

/** The student dashboard lives in the student portal, which also handles sign-in and roles. */
export default function Dashboard() {
  redirect('/student/dashboard');
}
