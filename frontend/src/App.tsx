// (Suspense est géré dans la mise en page)
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { homeFor, RequireAuth, RequireRole } from './auth/guards';
import { AppLayout, Backdrop } from './components/Layout';
import { NotFoundPage } from './pages/ErrorPages';
import { LoginPage } from './pages/LoginPage';
import { CalendarPage, DashboardPage, ProjectDetailPage, ProjectsPage, TasksPage, UsersPage } from './pages/lazy';

function Home() {
  const { user } = useAuth();
  return <Navigate to={user ? homeFor(user.role) : '/connexion'} replace />;
}

export function App() {
  return (
    <>
      <Backdrop />
      <Routes>
        <Route path="/connexion" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route index element={<Home />} />
            <Route element={<RequireRole roles={['ADMIN', 'CHEF_PROJET']} />}>
              <Route path="/tableau-de-bord" element={<DashboardPage />} />
              <Route path="/taches" element={<TasksPage />} />
            </Route>
            <Route element={<RequireRole roles={['EMPLOYE']} />}>
              <Route path="/mes-taches" element={<TasksPage />} />
            </Route>
            <Route path="/projets" element={<ProjectsPage />} />
            <Route path="/projets/:id" element={<ProjectDetailPage />} />
            <Route path="/calendrier" element={<CalendarPage />} />
            <Route element={<RequireRole roles={['ADMIN']} />}>
              <Route path="/utilisateurs" element={<UsersPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </>
  );
}
