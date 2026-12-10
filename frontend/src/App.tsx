import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { usePreferences } from './lib/preferences';
import { useAuth } from './auth/AuthContext';
import { homeFor, RequireAuth, RequireRole } from './auth/guards';
import { AppLayout, Backdrop } from './components/Layout';
import { LoadingRows } from './components/Feedback';
import { NotFoundPage } from './pages/ErrorPages';
import { LoginPage } from './pages/LoginPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { TasksPage } from './pages/TasksPage';
import { UsersPage } from './pages/UsersPage';

// Le tableau de bord (graphiques) est chargé à la demande pour alléger le premier affichage.
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));

function Home() {
  const { user } = useAuth();
  return <Navigate to={user ? homeFor(user.role) : '/connexion'} replace />;
}

export function App() {
  const { motion } = usePreferences();
  return (
    <MotionConfig reducedMotion={motion === 'reduce' ? 'always' : 'user'}>
      <Backdrop />
      <Routes>
        <Route path="/connexion" element={<LoginPage />} />
        <Route element={<RequireAuth />}>
          <Route element={<AppLayout />}>
            <Route index element={<Home />} />
            <Route element={<RequireRole roles={['ADMIN', 'CHEF_PROJET']} />}>
              <Route
                path="/tableau-de-bord"
                element={
                  <Suspense fallback={<LoadingRows />}>
                    <DashboardPage />
                  </Suspense>
                }
              />
              <Route path="/taches" element={<TasksPage />} />
            </Route>
            <Route element={<RequireRole roles={['EMPLOYE']} />}>
              <Route path="/mes-taches" element={<TasksPage />} />
            </Route>
            <Route path="/projets" element={<ProjectsPage />} />
            <Route path="/projets/:id" element={<ProjectDetailPage />} />
            <Route element={<RequireRole roles={['ADMIN']} />}>
              <Route path="/utilisateurs" element={<UsersPage />} />
            </Route>
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
      </Routes>
    </MotionConfig>
  );
}
