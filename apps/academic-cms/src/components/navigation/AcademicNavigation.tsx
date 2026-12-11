import React from 'react';
import {
  filterNavByPermissions,
  NavItem,
} from '../../../../admin-web/src/components/authorization/PermissionNavigationGuard';

export const ACADEMIC_NAV_ITEMS: NavItem[] = [
  { label: 'Academic Master', href: '/academic/master', requiredPermission: 'academic.view' },
  { label: 'Curricula', href: '/academic/curricula', requiredPermission: 'academic.view' },
  { label: 'Pathways', href: '/academic/pathways', requiredPermission: 'academic.view' },
  { label: 'Subjects', href: '/academic/subjects', requiredPermission: 'academic.view' },
  { label: 'Courses', href: '/academic/courses', requiredPermission: 'academic.view' },
  { label: 'Academic Calendar', href: '/academic/calendar', requiredPermission: 'academic.view' },
  { label: 'Enrolments', href: '/academic/enrolments', requiredPermission: 'enrolment.manage' },
  { label: 'Class & Cohort Management', href: '/academic/groups', requiredPermission: 'group.manage' },
  { label: 'Academic Reports', href: '/academic/reports', requiredPermission: 'report.view' },
];

export interface AcademicNavigationProps {
  userPermissions: string[];
  activeHref: string;
}

export const AcademicNavigation: React.FC<AcademicNavigationProps> = ({
  userPermissions,
  activeHref,
}) => {
  const permitted = filterNavByPermissions(ACADEMIC_NAV_ITEMS, userPermissions);

  return (
    <nav aria-label="Academic Management" className="space-y-1 rounded-xl border border-slate-200 bg-white p-3">
      <div className="px-2 py-1 text-xs font-bold uppercase text-slate-500">
        Academic Management
      </div>
      {permitted.map((item) => (
        <a
          key={item.href}
          href={item.href}
          className={`block rounded-lg px-3 py-2 text-sm font-medium ${
            activeHref === item.href
              ? 'bg-blue-50 text-blue-700'
              : 'text-slate-700 hover:bg-slate-50'
          }`}
        >
          {item.label}
        </a>
      ))}
    </nav>
  );
};
