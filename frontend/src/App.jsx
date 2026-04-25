import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./contexts/AuthContext";

import AuthPage from "./pages/AuthPage";
import DashboardPage from "./pages/DashboardPage";
import WizardPage from "./pages/WizardPage";
import LandingPage from "./pages/LandingPage";
import HomePage from "./pages/HomePage";

import "./App.css";

function ProtectedRoute({ children }) {
  const { token, loading } = useAuth();
  if (loading) return null; // wait for /auth/me to resolve
  if (!token) return <Navigate to="/login" replace />;
  return children;
}

import { DashboardLayout } from "./components/DashboardLayout";

function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<AuthPage />} />
      <Route
        path="/home"
        element={<ProtectedRoute><DashboardLayout><HomePage /></DashboardLayout></ProtectedRoute>}
      />
      <Route
        path="/dashboard"
        element={<ProtectedRoute><DashboardLayout><DashboardPage /></DashboardLayout></ProtectedRoute>}
      />
      <Route
        path="/analyze"
        element={<ProtectedRoute><WizardPage /></ProtectedRoute>}
      />
      <Route
        path="/analyze/:id"
        element={<ProtectedRoute><WizardPage /></ProtectedRoute>}
      />
      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
