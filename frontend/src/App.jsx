import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./lib/auth.jsx";
import { Shell } from "./components/Shell.jsx";
import { Skel, Loading } from "./components/States.jsx";
import Today from "./pages/Today.jsx";
import { Login, Signup } from "./pages/Auth.jsx";

const Crops = lazy(() => import("./pages/Crops.jsx"));
const Advisor = lazy(() => import("./pages/Advisor.jsx"));
const CalendarPage = lazy(() => import("./pages/Calendar.jsx"));
const Ask = lazy(() => import("./pages/Ask.jsx"));
const Station = lazy(() => import("./pages/Station.jsx"));
const Account = lazy(() => import("./pages/Account.jsx"));
const Help = lazy(() => import("./pages/Help.jsx"));
const AdminLayout = lazy(() => import("./pages/admin/AdminLayout.jsx"));
const AdminOverview = lazy(() => import("./pages/admin/Overview.jsx"));
const AdminUsers = lazy(() => import("./pages/admin/Users.jsx"));
const AdminUser = lazy(() => import("./pages/admin/UserDetail.jsx"));
const AdminMessages = lazy(() => import("./pages/admin/Messages.jsx"));
const AdminStations = lazy(() => import("./pages/admin/Stations.jsx"));
const AdminSystem = lazy(() => import("./pages/admin/System.jsx"));
const AdminAudit = lazy(() => import("./pages/admin/Audit.jsx"));

function Protected({ children }) {
  const { user, checking } = useAuth();
  const loc = useLocation();
  if (checking) return <div style={{ padding: 40 }}><Loading label="Opening AgroWeather"><Skel h={28} w="40%" /><Skel h={160} style={{ marginTop: 16 }} /></Loading></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return children;
}

// The admin area does not exist for anyone else: they are sent home.
function AdminOnly({ children }) {
  const { user } = useAuth();
  return user?.is_admin ? children : <Navigate to="/" replace />;
}

function Public({ children }) {
  const { user } = useAuth();
  return user ? <Navigate to="/" replace /> : children;
}

const Fallback = () => <Loading label="Loading page"><Skel h={32} w="35%" /><Skel h={200} style={{ marginTop: 20 }} /></Loading>;

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Public><Login /></Public>} />
      <Route path="/signup" element={<Public><Signup /></Public>} />
      <Route element={<Protected><Shell /></Protected>}>
        <Route index element={<Today />} />
        <Route path="crops" element={<Suspense fallback={<Fallback />}><Crops /></Suspense>} />
        <Route path="advisor" element={<Suspense fallback={<Fallback />}><Advisor /></Suspense>} />
        <Route path="calendar" element={<Suspense fallback={<Fallback />}><CalendarPage /></Suspense>} />
        <Route path="ask" element={<Suspense fallback={<Fallback />}><Ask /></Suspense>} />
        <Route path="station" element={<Suspense fallback={<Fallback />}><Station /></Suspense>} />
        <Route path="account" element={<Suspense fallback={<Fallback />}><Account /></Suspense>} />
        <Route path="help" element={<Suspense fallback={<Fallback />}><Help /></Suspense>} />
        <Route path="admin" element={<AdminOnly><Suspense fallback={<Fallback />}><AdminLayout /></Suspense></AdminOnly>}>
          <Route index element={<Suspense fallback={<Fallback />}><AdminOverview /></Suspense>} />
          <Route path="users" element={<Suspense fallback={<Fallback />}><AdminUsers /></Suspense>} />
          <Route path="users/:id" element={<Suspense fallback={<Fallback />}><AdminUser /></Suspense>} />
          <Route path="messages" element={<Suspense fallback={<Fallback />}><AdminMessages /></Suspense>} />
          <Route path="stations" element={<Suspense fallback={<Fallback />}><AdminStations /></Suspense>} />
          <Route path="system" element={<Suspense fallback={<Fallback />}><AdminSystem /></Suspense>} />
          <Route path="activity" element={<Suspense fallback={<Fallback />}><AdminAudit /></Suspense>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
