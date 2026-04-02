/**
 * POST /api/revalidate
 * On-demand ISR webhook called by the Express backend
 * when an article is published or updated.
 *
 * Body: { slug?: string, secret: string }
 * - slug: revalidate specific article page only
 * - omit slug: revalidate blog listing + sitemap
 */
import { revalidatePath, revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

const SECRET = process.env.REVALIDATE_SECRET || 'mahama-revalidate-2025';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { slug, secret } = body as { slug?: string; secret: string };

    if (secret !== SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (slug) {
      revalidatePath(`/blog/${slug}`);
      console.log(`[ISR] Revalidated /blog/${slug}`);
    }

    // دائماً أعد توليد قائمة المقالات والـ sitemap
    revalidatePath('/blog');
    revalidatePath('/sitemap.xml');
    revalidateTag('articles');

    return NextResponse.json({
      revalidated: true,
      slug: slug || null,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error('[ISR] Revalidation error:', err);
    return NextResponse.json({ error: 'Revalidation failed' }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ status: 'Revalidation endpoint ready' });
}
