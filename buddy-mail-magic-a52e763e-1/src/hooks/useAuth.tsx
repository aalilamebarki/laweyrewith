import React, { createContext, useContext, useEffect, useState, useMemo, useCallback } from 'react';
import { authClient, AuthSession, AuthUser } from '@/lib/authClient';
import { supabase } from '@/integrations/supabase/client';

export type AppRole = 'director' | 'partner' | 'clerk' | 'content_writer' | 'client' | 'trainee' | 'procedures_clerk' | 'accountant';

interface AuthContextType {
  session: AuthSession | null;
  user: AuthUser | null;
  role: AppRole | null;
  officeId: string | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  hasRole: (roles: AppRole | AppRole[]) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [officeId, setOfficeId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchUserInfo = useCallback(async (accessToken: string) => {
    try {
      const res = await fetch('/api/crud/me', {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });
      if (!res.ok) {
        setRole(null);
        setOfficeId(null);
        return;
      }
      const data = await res.json();
      setRole((data?.role as AppRole | undefined) ?? null);
      setOfficeId(data?.office_id ?? null);
    } catch (err) {
      console.error('Error in fetchUserInfo:', err);
      setRole(null);
      setOfficeId(null);
    }
  }, []);

  useEffect(() => {
    let isActive = true;

    const applySession = async (nextSession: AuthSession | null) => {
      if (!isActive) return;

      setSession(nextSession);

      const nextUser = nextSession?.user ?? null;
      setUser(nextUser);

      if (nextUser && nextSession?.access_token) {
        await fetchUserInfo(nextSession.access_token);
      } else {
        setRole(null);
        setOfficeId(null);
      }

      if (isActive) {
        setLoading(false);
      }
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      void applySession(nextSession);
    });

    void supabase.auth.getSession().then(({ data, error }) => {
      if (error) {
        console.error('Error restoring session:', error);
        if (isActive) setLoading(false);
        return;
      }

      void applySession(data.session ?? null);
    });

    return () => {
      isActive = false;
      subscription.unsubscribe();
    };
  }, [fetchUserInfo]);

  const signIn = useCallback(async (email: string, password: string) => {
    setLoading(true);

    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setLoading(false);
      return { error: error as Error | null };
    }

    return { error: null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, fullName: string) => {
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: { full_name: fullName },
      },
    });
    return { error: error as Error | null };
  }, []);

  const signOut = useCallback(async () => {
    setLoading(true);
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setRole(null);
    setOfficeId(null);
    setLoading(false);
  }, []);

  const hasRole = useCallback((roles: AppRole | AppRole[]) => {
    if (!role) return false;
    if (Array.isArray(roles)) return roles.includes(role);
    return role === roles;
  }, [role]);

  const value = useMemo(() => ({
    session, user, role, officeId, loading, signIn, signUp, signOut, hasRole,
  }), [session, user, role, officeId, loading, signIn, signUp, signOut, hasRole]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
