import {
  Activity, Award, BarChart3, Bell, BookOpen, Building2, ClipboardList, Compass, FileText, GraduationCap,
  LayoutDashboard, Library, LineChart, ListChecks, MessageSquare, Radio, Settings, Star, Trophy, UserCheck, UserCircle, Users, Video, Wallet, type LucideIcon,
} from 'lucide-react';
import type { Portal } from './access';

export interface NavEntry {
  slug: string; label: string; icon: LucideIcon;
  /** Nothing to open yet: shown but not clickable. */
  soon?: boolean;
  /** Planned feature with a page that says so: clickable and marked "Coming soon". */
  preview?: boolean;
}

const n = (slug: string, label: string, icon: LucideIcon, soon?: boolean): NavEntry => ({ slug, label, icon, soon });
const dashboard = n('dashboard', 'Dashboard', LayoutDashboard);
const settings = n('settings', 'Profile & Settings', Settings);
const liveClasses: NavEntry = { slug: 'live-classes', label: 'Live Classes', icon: Radio, preview: true };

export const NAV: Record<Portal, NavEntry[]> = {
  student: [
    dashboard, n('courses', 'My Courses', BookOpen), n('explore', 'Explore Courses', Compass), n('assignments', 'Assignments', ClipboardList),
    n('examinations', 'Examinations', FileText), n('classes', 'My Classes', Video), liveClasses,
    n('certificates', 'Certificates', Award), n('achievements', 'Achievements', Trophy),
    n('analytics', 'Progress & Analytics', LineChart), n('messages', 'Messages', MessageSquare), n('notifications', 'Notifications', Bell),
    n('profile', 'My Profile', UserCircle), n('settings', 'Settings', Settings),
  ],
  tutor: [
    dashboard, n('courses', 'My Courses', BookOpen), n('students', 'My Students', Users), n('classes', 'Class Schedule', Video), liveClasses,
    n('assignments', 'Assignments', ClipboardList), n('progress', 'Student Performance', LineChart), n('reviews', 'Reviews & Ratings', Star),
    n('earnings', 'Earnings', Wallet, true), n('messages', 'Messages', MessageSquare), n('notifications', 'Notifications', Bell), n('profile', 'Profile & Settings', UserCircle),
  ],
  parent: [
    dashboard, n('children', 'My Children', Users), n('progress', 'Academic Progress', Award),
    n('assignments', 'Assignments', ClipboardList), n('examinations', 'Examinations', FileText),
    // Parents see the real class schedule, so it is not marked as coming soon for them.
    n('live-classes', 'Live Classes', Radio), n('reports', 'Reports', BarChart3), settings,
  ],
  admin: [
    dashboard, n('users', 'Users & Roles', Users), n('students', 'Students', GraduationCap), n('tutors', 'Tutors', UserCheck), n('courses', 'Course Management', Library), n('enrolments', 'Enrolments', ListChecks), n('content', 'Courses & Content', BookOpen),
    n('classes', 'Classes', Video), liveClasses, n('performance', 'Academic Performance', BarChart3),
    n('certificates', 'Certificates', Award), n('communication', 'Communication', MessageSquare),
    n('institutions', 'Institutions', Building2), n('reports', 'Reports & Analytics', Activity),
    n('settings', 'System Settings', Settings),
  ],
};

export const PORTAL_LABEL: Record<Portal, string> = {
  student: 'Student', tutor: 'Tutor', parent: 'Parent', admin: 'Admin',
};
