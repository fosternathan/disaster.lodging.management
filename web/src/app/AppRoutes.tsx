import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { DrRequestsPage } from '../features/dr-requests/DrRequestsPage';
import { AppShell } from './AppShell';
import { HomePage } from '../features/home/HomePage';
import { ClientsListPage } from '../features/clients/ClientsListPage';
import { HotelsListPage } from '../features/hotels/HotelsListPage';
import { LodgingRequestsListPage } from '../features/lodging-requests/LodgingRequestsListPage';
import { ContractsListPage } from '../features/contracts/ContractsListPage';
import { DisasterResponsesListPage } from '../features/disaster-responses/DisasterResponsesListPage';
import { SettingsPage } from '../features/settings/SettingsPage';
import { AuditLogsPage } from '../features/audit-logs/AuditLogsPage';
import { ImportLogPage } from '../features/import-log/ImportLogPage';
import { TestDataPage } from '../features/settings/TestDataPage';
import { LookupsPage } from '../features/lookups/LookupsPage';
import { UsersPage } from '../features/users/UsersPage';
import { LogsPage } from '../features/logs/LogsPage';
import { ResetSettingsPage } from '../features/settings/ResetSettingsPage';
import { DeletedItemsPage } from '../features/deleted-items/DeletedItemsPage';
import { DrSelectionProvider } from '../features/dr-requests/drSelection';
import { ReportsAdminPage } from '../features/reports/ReportsAdminPage';
import { ReportsListPage } from '../features/reports/ReportsListPage';
import { ReportViewPage } from '../features/reports/ReportViewPage';

export function AppRoutes() {
  const { user } = useAuth();
  // DR-only users see one screen; every other route (and the staff screens' data) is closed to them.
  if (user.role === 'DrUser') {
    return (
      <DrSelectionProvider>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<DrRequestsPage />} />
          <Route path="import-log" element={<ImportLogPage />} />
          <Route path="reset-settings" element={<ResetSettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
      </DrSelectionProvider>
    );
  }
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="clients" element={<ClientsListPage />} />
        <Route path="hotels" element={<HotelsListPage />} />
        <Route path="lodging-requests" element={<LodgingRequestsListPage />} />
        <Route path="contracts" element={<ContractsListPage />} />
        <Route path="disaster-responses" element={<DisasterResponsesListPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="logs" element={<LogsPage />} />
        <Route path="deleted-items" element={<DeletedItemsPage />} />
        <Route path="reset-settings" element={<ResetSettingsPage />} />
        <Route path="audit-logs" element={<AuditLogsPage />} />
        <Route path="import-log" element={<ImportLogPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="lookups" element={<LookupsPage />} />
        <Route path="reports" element={<ReportsListPage />} />
        <Route path="reports/:id" element={<ReportViewPage />} />
        <Route path="reports/:id/powerbi" element={<ReportViewPage powerBiOnly />} />
        <Route path="admin/reports" element={<ReportsAdminPage />} />
        <Route path="test-data" element={<TestDataPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
