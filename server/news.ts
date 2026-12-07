import express, { RequestHandler } from 'express';
import { db, logAudit } from './db.ts';
import { sanitizePublicUrl } from './security.ts';
import { broadcastEvent } from './ws.ts';
import type { AuthedRequest } from './routes.ts';

interface NewsRouterDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
}

const VALID_CATEGORIES = new Set([
  'village_news',
  'official_alerts',
  'services_utilities',
  'events',
  'community_stories',
  'verified_ads',
]);

function makeSlug(title: string) {
  const base = title
    .toLowerCase()
    .replace(/[^\u0600-\u06FFa-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 48);
  return `${base || 'article'}-${Date.now().toString(36)}`;
}

export function createNewsRouter({ requireAuth, requireAdmin }: NewsRouterDeps) {
  const router = express.Router();

  // List news articles (public sees published only; admin sees all; author sees own when mine=1)
  router.get('/', (req: AuthedRequest, res) => {
    const category = req.query.category ? String(req.query.category) : null;
    const status = req.query.status ? String(req.query.status) : null;
    const q = req.query.q ? `%${String(req.query.q).trim()}%` : null;
    const mine = req.query.mine === '1';
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'health_director';

    let sql = `
      SELECT n.*, u.name as author_name, u.barhamtosh_id as author_bt_id,
             ed.name as editor_name,
             (SELECT COUNT(*) FROM news_comments nc WHERE nc.article_id = n.id) as comments_count
      FROM news_articles n
      JOIN users u ON n.author_user_id = u.id
      LEFT JOIN users ed ON n.editor_user_id = ed.id
      WHERE 1=1
    `;
    const params: unknown[] = [];

    if (mine && req.user) {
      sql += ` AND n.author_user_id = ?`;
      params.push(req.user.id);
    } else if (isAdmin && status && status !== 'all') {
      sql += ` AND n.editorial_status = ?`;
      params.push(status);
    } else if (!isAdmin) {
      sql += ` AND n.editorial_status = 'published'`;
    }

    if (category && category !== 'all') {
      sql += ` AND n.category = ?`;
      params.push(category);
    }
    if (q) {
      sql += ` AND (n.title LIKE ? OR n.summary LIKE ? OR n.content LIKE ? OR n.source_name LIKE ?)`;
      params.push(q, q, q, q);
    }

    sql += ` ORDER BY n.is_breaking DESC, n.is_featured DESC, COALESCE(n.published_at, n.created_at) DESC, n.id DESC LIMIT 60`;
    const articles = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

    const bookmarkedIds = new Set<number>();
    if (req.user) {
      const bRows = db.prepare(`SELECT article_id FROM news_bookmarks WHERE user_id = ?`).all(req.user.id) as Array<{
        article_id: number;
      }>;
      bRows.forEach((b) => bookmarkedIds.add(b.article_id));
    }

    res.json({
      articles: articles.map((a) => ({
        ...a,
        bookmarkedByMe: bookmarkedIds.has(Number(a.id)),
      })),
    });
  });

  // Read single article + comments
  router.get('/:id', (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const article = db
      .prepare(
        `SELECT n.*, u.name as author_name, u.barhamtosh_id as author_bt_id, ed.name as editor_name
         FROM news_articles n
         JOIN users u ON n.author_user_id = u.id
         LEFT JOIN users ed ON n.editor_user_id = ed.id
         WHERE n.id = ?`
      )
      .get(id) as Record<string, unknown> | undefined;

    if (!article) return res.status(404).json({ error: 'الخبر غير موجود.' });
    const isAdmin = req.user?.role === 'admin' || req.user?.role === 'health_director';
    const isAuthor = req.user && Number(article.author_user_id) === req.user.id;
    if (article.editorial_status !== 'published' && !isAdmin && !isAuthor) {
      return res.status(403).json({ error: 'هذا الخبر قيد المراجعة التحريرية ولم يُنشر بعد.' });
    }

    if (article.editorial_status === 'published') {
      db.prepare(`UPDATE news_articles SET views_count = views_count + 1 WHERE id = ?`).run(id);
    }

    const comments = db
      .prepare(
        `SELECT c.*, u.name as author_name, u.barhamtosh_id as author_bt_id
         FROM news_comments c JOIN users u ON c.user_id = u.id
         WHERE c.article_id = ? ORDER BY c.id ASC`
      )
      .all(id);

    const bookmarkedByMe = req.user
      ? Boolean(db.prepare(`SELECT 1 FROM news_bookmarks WHERE article_id = ? AND user_id = ?`).get(id, req.user.id))
      : false;

    res.json({
      article: { ...article, bookmarkedByMe },
      comments,
    });
  });

  // Submit news or announcement (citizens -> pending_review; admin -> can publish directly)
  router.post('/', requireAuth, (req: AuthedRequest, res) => {
    const {
      category = 'village_news',
      title,
      summary,
      content,
      cover_image_url = null,
      source_name,
      source_url = null,
      is_featured = false,
      is_breaking = false,
      publish_now = false,
    } = req.body || {};

    if (!title || String(title).trim().length < 5 || !content || String(content).trim().length < 15 || !source_name) {
      return res.status(400).json({ error: 'العنوان والمحتوى واسم المصدر الموثق مطلوبة.' });
    }

    const cleanCat = VALID_CATEGORIES.has(String(category)) ? String(category) : 'village_news';
    const isAdmin = req.user!.role === 'admin' || req.user!.role === 'health_director';

    if (is_breaking && !isAdmin) {
      return res.status(403).json({ error: 'نشر الأخبار العاجلة والتحذيرات الرسمية مقصور على إدارة المنصة والجهات المفوضة.' });
    }

    const editorialStatus = isAdmin && publish_now ? 'published' : 'pending_review';
    const publishedAt = editorialStatus === 'published' ? new Date().toISOString() : null;
    const slug = makeSlug(String(title));

    const id = db
      .prepare(
        `INSERT INTO news_articles (
          slug, category, title, summary, content, cover_image_url,
          author_user_id, editor_user_id, source_name, source_url, source_verified,
          editorial_status, is_featured, is_breaking, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        slug,
        cleanCat,
        String(title).trim(),
        String(summary || String(content).slice(0, 140)).trim(),
        String(content).trim(),
        sanitizePublicUrl(cover_image_url),
        req.user!.id,
        isAdmin && publish_now ? req.user!.id : null,
        String(source_name).trim(),
        sanitizePublicUrl(source_url),
        isAdmin ? 1 : 0,
        editorialStatus,
        isAdmin && is_featured ? 1 : 0,
        isAdmin && is_breaking ? 1 : 0,
        publishedAt
      ).lastInsertRowid;

    logAudit(req.user!.id, 'NEWS_SUBMITTED', 'news_articles', id, editorialStatus);
    if (editorialStatus === 'published') {
      broadcastEvent('news:feed', 'news:published', { id: Number(id), title: String(title).trim(), category: cleanCat });
    }

    res.status(201).json({
      id: Number(id),
      slug,
      editorial_status: editorialStatus,
    });
  });

  // Editorial review & publishing (Admin / Health Director only)
  router.patch('/:id/review', requireAdmin, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const article = db.prepare(`SELECT * FROM news_articles WHERE id = ?`).get(id) as
      | { id: number; author_user_id: number; title: string; category: string; published_at: string | null }
      | undefined;
    if (!article) return res.status(404).json({ error: 'المادة الإخبارية غير موجودة.' });

    const {
      editorial_status = 'published',
      review_note = '',
      source_verified = true,
      is_featured,
      is_breaking,
    } = req.body || {};

    if (!['published', 'rejected', 'pending_review', 'archived'].includes(String(editorial_status))) {
      return res.status(400).json({ error: 'حالة التحرير غير صالحة.' });
    }

    const publishedAt =
      editorial_status === 'published' ? article.published_at || new Date().toISOString() : article.published_at;

    db.prepare(
      `UPDATE news_articles
       SET editorial_status = ?, editor_user_id = ?, review_note = ?, source_verified = ?,
           is_featured = COALESCE(?, is_featured),
           is_breaking = COALESCE(?, is_breaking),
           published_at = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      editorial_status,
      req.user!.id,
      String(review_note).trim(),
      source_verified ? 1 : 0,
      is_featured !== undefined ? (is_featured ? 1 : 0) : null,
      is_breaking !== undefined ? (is_breaking ? 1 : 0) : null,
      publishedAt,
      id
    );

    db.prepare(
      `INSERT INTO notifications (user_id, type, title, body, link_module) VALUES (?, 'news', ?, ?, 'home')`
    ).run(
      article.author_user_id,
      editorial_status === 'published' ? 'تم اعتماد ونشر خبرك' : 'تحديث مراجعة الخبر',
      `${article.title} — الحالة: ${editorial_status}${review_note ? ` (${review_note})` : ''}`
    );

    logAudit(req.user!.id, 'NEWS_REVIEWED', 'news_articles', id, String(editorial_status));
    if (editorial_status === 'published') {
      broadcastEvent('news:feed', 'news:published', { id, title: article.title, category: article.category });
    }

    res.json({ ok: true, editorial_status });
  });

  // Add reader comment
  router.post('/:id/comments', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const content = String(req.body?.content || '').trim();
    if (content.length < 2) return res.status(400).json({ error: 'نص التعليق مطلوب.' });

    const article = db.prepare(`SELECT id, editorial_status FROM news_articles WHERE id = ?`).get(id) as
      | { id: number; editorial_status: string }
      | undefined;
    if (!article || article.editorial_status !== 'published') {
      return res.status(404).json({ error: 'الخبر غير متاح للتعليق.' });
    }

    const commentId = db
      .prepare(`INSERT INTO news_comments (article_id, user_id, content) VALUES (?, ?, ?)`)
      .run(id, req.user!.id, content).lastInsertRowid;

    res.status(201).json({ id: Number(commentId) });
  });

  // Toggle bookmark
  router.post('/:id/bookmark', requireAuth, (req: AuthedRequest, res) => {
    const id = Number(req.params.id);
    const exists = db.prepare(`SELECT 1 FROM news_bookmarks WHERE article_id = ? AND user_id = ?`).get(id, req.user!.id);
    if (exists) {
      db.prepare(`DELETE FROM news_bookmarks WHERE article_id = ? AND user_id = ?`).run(id, req.user!.id);
      return res.json({ bookmarked: false });
    }
    db.prepare(`INSERT INTO news_bookmarks (article_id, user_id) VALUES (?, ?)`).run(id, req.user!.id);
    res.json({ bookmarked: true });
  });

  return router;
}
