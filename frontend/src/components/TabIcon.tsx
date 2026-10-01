import type { TabIconName } from './mobileTabBar.utils';
import {
  IconBook,
  IconCalendar,
  IconChart,
  IconCheck,
  IconDojo,
  IconFamily,
  IconGrid,
  IconHome,
  IconMedal,
  IconSettings,
  IconSignature,
  IconUser,
  IconUsers,
  IconWallet,
} from './icons';

const ICONS: Record<TabIconName, typeof IconHome> = {
  home: IconHome,
  user: IconUser,
  dojo: IconDojo,
  check: IconCheck,
  settings: IconSettings,
  book: IconBook,
  calendar: IconCalendar,
  medal: IconMedal,
  users: IconUsers,
  grid: IconGrid,
  signature: IconSignature,
  family: IconFamily,
  chart: IconChart,
  wallet: IconWallet,
};

export default function TabIcon({ name }: { name: TabIconName }) {
  const Icon = ICONS[name];
  return <Icon />;
}
