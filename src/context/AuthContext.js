import { createContext, useContext, useState } from 'react';
import api from '../api';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    // 1. Prioridad: sesión específica de esta pestaña (aislamiento multi-pestaña)
    const sessionU = sessionStorage.getItem('user');
    if (sessionU) {
      try { return JSON.parse(sessionU); } catch (e) {}
    }
    // 2. Si es una pestaña nueva, heredar de localStorage y sincronizar a esta pestaña
    const localU = localStorage.getItem('user');
    if (localU) {
      try {
        const parsed = JSON.parse(localU);
        sessionStorage.setItem('user', localU);
        const localTok = localStorage.getItem('token');
        if (localTok) sessionStorage.setItem('token', localTok);
        return parsed;
      } catch (e) {}
    }
    return null;
  });

  const login = async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    // Guardar en sessionStorage para que esta pestaña mantenga su propia sesión aislada
    sessionStorage.setItem('token', data.token);
    sessionStorage.setItem('user', JSON.stringify(data.user));
    // Guardar en localStorage para persistencia al reabrir el navegador
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const register = async (nombre, email, password, telefono) => {
    const { data } = await api.post('/auth/register', { nombre, email, password, telefono });
    sessionStorage.setItem('token', data.token);
    sessionStorage.setItem('user', JSON.stringify(data.user));
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    sessionStorage.removeItem('token');
    sessionStorage.removeItem('user');
    try {
      const localU = localStorage.getItem('user');
      if (localU && user && JSON.parse(localU).id === user.id) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
      }
    } catch (e) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    }
    setUser(null);
  };

  const cambiarPassword = async ({ passwordActual, nuevaPassword, usuario_id }) => {
    const { data } = await api.put('/auth/change-password', { passwordActual, nuevaPassword, usuario_id });
    return data;
  };

  return (
    <AuthContext.Provider value={{ user, login, register, logout, cambiarPassword }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
