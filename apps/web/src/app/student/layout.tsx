import type { ReactNode } from 'react';
import { PortalGuard } from '@/components/portal-shell';

export default function Layout({ children }: { children: ReactNode }) {
  return <PortalGuard portal="student">{children}</PortalGuard>;
}
