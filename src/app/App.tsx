import { HashRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { Toaster } from 'sonner';
import { ConfirmHost } from '../components/ConfirmHost';
import HelpPage from '../features/help/HelpPage';
import { AppShell } from '../components/AppShell';
import ProjectsPage from '../features/projects/ProjectsPage';
import SetupPage from '../features/projects/SetupPage';
import SummaryPage from '../features/projects/SummaryPage';
import DepartmentPage from '../features/interview/DepartmentPage';
import LoginPage from '../features/projects/LoginPage';
import VendorLoginPage from '../features/vendor/VendorLoginPage';
import VendorPage from '../features/vendor/VendorPage';
import DeskPage from '../features/desk/DeskPage';
import HubPage from '../features/hub/HubPage';
import ConflictPage from '../features/projects/ConflictPage';
import ControlPage from '../features/dashboard/ControlPage';
import { NotFound } from './Placeholders';

/** Addresses from before the Desk became one page (bookmarks, old links) land on the right stage. */
function ToDesk({ step }: { step: string }) {
  const { id = '' } = useParams();
  return <Navigate to={`/p/${id}/desk?step=${step}`} replace />;
}

export default function App() {
  return (
    <HashRouter>
      <Toaster position="top-center" richColors closeButton />
      <ConfirmHost />
      <Routes>
        <Route path="login" element={<LoginPage />} />
        <Route path="help-login" element={<HelpPage audience="staff" />} />
        <Route path="vendor/help" element={<HelpPage audience="vendor" />} />
        <Route path="vendor/login" element={<VendorLoginPage />} />
        <Route path="vendor" element={<VendorPage />} />
        <Route element={<AppShell />}>
          <Route index element={<ProjectsPage />} />
          <Route path="control" element={<ControlPage />} />
          <Route path="help" element={<HelpPage audience="staff" standalone={false} />} />
          <Route path="p/:id/setup" element={<SetupPage />} />
          <Route path="p/:id/d/:slug" element={<DepartmentPage />} />
          <Route path="p/:id/summary" element={<SummaryPage />} />
          <Route path="p/:id" element={<HubPage />} />
          <Route path="p/:id/review" element={<ToDesk step="review" />} />
          <Route path="p/:id/answers" element={<ToDesk step="answers" />} />
          <Route path="p/:id/results" element={<ToDesk step="results" />} />
          <Route path="p/:id/desk" element={<DeskPage />} />
          <Route path="p/:id/conflict" element={<ConflictPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
