const TOKEN_KEY = "auth_token";
const USER_KEY = "auth_user";

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function getAuthHeaders(): Record<string, string> {
  const token = getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface AuthUser {
  id: string;
  email: string;
  user_metadata: { full_name?: string; [key: string]: any };
}

export interface AuthSession {
  access_token: string;
  user: AuthUser;
}

type AuthEventType = "SIGNED_IN" | "SIGNED_OUT" | "TOKEN_REFRESHED" | "INITIAL_SESSION";
type AuthChangeCallback = (event: AuthEventType, session: AuthSession | null) => void;

const listeners = new Set<AuthChangeCallback>();

function notify(event: AuthEventType, session: AuthSession | null) {
  listeners.forEach((cb) => cb(event, session));
}

function getStoredSession(): AuthSession | null {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const userStr = localStorage.getItem(USER_KEY);
    if (!token || !userStr) return null;
    const user = JSON.parse(userStr) as AuthUser;
    return { access_token: token, user };
  } catch {
    return null;
  }
}

function storeSession(session: AuthSession) {
  localStorage.setItem(TOKEN_KEY, session.access_token);
  localStorage.setItem(USER_KEY, JSON.stringify(session.user));
}

function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export const authClient = {
  async getSession(): Promise<{ data: { session: AuthSession | null }; error: null }> {
    const session = getStoredSession();
    return { data: { session }, error: null };
  },

  async signInWithPassword(
    { email, password }: { email: string; password: string }
  ): Promise<{ data: { session: AuthSession | null; user: AuthUser | null }; error: Error | null }> {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const body = await res.json();
      if (!res.ok) {
        return { data: { session: null, user: null }, error: new Error(body.error || "Login failed") };
      }
      const session: AuthSession = {
        access_token: body.token,
        user: {
          id: body.user.id,
          email: body.user.email,
          user_metadata: { full_name: body.user.full_name },
        },
      };
      storeSession(session);
      notify("SIGNED_IN", session);
      return { data: { session, user: session.user }, error: null };
    } catch (err: any) {
      return { data: { session: null, user: null }, error: err };
    }
  },

  async signUp(
    { email, password, options }: {
      email: string;
      password: string;
      options?: { emailRedirectTo?: string; data?: { full_name?: string } };
    }
  ): Promise<{ data: { session: AuthSession | null; user: AuthUser | null }; error: Error | null }> {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          full_name: options?.data?.full_name || "",
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        return { data: { session: null, user: null }, error: new Error(body.error || "Registration failed") };
      }
      const session: AuthSession = {
        access_token: body.token,
        user: {
          id: body.user.id,
          email: body.user.email,
          user_metadata: { full_name: body.user.full_name },
        },
      };
      storeSession(session);
      notify("SIGNED_IN", session);
      return { data: { session, user: session.user }, error: null };
    } catch (err: any) {
      return { data: { session: null, user: null }, error: err };
    }
  },

  async signOut(): Promise<{ error: null }> {
    clearSession();
    notify("SIGNED_OUT", null);
    return { error: null };
  },

  async resetPasswordForEmail(
    email: string,
    _options?: { redirectTo?: string }
  ): Promise<{ data: {}; error: Error | null }> {
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = await res.json();
      if (!res.ok) {
        return { data: {}, error: new Error(body.error || "Request failed") };
      }
      return { data: {}, error: null };
    } catch (err: any) {
      return { data: {}, error: err };
    }
  },

  async updateUser(
    { password }: { password?: string; [key: string]: any }
  ): Promise<{ data: { user: AuthUser | null }; error: Error | null }> {
    try {
      const session = getStoredSession();
      if (!session) {
        return { data: { user: null }, error: new Error("Not authenticated") };
      }
      const res = await fetch("/api/auth/update-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ password }),
      });
      const body = await res.json();
      if (!res.ok) {
        return { data: { user: null }, error: new Error(body.error || "Update failed") };
      }
      return { data: { user: session.user }, error: null };
    } catch (err: any) {
      return { data: { user: null }, error: err };
    }
  },

  onAuthStateChange(callback: AuthChangeCallback): {
    data: { subscription: { unsubscribe: () => void } };
  } {
    listeners.add(callback);
    const session = getStoredSession();
    setTimeout(() => callback("INITIAL_SESSION", session), 0);

    return {
      data: {
        subscription: {
          unsubscribe() {
            listeners.delete(callback);
          },
        },
      },
    };
  },
};
