import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const TOKEN_KEY = "lw_auth_token";
const SERVER_KEY = "lw_server_url";

async function secureGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  }
  return SecureStore.getItemAsync(key);
}

async function secureSet(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
    return;
  }
  return SecureStore.setItemAsync(key, value);
}

async function secureDelete(key: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.removeItem(key);
    return;
  }
  return SecureStore.deleteItemAsync(key);
}

export async function getToken(): Promise<string | null> {
  return secureGet(TOKEN_KEY);
}

export async function setToken(token: string): Promise<void> {
  return secureSet(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  return secureDelete(TOKEN_KEY);
}

export async function getServerUrl(): Promise<string> {
  const stored = await secureGet(SERVER_KEY);
  return stored || "";
}

export async function setServerUrl(url: string): Promise<void> {
  const clean = url.replace(/\/+$/, "");
  return secureSet(SERVER_KEY, clean);
}

export async function apiRequest<T = any>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const [token, serverUrl] = await Promise.all([getToken(), getServerUrl()]);
  if (!serverUrl) throw new Error("لم يتم إعداد عنوان الخادم");

  const url = `${serverUrl}${path}`;
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) headers["Authorization"] = `Bearer ${token}`;
  if (!headers["Content-Type"] && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, { ...options, headers });

  if (!response.ok) {
    let message = `خطأ ${response.status}`;
    try {
      const data = await response.json();
      message = data?.error || data?.message || message;
    } catch {}
    throw new Error(message);
  }

  return response.json();
}

export async function login(
  serverUrl: string,
  email: string,
  password: string
): Promise<{ token: string; user: any }> {
  const clean = serverUrl.replace(/\/+$/, "");
  const response = await fetch(`${clean}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!response.ok) {
    let message = "البيانات غير صحيحة";
    try {
      const data = await response.json();
      message = data?.error || data?.message || message;
    } catch {}
    throw new Error(message);
  }

  const data = await response.json();
  const token = data.token || data.access_token || data.session?.access_token;
  if (!token) throw new Error("لم يتم استلام رمز الدخول");

  await Promise.all([setToken(token), setServerUrl(clean)]);
  return { token, user: data.user || data };
}
