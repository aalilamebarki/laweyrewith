import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 bg-white dark:bg-gray-950 px-4 text-center" dir="rtl">
      <div className="w-24 h-24 rounded-3xl bg-blue-50 dark:bg-blue-900/20 flex items-center justify-center text-5xl">
        📄
      </div>
      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">المقال غير موجود</h1>
        <p className="text-gray-500 text-sm">هذا المقال غير متوفر أو ربما تم حذفه</p>
      </div>
      <Link
        href="/blog"
        className="px-6 py-3 rounded-xl bg-blue-700 text-white font-medium text-sm hover:bg-blue-800 transition-colors"
      >
        ← العودة للمدونة
      </Link>
    </div>
  );
}
