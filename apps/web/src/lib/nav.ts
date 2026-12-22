import {
  Activity, Award, BarChart3, Bell, BookOpen, Building2, CalendarCheck2, ClipboardList, Compass, FileText, GraduationCap,
  HeartHandshake, Layers, LayoutDashboard, Library, LifeBuoy, LineChart, ListChecks, MessageCircleQuestion, MessageSquare, Radio, Settings, Star, Trophy, UserCheck, UserCircle, Users, Video, Wallet, type LucideIcon,
} from 'lucide-react';
import type { MessageKey } from '@/i18n/translate';
import type { Portal } from './access';
import { ADMIN_SECTION_PERMISSION } from './admin-rbac';

export interface NavEntry {
  slug: string;
  label: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  /** Nothing to open yet: shown but not clickable. */
  soon?: boolean;
  /** Planned feature with a page that says so: clickable and marked "Coming soon". */
  preview?: boolean;
  /** Optional RBAC permission required to view this entry in the admin portal. */
  permission?: string;
  /** Optional sidebar section group (e.g. 'teach' vs 'learn' in the Tutor portal). */
  group?: 'teach' | 'learn';
}

const n = (slug: string, label: string, labelKey: MessageKey, icon: LucideIcon, soon?: boolean, group?: 'teach' | 'learn'): NavEntry => ({
  slug,
  label,
  labelKey,
  icon,
  soon,
  group,
});
const dashboard = n('dashboard', 'Dashboard', 'portal.nav.dashboard', LayoutDashboard);
const settings = n('settings', 'Profile & Settings', 'portal.nav.profileSettings', Settings);
const a = (slug: string, label: string, labelKey: MessageKey, icon: LucideIcon, preview?: boolean): NavEntry => ({
  slug,
  label,
  labelKey,
  icon,
  preview,
  permission: ADMIN_SECTION_PERMISSION[slug],
});

const adminLiveClasses: NavEntry = a('live-classes', 'Live Classes', 'portal.nav.liveClasses', Radio);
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
    n('questions', 'My Questions', 'portal.nav.myQuestions', MessageCircleQuestion),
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
    n('queries', 'Student Queries', 'portal.nav.studentQueries', MessageCircleQuestion),
    n('messages', 'Messages', 'portal.nav.messages', MessageSquare),
    n('notifications', 'Notifications', 'portal.nav.notifications', Bell),
    n('profile', 'Profile & Settings', 'portal.nav.profileSettings', UserCircle),
    n('learn/explore', 'Explore Courses', 'portal.nav.explore', Compass, false, 'learn'),
    n('learn/courses', 'My Learning', 'portal.nav.courses', BookOpen, false, 'learn'),
    n('learn/classes', 'My Classes', 'portal.nav.classes', Video, false, 'learn'),
    n('learn/assignments', 'My Assignments', 'portal.nav.assignments', ClipboardList, false, 'learn'),
    n('learn/exams', 'My Exams', 'portal.nav.examinations', FileText, false, 'learn'),
    n('learn/progress', 'Progress & Certificates', 'portal.nav.certificates', Award, false, 'learn'),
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
    a('dashboard', 'Dashboard', 'portal.nav.dashboard', LayoutDashboard),
    a('users', 'Users & Roles', 'portal.nav.users', Users),
    a('tutors', 'Tutors', 'portal.nav.tutors', UserCheck),
    a('students', 'Students', 'portal.nav.adminStudents', GraduationCap),
    a('parents', 'Parents', 'portal.nav.parents', HeartHandshake),
    a('courses', 'Course Management', 'portal.nav.courseManagement', Library),
    a('classes', 'Classes', 'portal.nav.adminClasses', Video),
    a('assignments', 'Assignments', 'portal.nav.assignments', ClipboardList),
    a('examinations', 'Examinations', 'portal.nav.examinations', FileText),
    a('academic-management', 'Academic Management', 'portal.nav.academicManagement', Layers),
    a('attendance', 'Attendance', 'portal.nav.attendance', CalendarCheck2),
    a('enrolments', 'Enrolments', 'portal.nav.enrolments', ListChecks),
    a('content', 'Courses & Content', 'portal.nav.content', BookOpen),
    adminLiveClasses,
    a('performance', 'Academic Performance', 'portal.nav.performance', BarChart3),
    a('certificates', 'Certificates', 'portal.nav.certificates', Award),
    a('communication', 'Communication', 'portal.nav.communication', MessageSquare),
    a('communications', 'Communication Center', 'portal.nav.notifications', Bell),
    a('institutions', 'Institutions', 'portal.nav.institutions', Building2),
    a('reports', 'Reports & Analytics', 'portal.nav.adminReports', Activity),
    a('academic-reports', 'Academic Reports', 'portal.nav.reports', BarChart3),
    a('support', 'Support', 'portal.nav.support', LifeBuoy, true),
    a('settings', 'System Settings', 'portal.nav.systemSettings', Settings),
  ],
};

export const PORTAL_LABEL: Record<Portal, string> = {
  student: 'Student', tutor: 'Tutor', parent: 'Parent', admin: 'Admin',
};
