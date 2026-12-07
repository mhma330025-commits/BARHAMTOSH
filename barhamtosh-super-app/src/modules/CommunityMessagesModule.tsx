import React, { useEffect, useState } from 'react';
import { Heart, MessageCircle, Send, UserPlus, Users, Upload, EyeOff, Flag } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { User } from '../types';

interface Props {
  user: User | null;
  initialSubTab?: 'feed' | 'groups' | 'friends' | 'messages';
  onOpenAuth: () => void;
}

export const CommunityMessagesModule: React.FC<Props> = ({ user, initialSubTab = 'feed', onOpenAuth }) => {
  const [subTab, setSubTab] = useState<'feed' | 'groups' | 'friends' | 'messages'>(initialSubTab);
  const [posts, setPosts] = useState<Array<Record<string, unknown>>>([]);
  const [groups, setGroups] = useState<Array<Record<string, unknown>>>([]);
  const [friends, setFriends] = useState<Array<Record<string, unknown>>>([]);
  const [conversations, setConversations] = useState<Array<Record<string, unknown>>>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Array<Record<string, unknown>>>([]);

  // Forms
  const [postCategory, setPostCategory] = useState('community');
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postMediaUrl, setPostMediaUrl] = useState('');
  const [postVisibility, setPostVisibility] = useState('village');
  const [commentMap, setCommentMap] = useState<Record<number, string>>({});

  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [friendBtId, setFriendBtId] = useState('');
  const [chatTargetBtId, setChatTargetBtId] = useState('');
  const [chatText, setChatText] = useState('');
  const [replyToId, setReplyToId] = useState<number | null>(null);
  const [ephemeralOnce, setEphemeralOnce] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const loadFeed = () => {
    apiFetch<{ posts: Array<Record<string, unknown>> }>('/api/community/posts')
      .then((d) => setPosts(d.posts || []))
      .catch(() => {});
    apiFetch<{ groups: Array<Record<string, unknown>> }>('/api/community/groups')
      .then((d) => setGroups(d.groups || []))
      .catch(() => {});
  };

  const loadSocialPrivate = () => {
    if (!user) return;
    apiFetch<{ friendships: Array<Record<string, unknown>> }>('/api/community/friends')
      .then((d) => setFriends(d.friendships || []))
      .catch(() => {});
    apiFetch<{ conversations: Array<Record<string, unknown>> }>('/api/messages/conversations')
      .then((d) => setConversations(d.conversations || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadFeed();
    loadSocialPrivate();
  }, [user]);

  useEffect(() => {
    if (!activeConvId || !user) return;
    const fetchMsgs = () => {
      apiFetch<{ messages: Array<Record<string, unknown>> }>(`/api/messages/${activeConvId}`)
        .then((d) => setMessages(d.messages || []))
        .catch(() => {});
    };
    fetchMsgs();
    const timer = setInterval(fetchMsgs, 4000);
    return () => clearInterval(timer);
  }, [activeConvId, user]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const res = await apiFetch<{ url: string }>('/api/upload', { method: 'POST', body: fd });
      setPostMediaUrl(res.url);
      setStatusMsg('تم رفع الملف المرفق بنجاح.');
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'فشل رفع الملف');
    }
  };

  const createPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onOpenAuth();
    try {
      await apiFetch('/api/community/posts', {
        method: 'POST',
        body: JSON.stringify({
          category: postCategory,
          title: postTitle,
          content: postContent,
          media_url: postMediaUrl || null,
          media_type: postMediaUrl ? 'image' : 'none',
          visibility: postVisibility,
        }),
      });
      setPostTitle('');
      setPostContent('');
      setPostMediaUrl('');
      loadFeed();
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر النشر');
    }
  };

  const toggleLike = async (postId: number) => {
    if (!user) return onOpenAuth();
    await apiFetch(`/api/community/posts/${postId}/like`, { method: 'POST' });
    loadFeed();
  };

  const addComment = async (postId: number) => {
    if (!user) return onOpenAuth();
    const text = (commentMap[postId] || '').trim();
    if (!text) return;
    await apiFetch(`/api/community/posts/${postId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ content: text }),
    });
    setCommentMap({ ...commentMap, [postId]: '' });
    loadFeed();
  };

  const startConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return onOpenAuth();
    try {
      const res = await apiFetch<{ conversationId: number }>('/api/messages/start', {
        method: 'POST',
        body: JSON.stringify({ barhamtosh_id: chatTargetBtId }),
      });
      setActiveConvId(res.conversationId);
      setChatTargetBtId('');
      loadSocialPrivate();
    } catch (err: unknown) {
      setStatusMsg(err instanceof Error ? err.message : 'تعذر بدء المحادثة');
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConvId || !chatText.trim()) return;
    await apiFetch(`/api/messages/${activeConvId}`, {
      method: 'POST',
      body: JSON.stringify({
        content: chatText,
        reply_to_id: replyToId,
        ephemeral_once: ephemeralOnce,
      }),
    });
    setChatText('');
    setReplyToId(null);
    setEphemeralOnce(false);
    const d = await apiFetch<{ messages: Array<Record<string, unknown>> }>(`/api/messages/${activeConvId}`);
    setMessages(d.messages || []);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-extrabold">المجتمع والمحادثات — برهمتوش</h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            منشورات القرية، القصص المؤقتة، المجموعات، طلبات التواصل عبر BARHAMTOSH ID، والمراسلة الفورية.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
          {[
            { id: 'feed', label: 'المنشورات والألبومات' },
            { id: 'groups', label: 'المجموعات والصفحات' },
            { id: 'friends', label: 'الأصدقاء والخصوصية' },
            { id: 'messages', label: 'المحادثات الفورية' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setSubTab(tab.id as typeof subTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/40 dark:text-teal-200">
          {statusMsg}
        </div>
      )}

      {subTab === 'feed' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <form onSubmit={createPost} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-base font-bold">نشر مشاركة أو قصة أو ألبوم</h2>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={postCategory}
                  onChange={(e) => setPostCategory(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="community">منشور عام</option>
                  <option value="news">أخبار القرية</option>
                  <option value="story">قصة مؤقتة</option>
                  <option value="album">ألبوم صور</option>
                  <option value="expats">المغتربون</option>
                </select>
                <select
                  value={postVisibility}
                  onChange={(e) => setPostVisibility(e.target.value)}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="village">أهالي برهمتوش</option>
                  <option value="public">عام</option>
                  <option value="friends">الأصدقاء فقط</option>
                </select>
              </div>
              <input
                type="text"
                value={postTitle}
                onChange={(e) => setPostTitle(e.target.value)}
                placeholder="عنوان مختصر (اختياري)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                rows={3}
                value={postContent}
                onChange={(e) => setPostContent(e.target.value)}
                placeholder="شارك خبرًا أو مبادرة أو صورة من برهمتوش..."
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
                  <Upload className="h-3.5 w-3.5" />
                  <span>{postMediaUrl ? 'تم إرفاق صورة ✓' : 'إرفاق صورة/ملف'}</span>
                  <input type="file" accept="image/*,video/*" onChange={handleUpload} className="hidden" />
                </label>
                <button
                  type="submit"
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-teal-700"
                >
                  نشر في المجتمع
                </button>
              </div>
            </form>
          </div>

          <div className="space-y-4 lg:col-span-7">
            {posts.map((post) => {
              const id = Number(post.id);
              const comments = (post.comments as Array<Record<string, unknown>>) || [];
              return (
                <article key={id} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{String(post.author_name)}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {String(post.author_bt_id)} · {String(post.category)} · {String(post.visibility)}
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        if (!user) return onOpenAuth();
                        await apiFetch(`/api/community/posts/${id}/report`, { method: 'POST', body: JSON.stringify({ reason: 'مراجعة محتوى' }) });
                        setStatusMsg('تم إرسال البلاغ لمراجعة إدارة المنصة.');
                      }}
                      title="إبلاغ عن المنشور"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-800"
                    >
                      <Flag className="h-4 w-4" />
                    </button>
                  </div>

                  {Boolean(post.title) && <h3 className="mt-3 font-display text-base font-bold">{String(post.title)}</h3>}
                  <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-200">{String(post.content)}</p>
                  {Boolean(post.media_url) && (
                    <img
                      src={String(post.media_url)}
                      alt={String(post.title || 'صورة منشور')}
                      referrerPolicy="no-referrer"
                      className="mt-3 max-h-72 w-full rounded-lg object-cover"
                    />
                  )}

                  <div className="mt-4 flex items-center gap-4 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                    <button
                      onClick={() => toggleLike(id)}
                      className={`flex items-center gap-1.5 font-semibold ${
                        post.likedByMe ? 'text-amber-600' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Heart className="h-4 w-4" />
                      <span className="tabular-nums">{Number(post.likes_count || 0)}</span> إعجاب
                    </button>
                    <span className="flex items-center gap-1.5 text-slate-500">
                      <MessageCircle className="h-4 w-4" />
                      <span className="tabular-nums">{comments.length}</span> تعليق
                    </span>
                  </div>

                  {comments.length > 0 && (
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                      {comments.map((c, ci) => (
                        <div key={ci} className="rounded-lg bg-slate-50 px-3 py-2 text-xs dark:bg-slate-950">
                          <span className="font-bold">{String(c.author_name)}</span>{' '}
                          <span className="text-slate-400 font-mono">({String(c.author_bt_id)})</span>:{' '}
                          <span>{String(c.content)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={commentMap[id] || ''}
                      onChange={(e) => setCommentMap({ ...commentMap, [id]: e.target.value })}
                      placeholder="اكتب تعليقًا..."
                      className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      onClick={() => addComment(id)}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-teal-700"
                    >
                      رد
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'groups' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!user) return onOpenAuth();
              await apiFetch('/api/community/groups', {
                method: 'POST',
                body: JSON.stringify({ name: newGroupName, description: newGroupDesc }),
              });
              setNewGroupName('');
              setNewGroupDesc('');
              loadFeed();
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-base font-bold">إنشاء مجموعة أو صفحة مؤسسة</h2>
            <input
              type="text"
              required
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              placeholder="اسم المجموعة أو المؤسسة"
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <textarea
              rows={3}
              value={newGroupDesc}
              onChange={(e) => setNewGroupDesc(e.target.value)}
              placeholder="وصف أهداف المجموعة..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-950"
            />
            <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white dark:bg-teal-700">
              إنشاء المجموعة
            </button>
          </form>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-8">
            {groups.map((g, idx) => (
              <div key={idx} className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold">{String(g.name)}</h3>
                  <span className="text-xs font-mono text-teal-700 dark:text-teal-400 tabular-nums">
                    {Number(g.members_count || 1)} عضو
                  </span>
                </div>
                <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{String(g.description)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'friends' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!user) return onOpenAuth();
              try {
                await apiFetch('/api/community/friends/request', {
                  method: 'POST',
                  body: JSON.stringify({ barhamtosh_id: friendBtId }),
                });
                setFriendBtId('');
                setStatusMsg('تم إرسال طلب التواصل عبر BARHAMTOSH ID دون كشف رقم الهاتف.');
                loadSocialPrivate();
              } catch (err: unknown) {
                setStatusMsg(err instanceof Error ? err.message : 'تعذر الإرسال');
              }
            }}
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
          >
            <h2 className="font-display text-base font-bold">إرسال طلب تواصل باستخدام BARHAMTOSH ID</h2>
            <p className="text-xs text-slate-500">أدخل المعرف مثل BT-100026 للتواصل الآمن دون الحاجة لمعرفة رقم الهاتف.</p>
            <div className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={friendBtId}
                onChange={(e) => setFriendBtId(e.target.value)}
                placeholder="BT-100026"
                required
                className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm dark:border-slate-700 dark:bg-slate-950"
              />
              <button type="submit" className="flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white">
                <UserPlus className="h-4 w-4" />
                إرسال طلب
              </button>
            </div>
          </form>

          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-bold">قائمة الأصدقاء وطلبات التواصل</h2>
            {!user ? (
              <p className="mt-3 text-xs text-slate-500">سجل الدخول لعرض قائمة التواصل.</p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {friends.map((f, idx) => (
                  <div key={idx} className="flex items-center justify-between py-2.5 text-xs">
                    <div>
                      <span className="font-bold">{String(f.peer_name)}</span>{' '}
                      <span className="font-mono text-slate-400">({String(f.peer_bt_id)})</span>
                    </div>
                    <div className="flex items-center gap-2">
                      {f.status === 'pending' && Number(f.addressee_id) === user.id ? (
                        <>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/community/friends/${f.id}/respond`, {
                                method: 'POST',
                                body: JSON.stringify({ action: 'accepted' }),
                              });
                              loadSocialPrivate();
                            }}
                            className="rounded bg-teal-700 px-2.5 py-1 text-white"
                          >
                            قبول
                          </button>
                          <button
                            onClick={async () => {
                              await apiFetch(`/api/community/friends/${f.id}/respond`, {
                                method: 'POST',
                                body: JSON.stringify({ action: 'blocked' }),
                              });
                              loadSocialPrivate();
                            }}
                            className="rounded bg-red-600 px-2.5 py-1 text-white"
                          >
                            حظر
                          </button>
                        </>
                      ) : (
                        <span className="text-slate-500">{String(f.status)}</span>
                      )}
                    </div>
                  </div>
                ))}
                {friends.length === 0 && <p className="py-3 text-xs text-slate-500">لا توجد طلبات حالية.</p>}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'messages' && (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 lg:col-span-4 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-sm font-bold">بدء محادثة برقم BARHAMTOSH ID</h2>
            <form onSubmit={startConversation} className="flex gap-2">
              <input
                type="text"
                dir="ltr"
                value={chatTargetBtId}
                onChange={(e) => setChatTargetBtId(e.target.value)}
                placeholder="BT-100026"
                required
                className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <button type="submit" className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white dark:bg-teal-700">
                بدء
              </button>
            </form>

            <div className="divide-y divide-slate-100 pt-2 dark:divide-slate-800">
              {conversations.map((c) => (
                <button
                  key={Number(c.id)}
                  onClick={() => setActiveConvId(Number(c.id))}
                  className={`flex w-full flex-col items-start py-2.5 px-2 text-start rounded-lg transition ${
                    activeConvId === Number(c.id) ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="text-xs font-bold">{String(c.title || 'محادثة')}</div>
                  <div className="mt-0.5 truncate text-[11px] text-slate-500 max-w-full">
                    {String(c.last_message || 'ابدأ المراسلة الآن')}
                  </div>
                </button>
              ))}
              {user && conversations.length === 0 && (
                <p className="py-4 text-xs text-slate-500">أدخل معرف BARHAMTOSH ID لبدء أول محادثة مشفرة.</p>
              )}
              {!user && (
                <button onClick={onOpenAuth} className="mt-2 w-full rounded-lg bg-teal-700 py-2 text-xs font-semibold text-white">
                  سجل الدخول للوصول للمحادثات
                </button>
              )}
            </div>
          </div>

          <div className="flex min-h-[420px] flex-col rounded-xl border border-slate-200 bg-white p-4 lg:col-span-8 dark:border-slate-800 dark:bg-slate-900">
            {!activeConvId ? (
              <div className="flex flex-1 items-center justify-center text-xs text-slate-500">
                اختر محادثة أو ابدأ محادثة جديدة عبر BARHAMTOSH ID.
              </div>
            ) : (
              <>
                <div className="flex-1 space-y-2.5 overflow-y-auto pb-4">
                  {messages.map((m) => {
                    const mine = user && Number(m.sender_id) === user.id;
                    const isOnce = Number(m.ephemeral_once) === 1;
                    return (
                      <div key={Number(m.id)} className={`flex ${mine ? 'justify-start' : 'justify-end'}`}>
                        <div
                          className={`max-w-[80%] rounded-xl px-3.5 py-2 text-xs ${
                            mine
                              ? 'bg-slate-900 text-white dark:bg-teal-700'
                              : 'border border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3 text-[10px] opacity-75">
                            <span>{String(m.sender_name)}</span>
                            <span>{String(m.status)}</span>
                          </div>
                          <div className="mt-1 text-sm">{String(m.content)}</div>
                          {isOnce && !mine && !m.deleted_at && (
                            <button
                              onClick={async () => {
                                await apiFetch(`/api/messages/item/${m.id}/consume`, { method: 'POST' });
                                const d = await apiFetch<{ messages: Array<Record<string, unknown>> }>(`/api/messages/${activeConvId}`);
                                setMessages(d.messages || []);
                              }}
                              className="mt-1.5 flex items-center gap-1 text-[10px] underline"
                            >
                              <EyeOff className="h-3 w-3" /> تأكيد مشاهدة الرسالة المؤقتة (تُحذف بعد العرض ولا يمنع ذلك التصوير الخارجي)
                            </button>
                          )}
                          <div className="mt-1 flex gap-2 text-[10px] opacity-70">
                            <button onClick={() => setReplyToId(Number(m.id))}>رد</button>
                            {mine && !m.deleted_at && (
                              <button
                                onClick={async () => {
                                  await apiFetch(`/api/messages/item/${m.id}`, { method: 'DELETE' });
                                  const d = await apiFetch<{ messages: Array<Record<string, unknown>> }>(`/api/messages/${activeConvId}`);
                                  setMessages(d.messages || []);
                                }}
                              >
                                حذف
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form onSubmit={sendMessage} className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-800">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={ephemeralOnce}
                        onChange={(e) => setEphemeralOnce(e.target.checked)}
                      />
                      رسالة عرض مرة واحدة (توضيح: لا يمنع التصوير خارج التطبيق)
                    </label>
                    {replyToId && (
                      <button type="button" onClick={() => setReplyToId(null)} className="text-amber-600">
                        إلغاء الرد #{replyToId}
                      </button>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={chatText}
                      onChange={(e) => setChatText(e.target.value)}
                      placeholder="اكتب رسالتك..."
                      className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button type="submit" className="flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white dark:bg-teal-700">
                      <Send className="h-4 w-4" />
                      إرسال
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
