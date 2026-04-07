import React, { createContext, useContext, useState, useEffect, useCallback } from "react";
import { getToken, clearToken, getServerUrl } from "@/lib/api";

interface AuthState {
  token: string | null;
  serverUrl: string;
  isLoading: boolean;
  isAuthenticated: boolean;
}

interface AuthContextValue extends AuthState {
  signIn: (token: string, serverUrl: string) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    token: null,
    serverUrl: "",
    isLoading: true,
    isAuthenticated: false,
  });

  useEffect(() => {
    Promise.all([getToken(), getServerUrl()])
      .then(([token, serverUrl]) => {
        setState({ token, serverUrl, isLoading: false, isAuthenticated: !!token });
      })
      .catch(() => {
        setState(s => ({ ...s, isLoading: false }));
      });
  }, []);

  const signIn = useCallback((token: string, serverUrl: string) => {
    setState({ token, serverUrl, isLoading: false, isAuthenticated: true });
  }, []);

  const signOut = useCallback(async () => {
    await clearToken();
    setState({ token: null, serverUrl: "", isLoading: false, isAuthenticated: false });
  }, []);

  return (
    <AuthContext.Provider value={{ ...state, signIn, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
