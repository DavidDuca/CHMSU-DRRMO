import { PageHeader } from '../../components/Cards';
import { NotificationList } from '../../components/NotificationList';

export default function StudentNotificationsPage() {
  return (
    <>
      <PageHeader title="Notifications" subtitle="Updates on your reports and verified campus hazard alerts." />
      <NotificationList />
    </>
  );
}
