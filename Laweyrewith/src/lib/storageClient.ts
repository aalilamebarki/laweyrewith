import { getAuthToken } from '@/lib/authClient';

export function storageFrom(bucket: string) {
  function authHeader(): string {
    const t = getAuthToken();
    return t ? `Bearer ${t}` : '';
  }

  return {
    async upload(path: string, file: File | Blob, _opts?: any) {
      try {
        const formData = new FormData();
        formData.append('file', file, path.split('/').pop());
        const res = await fetch(`/api/uploads/${bucket}`, {
          method: 'POST',
          headers: { Authorization: authHeader() },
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
        // استخدام اسم الملف فقط (بدون البادئة المكررة للـ bucket)
        const filename = path.split("/").pop() || path;
        const res = await fetch(`/api/uploads/${bucket}/${encodeURIComponent(filename)}`, {
          headers: { Authorization: authHeader() },
        });
        if (!res.ok) {
          const body = await res.text().catch(() => "");
          return { data: null, error: new Error(`${res.status} ${res.statusText}${body ? ": " + body : ""}`) };
        }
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
          headers: { Authorization: authHeader(), 'Content-Type': 'application/json' },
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
      const filename = path.split("/").pop() || path;
      return { data: { publicUrl: `/api/uploads/${bucket}/${encodeURIComponent(filename)}` } };
    },

    async createSignedUrl(path: string, _seconds: number) {
      return {
        data: { signedUrl: `/api/uploads/${bucket}/${encodeURIComponent(path)}` },
        error: null,
      };
    },
  };
}
