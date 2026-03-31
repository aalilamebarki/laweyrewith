import { authClient } from '@/lib/authClient';

function getAuthHeader(): string {
  const token = localStorage.getItem('auth_token');
  return token ? `Bearer ${token}` : '';
}

function storageFrom(bucket: string) {
  return {
    async upload(path: string, file: File | Blob, _opts?: any) {
      try {
        const formData = new FormData();
        formData.append('file', file, path.split('/').pop());
        const res = await fetch(`/api/uploads/${bucket}`, {
          method: 'POST',
          headers: { Authorization: getAuthHeader() },
          body: formData,
        });
        const body = await res.json();
        if (!res.ok) return { data: null, error: new Error(body.error || 'Upload failed') };
        return { data: { path: body.path }, error: null };
      } catch (err: any) {
        return { data: null, error: err };
      }
    },

    async download(path: string) {
      try {
        const res = await fetch(`/api/uploads/${bucket}/${encodeURIComponent(path)}`, {
          headers: { Authorization: getAuthHeader() },
        });
        if (!res.ok) return { data: null, error: new Error('Download failed') };
        const blob = await res.blob();
        return { data: blob, error: null };
      } catch (err: any) {
        return { data: null, error: err };
      }
    },

    async remove(paths: string[]) {
      try {
        const res = await fetch(`/api/uploads/${bucket}`, {
          method: 'DELETE',
          headers: { Authorization: getAuthHeader(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ paths }),
        });
        const body = await res.json();
        if (!res.ok) return { data: null, error: new Error(body.error || 'Delete failed') };
        return { data: body, error: null };
      } catch (err: any) {
        return { data: null, error: err };
      }
    },

    getPublicUrl(path: string) {
      return { data: { publicUrl: `/api/uploads/${bucket}/${encodeURIComponent(path)}` } };
    },

    async createSignedUrl(path: string, _seconds: number) {
      return {
        data: { signedUrl: `/api/uploads/${bucket}/${encodeURIComponent(path)}` },
        error: null,
      };
    },
  };
}

const functionsStub = {
  invoke: async (fnName: string, _opts?: any) => {
    console.warn(`[supabase.functions] Edge function '${fnName}' is no longer available (Supabase removed).`);
    return { data: null, error: new Error(`Edge function '${fnName}' not available`) };
  },
};

export const supabase = {
  auth: authClient,
  storage: {
    from: storageFrom,
  },
  functions: functionsStub,
} as any;