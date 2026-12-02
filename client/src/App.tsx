import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import { CartProvider } from './context/CartContext';
import { Navbar } from './components/Navbar';
import { CartDrawer } from './components/CartDrawer';
import { LoginPage } from './pages/LoginPage';
import { MenuPage } from './pages/MenuPage';
import { WalletPage } from './pages/WalletPage';
import { OrdersPage } from './pages/OrdersPage';
import { AdminOverviewPage } from './pages/AdminOverviewPage';
import { AdminOrdersPage } from './pages/AdminOrdersPage';
import { AdminMenuPage } from './pages/AdminMenuPage';

function RequireAuth({
  children,
  role,
}: {
  children: React.ReactNode;
  role?: 'CUSTOMER' | 'ADMIN';
}) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (role && user.role !== role) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/'} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <SocketProvider>
            <CartProvider>
              <div className="min-h-screen flex flex-col bg-slate-50">
                <Navbar />
                <CartDrawer />
                <main className="flex-1">
                  <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route path="/" element={<MenuPage />} />
                    <Route
                      path="/wallet"
                      element={
                        <RequireAuth role="CUSTOMER">
                          <WalletPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/orders"
                      element={
                        <RequireAuth role="CUSTOMER">
                          <OrdersPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/admin"
                      element={
                        <RequireAuth role="ADMIN">
                          <AdminOverviewPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/admin/orders"
                      element={
                        <RequireAuth role="ADMIN">
                          <AdminOrdersPage />
                        </RequireAuth>
                      }
                    />
                    <Route
                      path="/admin/menu"
                      element={
                        <RequireAuth role="ADMIN">
                          <AdminMenuPage />
                        </RequireAuth>
                      }
                    />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </main>
              </div>
            </CartProvider>
          </SocketProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
