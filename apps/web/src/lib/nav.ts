import {
  Activity, Award, BarChart3, Bell, BookOpen, Building2, ClipboardList, Compass, FileText, GraduationCap,
  LayoutDashboard, Library, LineChart, ListChecks, MessageSquare, Radio, Settings, Star, Trophy, UserCheck, UserCircle, Users, Video, Wallet, type LucideIcon,
} from 'lucide-react';
import type { MessageKey } from '@/i18n/translate';
import type { Portal } from './access';

export interface NavEntry {
  slug: string;
  label: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  /** Nothing to open yet: shown but not clickable. */
  soon?: boolean;
  /** Planned feature with a page that says so: clickable and marked "Coming soon". */
  preview?: boolean;
}

const n = (slug: string, label: string, labelKey: MessageKey, icon: LucideIcon, soon?: boolean): NavEntry => ({
  slug,
  label,
  labelKey,
  icon,
  soon,
});
const dashboard = n('dashboard', 'Dashboard', 'portal.nav.dashboard', LayoutDashboard);
const settings = n('settings', 'Profile & Settings', 'portal.nav.profileSettings', Settings);
const adminLiveClasses: NavEntry = { slug: 'live-classes', label: 'Live Classes', labelKey: 'portal.nav.liveClasses', icon: Radio, preview: true };
const liveClasses: NavEntry = n('live-classes', 'Live Classes', 'portal.nav.liveClasses', Radio);

export const NAV: Record<Portal, NavEntry[]> = {
  student: [
    dashboard,
    n('courses', 'My Courses', 'portal.nav.courses', BookOpen),
    n('explore', 'Explore Courses', 'portal.nav.explore', Compass),
    n('assignments', 'Assignments', 'portal.nav.assignments', ClipboardList),
    n('examinations', 'Examinations', 'portal.nav.examinations', FileText),
    n('classes', 'My Classes', 'portal.nav.classes', Video),
    liveClasses,
    n('certificates', 'Certificates', 'portal.nav.certificates', Award),
    n('achievements', 'Achievements', 'portal.nav.achievements', Trophy),
    n('analytics', 'Progress & Analytics', 'portal.nav.analytics', LineChart),
    n('messages', 'Messages', 'portal.nav.messages', MessageSquare),
    n('notifications', 'Notifications', 'portal.nav.notifications', Bell),
    n('profile', 'My Profile', 'portal.nav.profile', UserCircle),
    n('settings', 'Settings', 'portal.nav.settings', Settings),
  ],
  tutor: [
    dashboard,
    n('courses', 'My Courses', 'portal.nav.courses', BookOpen),
    n('students', 'My Students', 'portal.nav.students', Users),
    n('classes', 'Class Schedule', 'portal.nav.classSchedule', Video),
    liveClasses,
    n('assignments', 'Assignments', 'portal.nav.assignments', ClipboardList),
    n('progress', 'Student Performance', 'portal.nav.progress', LineChart),
    n('reviews', 'Reviews & Ratings', 'portal.nav.reviews', Star),
    n('earnings', 'Earnings', 'portal.nav.earnings', Wallet, true),
    n('messages', 'Messages', 'portal.nav.messages', MessageSquare),
    n('notifications', 'Notifications', 'portal.nav.notifications', Bell),
    n('profile', 'Profile & Settings', 'portal.nav.profileSettings', UserCircle),
  ],
  parent: [
    dashboard,
    n('children', 'My Children', 'portal.nav.children', Users),
    n('progress', 'Academic Progress', 'portal.nav.parentProgress', Award),
    n('assignments', 'Assignments', 'portal.nav.assignments', ClipboardList),
    n('examinations', 'Examinations', 'portal.nav.examinations', FileText),
    // Parents see the real class schedule, so it is not marked as coming soon for them.
    n('live-classes', 'Live Classes', 'portal.nav.liveClasses', Radio),
    n('reports', 'Reports', 'portal.nav.reports', BarChart3),
    settings,
  ],
  admin: [
    dashboard,
    n('users', 'Users & Roles', 'portal.nav.users', Users),
    n('students', 'Students', 'portal.nav.adminStudents', GraduationCap),
    n('tutors', 'Tutors', 'portal.nav.tutors', UserCheck),
    n('courses', 'Course Management', 'portal.nav.courseManagement', Library),
    n('enrolments', 'Enrolments', 'portal.nav.enrolments', ListChecks),
    n('content', 'Courses & Content', 'portal.nav.content', BookOpen),
    n('classes', 'Classes', 'portal.nav.adminClasses', Video),
    adminLiveClasses,
    n('performance', 'Academic Performance', 'portal.nav.performance', BarChart3),
    n('certificates', 'Certificates', 'portal.nav.certificates', Award),
    n('communication', 'Communication', 'portal.nav.communication', MessageSquare),
    n('institutions', 'Institutions', 'portal.nav.institutions', Building2),
    n('reports', 'Reports & Analytics', 'portal.nav.adminReports', Activity),
    n('settings', 'System Settings', 'portal.nav.systemSettings', Settings),
  ],
};

export const PORTAL_LABEL: Record<Portal, string> = {
  student: 'Student', tutor: 'Tutor', parent: 'Parent', admin: 'Admin',
};
