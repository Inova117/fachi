import type { ReactNode } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { DataProvider } from './context/DataContext';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { HoyPage } from './pages/HoyPage';
import { LeadFinderPage } from './pages/LeadFinderPage';
import { CopilotPage } from './pages/CopilotPage';
import { CopilotMetricsPage } from './pages/CopilotMetricsPage';
import { LeadsPage } from './pages/LeadsPage';
import { CompaniesPage } from './pages/CompaniesPage';
import { TasksPage } from './pages/TasksPage';
import { ActivityPage } from './pages/ActivityPage';
import { ReportsPage } from './pages/ReportsPage';
import { TeamPage } from './pages/TeamPage';
import { RoadmapPage } from './pages/RoadmapPage';
import { ProspectosPage } from './pages/ProspectosPage';
import { MonidPage } from './pages/MonidPage';
import { WebsPage } from './pages/WebsPage';
import { BuscarPage } from './pages/BuscarPage';
import { InicioPage } from './pages/InicioPage';
import { LandingPage } from './pages/LandingPage';
import { useAuth } from './context/AuthContext';
import { PageLoader } from './components/ui/misc';
import { NotFoundPage } from './pages/NotFoundPage';

/** Wraps the authenticated pages with the data provider (needs a logged-in user). */
function Private({
  children,
  adminOnly,
  ownerOnly,
}: {
  children: ReactNode;
  adminOnly?: boolean;
  ownerOnly?: boolean;
}) {
  return (
    <ProtectedRoute adminOnly={adminOnly} ownerOnly={ownerOnly}>
      <DataProvider>{children}</DataProvider>
    </ProtectedRoute>
  );
}

/** fachi.app: quien no tiene sesión ve la página de venta; quien sí, su Inicio. */
function Home() {
  const { user, loading } = useAuth();
  if (loading) return <div className="grid h-full place-items-center"><PageLoader /></div>;
  if (!user) return <LandingPage />;
  return <Private><InicioPage /></Private>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<Home />} />
          <Route path="/crm" element={<Private><DashboardPage /></Private>} />
          <Route path="/hoy" element={<Private><HoyPage /></Private>} />
          {/* Lead Finder V1 (Apify): plan B interno, fuera del producto (usa Monid) */}
          <Route path="/lead-finder" element={<Private ownerOnly><LeadFinderPage /></Private>} />
          <Route path="/copilot" element={<Private><CopilotPage /></Private>} />
          <Route path="/copilot/metricas" element={<Private><CopilotMetricsPage /></Private>} />
          <Route path="/leads" element={<Private><LeadsPage /></Private>} />
          <Route path="/empresas" element={<Private><CompaniesPage /></Private>} />
          <Route path="/tareas" element={<Private><TasksPage /></Private>} />
          <Route path="/actividad" element={<Private><ActivityPage /></Private>} />
          <Route path="/reportes" element={<Private><ReportsPage /></Private>} />
          <Route path="/equipo" element={<Private adminOnly><TeamPage /></Private>} />
          {/* Roadmap Zerion: módulo personal del fundador (ownerOnly = super-admin de plataforma) */}
          <Route path="/roadmap" element={<Private ownerOnly><RoadmapPage /></Private>} />
          {/* Minero de Prospectos: sistema personal de outreach del fundador (solo él) */}
          <Route path="/prospectos" element={<Private ownerOnly><ProspectosPage /></Private>} />
          {/* Buscar negocios (producto) y las herramientas técnicas de Monid (solo plataforma) */}
          <Route path="/monid" element={<Private><BuscarPage /></Private>} />
          <Route path="/monid/avanzado" element={<Private ownerOnly><MonidPage /></Private>} />
          <Route path="/webs" element={<Private><WebsPage /></Private>} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
