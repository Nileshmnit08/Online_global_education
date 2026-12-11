import React from 'react';

export interface AcademicCounts {
  countries: number;
  systems: number;
  curricula: number;
  pathways: number;
  levels: number;
  subjects: number;
  courses: number;
}

export interface ExplorerNode {
  id: string;
  label: string;
  nodeType: string;
  children?: ExplorerNode[];
}

export interface AcademicDashboardProps {
  counts: AcademicCounts;
  pathwayType: 'SCHOOL' | 'PROFESSIONAL' | 'SKILL';
  tree: ExplorerNode[];
}

export const AcademicDashboard: React.FC<AcademicDashboardProps> = ({
  counts,
  pathwayType,
  tree,
}) => {
  const stats = [
    ['Countries', counts.countries],
    ['Systems', counts.systems],
    ['Curricula', counts.curricula],
    ['Pathways', counts.pathways],
    ['Levels', counts.levels],
    ['Subjects', counts.subjects],
    ['Courses', counts.courses],
  ] as const;

  const renderTree = (nodes: ExplorerNode[], depth = 0) => (
    <ul className={depth > 0 ? 'ml-5 border-l border-slate-200 pl-3' : 'space-y-2'}>
      {nodes.map((node) => {
        // Hide school GRADE nodes for professional pathways
        if (pathwayType === 'PROFESSIONAL' && node.nodeType === 'GRADE') {
          return node.children ? renderTree(node.children, depth) : null;
        }
        return (
          <li key={node.id} className="py-1 text-sm">
            <span className="mr-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">
              {node.nodeType}
            </span>
            <span className="font-medium text-slate-900">{node.label}</span>
            {node.children && node.children.length > 0 && renderTree(node.children, depth + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="space-y-6 p-6">
      <h1 className="text-2xl font-bold text-slate-900">Academic Master Dashboard</h1>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-7">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div className="text-xl font-bold text-blue-700">{value}</div>
            <div className="text-xs text-slate-600">{label}</div>
          </div>
        ))}
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 text-lg font-bold text-slate-900">
          Academic Structure Explorer ({pathwayType})
        </h2>
        {renderTree(tree)}
      </section>
    </div>
  );
};
