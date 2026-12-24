import { AppDataProvider } from '@/AppDataContext';
import AppShell from '@/AppShell';
import AppViewRouter from '@/AppViewRouter';
import AppModalsHost from '@/AppModalsHost';
import GoalsTelegramWatcher from '@/GoalsTelegramWatcher';

export default function App() {
  return (
    <AppDataProvider>
      <AppShell>
        <AppViewRouter />
      </AppShell>
      <AppModalsHost />
      <GoalsTelegramWatcher />
    </AppDataProvider>
  );
}
