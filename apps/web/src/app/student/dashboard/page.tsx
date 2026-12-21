import type { CSSProperties } from 'react';
import { StudentComposition } from '@/components/student/dashboard/StudentComposition';

// EDU-STUDENT-DASHBOARD-UI-001: the student dashboard, redesigned in place. Every card reads the student's own "me"
// endpoints (the API takes the student from the token) and shows its own loading, empty and error state.
const THEME = { '--accent': '#2563eb', '--accent-soft': '#eff6ff' } as CSSProperties;

export default function StudentDashboard() {
  return (
    <div style={THEME} className="-m-3 bg-gradient-to-b from-blue-50 via-sky-50/50 to-white p-3 sm:-m-5 sm:p-5">
      <StudentComposition />
    </div>
  );
}
