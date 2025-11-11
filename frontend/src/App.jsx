import React, { useState } from "react";
import { BrowserRouter as Router, Routes, Route, Navigate, useNavigate } from "react-router-dom";
import AdminLogin from "./pages/AdminLogin.jsx";
import TrainerLogin from "./pages/TrainerLogin.jsx";
import TrainerSignup from "./pages/TrainerSignup.jsx";
import AdminDashboard from "./pages/AdminDashboard.jsx";
import TrainerDashboard from "./pages/TrainerDashboard.jsx";

function AppContent() {
  const [token, setToken] = useState(() => localStorage.getItem("token") || null);
  const [role, setRole] = useState(() => localStorage.getItem("role") || null);
  const navigate = useNavigate();

  function handleLogin(tok, r) {
    setToken(tok);
    setRole(r);
    localStorage.setItem("token", tok);
    localStorage.setItem("role", r);
  }

  function handleLogout() {
    setToken(null);
    setRole(null);
    localStorage.removeItem("token");
    localStorage.removeItem("role");
    navigate("/");
  }

  function ProtectedRoute({ children, requiredRole }) {
    if (!token || role !== requiredRole) {
      return <Navigate to={requiredRole === "admin" ? "/loginadmin" : "/trainer"} replace />;
    }
    return children;
  }

  return (
    <Routes>
      {}
      <Route
        path="/loginadmin"
        element={
          token && role === "admin" ? (
            <Navigate to="/admin/dashboard" replace />
          ) : (
            <AdminLogin onLogin={handleLogin} />
          )
        }
      />
      <Route
        path="/trainer"
        element={
          token && role === "trainer" ? (
            <Navigate to="/trainer/dashboard" replace />
          ) : (
            <TrainerLogin
              onLogin={handleLogin}
              onSwitchToSignup={() => navigate("/trainer/signup")}
            />
          )
        }
      />
      <Route
        path="/trainer/signup"
        element={
          token && role === "trainer" ? (
            <Navigate to="/trainer/dashboard" replace />
          ) : (
            <TrainerSignup onSignupSuccess={() => navigate("/trainer")} />
          )
        }
      />

      {}
      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute requiredRole="admin">
            <AdminDashboard token={token} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />

      {}
      <Route
        path="/trainer/dashboard"
        element={
          <ProtectedRoute requiredRole="trainer">
            <TrainerDashboard token={token} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />

      {}
      <Route path="/" element={<Navigate to="/loginadmin" replace />} />
      <Route path="*" element={<Navigate to="/loginadmin" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}
