import { Card, ComingSoon } from '../ui';

// The API has no live-class endpoints, so there is nothing to list or join.
export function UpcomingClasses() {
  return (
    <Card title="Upcoming Live Classes">
      <ComingSoon title="Live classes are not available yet" />
    </Card>
  );
}
