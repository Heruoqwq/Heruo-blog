import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Braces,
  Download,
  Eye,
  FileText,
  Loader2,
  LogOut,
  PenLine,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import PostCard, { type Article } from "../../app/post-card";
import ArticleReader from "./article-reader";
import ThemePicker from "./theme-picker";
import { readSession, saveSession, clearSession, sessionKey } from "./session";

const Markdown = lazy(() => import("../../app/markdown"));

type User = {
  id: number;
  display_name: string;
  role: string;
  permissions?: string[];
};
type Post = Article & { status: "draft" | "published" };
type Draft = {
  featured: boolean;
  id?: string;
  title: string;
  content: string;
  excerpt: string;
  category: string;
  tagsText: string;
  status: Post["status"];
};
const emptyDraft = (): Draft => ({
  featured: false,
  title: "",
  content: "",
  excerpt: "",
  category: "随笔",
  tagsText: "",
  status: "draft",
});
const date = (value: string, full = false) =>
  new Date(value).toLocaleDateString("zh-CN", {
    year: "numeric",
    month: full ? "long" : "2-digit",
    day: "2-digit",
  });
const reading = (content: string) => Math.max(1, Math.ceil(content.length / 500));
const navigate = (path: string) => {
  window.location.hash = path;
};

export default function Blog({ apiBase }: { apiBase: string }) {
  const [path, setPath] = useState(() => window.location.hash.slice(1) || "/");
  const [posts, setPosts] = useState<Post[]>([]);
  const [allPosts, setAllPosts] = useState<Post[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionError, setSessionError] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordAgain, setPasswordAgain] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState("");
  const [toast, setToast] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("全部");
  const [feed, setFeed] = useState("all");
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<"posts" | "editor">("posts");
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [view, setView] = useState("split");
  const [confirm, setConfirm] = useState<{
    label: string;
    action: () => Promise<void>;
  } | null>(null);
  const [post, setPost] = useState<Post | null>(null);
  const [postLoading, setPostLoading] = useState(false);
  const [postError, setPostError] = useState("");
  const [postRetry, setPostRetry] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const tokenRef = useRef("");
  const auth = Boolean(user);
  const canPosts = Boolean(
    user && ((user.id === 1 && user.role === "superadmin") || user.permissions?.includes("posts")),
  );
  const registerPage = path === "/register";
  const adminPage = path === "/admin" || path === "/login" || registerPage;
  const postId = path.match(/^\/post\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i)?.[1];
  const postPage = Boolean(postId);

  function resetSession(removeStored = true) {
    if (removeStored) {
      tokenRef.current = "";
      clearSession();
    }
    setUser(null);
    setAllPosts([]);
    setDraft(emptyDraft());
    setPanel("posts");
    setConfirm(null);
    setPost((current) => (current?.status === "draft" ? null : current));
    setSessionError("");
  }

  async function api<T>(route: string, method = "GET", data?: unknown): Promise<T> {
    const token = route === "posts" && method === "GET" ? "" : tokenRef.current;
    const response = await fetch(apiBase + "/api/" + route, {
      method,
      headers: {
        ...(data !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
    const result = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!response.ok) {
      if (response.status === 401 && token && tokenRef.current === token && !route.startsWith("auth/"))
        resetSession();
      throw new Error(result?.error || "请求失败，请稍后重试");
    }
    if (!result) throw new Error("服务器返回了无效数据");
    if (token && tokenRef.current !== token && !route.startsWith("auth/")) throw new Error("会话已更改，请重试");
    return result;
  }

  async function loadPosts() {
    setLoading(true);
    setLoadError("");
    try {
      const data = await api<{ posts: Post[] }>("posts");
      setPosts(data.posts);
    } catch (error) {
      setLoadError((error as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function loadAdmin() {
    const token = tokenRef.current;
    if (!token) return;
    setAdminLoading(true);
    setAdminError("");
    try {
      const data = await api<{ posts: Post[] }>("posts?all=1");
      if (tokenRef.current === token) setAllPosts(data.posts);
    } catch (error) {
      if (tokenRef.current === token) setAdminError((error as Error).message);
    } finally {
      if (tokenRef.current === token) setAdminLoading(false);
    }
  }

  async function restoreSession() {
    const token = tokenRef.current;
    if (!token) {
      setAuthReady(true);
      return;
    }
    try {
      const data = await api<{ authenticated: boolean; user: User | null }>("auth/session");
      if (tokenRef.current !== token) return;
      setSessionError("");
      if (data.authenticated && data.user) setUser(data.user);
      else resetSession();
    } catch {
      if (tokenRef.current === token) setSessionError("连接暂时中断，登录凭据已保留。");
    } finally {
      if (tokenRef.current === token || !tokenRef.current) setAuthReady(true);
    }
  }

  useEffect(() => {
    const route = () => {
      setPath(window.location.hash.slice(1) || "/");
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    const refresh = () => {
      if (document.visibilityState === "visible" && tokenRef.current) void restoreSession();
    };
    const storage = (event: StorageEvent) => {
      if (event.key !== sessionKey && event.key !== null) return;
      tokenRef.current = readSession();
      resetSession(false);
      void restoreSession();
    };
    tokenRef.current = readSession();
    void loadPosts();
    void restoreSession();
    window.addEventListener("hashchange", route);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("storage", storage);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("hashchange", route);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("storage", storage);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);
  useEffect(() => {
    if (auth && adminPage) void loadAdmin();
  }, [auth, adminPage, user?.id, canPosts]);
  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(timeout);
  }, [toast]);
  useEffect(() => {
    if (!postId) return;
    let active = true;
    setPostLoading(true);
    setPostError("");
    setPost(null);
    void api<{ post: Post }>("posts/" + postId)
      .then((data) => {
        if (active) setPost(data.post);
      })
      .catch((error: Error) => {
        if (active) setPostError(error.message);
      })
      .finally(() => {
        if (active) setPostLoading(false);
      });
    return () => {
      active = false;
    };
  }, [postId, postRetry, user?.id]);
  useEffect(() => {
    document.title = post && post.id === postId ? post.title + " · Heruo 博客" : "Heruo 博客";
  }, [post, postId]);
  useEffect(() => {
    setLoginError("");
    setPassword("");
    setPasswordAgain("");
  }, [path]);

  const notifyError = (e: unknown) => setToast((e as Error).message || "操作失败");
  async function login(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const register = path === "/register";
    setLoginError("");
    if (register && password !== passwordAgain) {
      setLoginError("两次密码不一致");
      return;
    }
    setBusy(true);
    try {
      const v = await api<{ token: string; user: User }>(register ? "auth/register" : "auth/login", "POST", {
        username,
        password,
      });
      tokenRef.current = v.token;
      saveSession(v.token);
      setSessionError("");
      setUser(v.user);
      setPassword("");
      setPasswordAgain("");
      setPanel("posts");
      setToast(register ? "注册成功" : "登录成功");
      navigate("/admin");
    } catch (e) {
      setLoginError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    try {
      await api("auth/logout", "POST");
    } catch (e) {
      notifyError(e);
      return;
    }
    resetSession();
    navigate("/");
    setToast("已退出");
  }
  async function savePost(status: "draft" | "published") {
    if (busy) return;
    if (!draft.title.trim() || !draft.content.trim()) {
      setToast("请填写标题和正文");
      return;
    }
    setBusy(true);
    try {
      const data = {
        title: draft.title,
        content: draft.content,
        excerpt: draft.excerpt,
        category: draft.category,
        ...(canPosts ? { featured: draft.featured } : {}),
        tags: draft.tagsText
          .split(/[,，]/)
          .map((t) => t.trim())
          .filter(Boolean),
        status,
      };
      const v = await api<{ post: Post }>(
        draft.id ? `posts/${draft.id}` : "posts",
        draft.id ? "PATCH" : "POST",
        data,
      );
      setDraft((current) =>
        current === draft ? { ...draft, id: v.post.id, status, featured: v.post.featured } : current,
      );
      setToast(status === "published" ? "已发布" : "已保存");
      await Promise.all([loadPosts(), loadAdmin()]);
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  function editPost(p: Post) {
    setDraft({
      featured: p.featured,
      id: p.id,
      title: p.title,
      content: p.content,
      excerpt: p.excerpt,
      category: p.category,
      tagsText: p.tags.join(", "),
      status: p.status,
    });
    setPanel("editor");
    navigate("/admin");
  }
  function newPost() {
    setDraft(emptyDraft());
    setPanel("editor");
    navigate("/admin");
  }
  async function featurePost(p: Post) {
    setBusy(true);
    try {
      await api("posts/" + p.id + "/feature", "PATCH", {
        featured: !p.featured,
      });
      await Promise.all([loadPosts(), loadAdmin()]);
      setPost((old) => (old?.id === p.id ? { ...old, featured: !p.featured } : old));
      setToast(p.featured ? "已取消推荐" : "已推荐");
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  function deletePost(p: Post) {
    setConfirm({
      label: `删除文章「${p.title}」？`,
      action: async () => {
        await api(`posts/${p.id}`, "DELETE");
        await Promise.all([loadPosts(), loadAdmin()]);
        if (draft.id === p.id) setDraft(emptyDraft());
        if (post?.id === p.id) navigate("/");
        setToast("已删除");
      },
    });
  }
  function exportMarkdown(p: Post) {
    const url = URL.createObjectURL(
      new Blob([`# ${p.title}\n\n${p.content}`], {
        type: "text/markdown;charset=utf-8",
      }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${p.title.replace(/[\\/:*?"<>|]/g, "-")}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const feedPosts = feed === "featured" ? posts.filter((item) => item.featured) : posts;
  const categories = [
    "全部",
    ...new Set(feedPosts.map((item) => item.category).filter((name) => name !== "全部")),
  ];
  const needle = query.trim().toLowerCase();
  const visiblePosts = feedPosts.filter(
    (item) =>
      (category === "全部" || item.category === category) &&
      [item.title, item.excerpt, item.content, item.author_name, ...item.tags]
        .join(" ")
        .toLowerCase()
        .includes(needle),
  );
  const loader = (
    <div className="empty-state" role="status">
      <Loader2 className="spin" />
      <p>正在加载…</p>
    </div>
  );

  return (
    <div className="site blog-site">
      <header className="header">
        <div className="header-inner">
          <a className="brand" href="#/" aria-label="Heruo 博客首页">
            <span className="brand-mark" aria-hidden="true">
              <Braces size={19} />
            </span>
            <span>
              Heruo <b>博客</b>
            </span>
          </a>
          <div className="header-actions">
            <ThemePicker />
            <a className={"admin-link" + (adminPage ? " selected" : "")} href="#/admin">
              {auth ? "文章管理" : "登录"}
              <ArrowUpRight size={15} />
            </a>
            {!auth && authReady && (
              <a className="register-link" href="#/register">
                注册
              </a>
            )}
          </div>
        </div>
      </header>
      <main>
        {sessionError && (
          <div className="session-banner" role="status">
            {sessionError}
            <button onClick={() => void restoreSession()}>重试连接</button>
          </div>
        )}
        {adminPage ? (
          !authReady ? (
            loader
          ) : !auth ? (
            <section className="login-wrap">
              <form className="login-form" onSubmit={login}>
                <h1>{registerPage ? "注册" : "登录"}</h1>
                <label htmlFor="username">{registerPage ? "用户名" : "用户名 / ID"}</label>
                <input
                  id="username"
                  autoComplete="username"
                  placeholder={registerPage ? "字母开头，3–24 位" : "用户名或 ID"}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  maxLength={24}
                  pattern={registerPage ? "[A-Za-z][A-Za-z0-9_]{2,23}" : undefined}
                />
                <label htmlFor="password">密码</label>
                <input
                  id="password"
                  type="password"
                  autoComplete={registerPage ? "new-password" : "current-password"}
                  placeholder={registerPage ? "至少 8 位" : "密码"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={registerPage ? 8 : 1}
                  maxLength={200}
                />
                {registerPage && (
                  <>
                    <label htmlFor="password-again">确认密码</label>
                    <input
                      id="password-again"
                      type="password"
                      autoComplete="new-password"
                      placeholder="确认密码"
                      value={passwordAgain}
                      onChange={(e) => setPasswordAgain(e.target.value)}
                      required
                      minLength={8}
                      maxLength={200}
                    />
                  </>
                )}
                {loginError && (
                  <p className="field-error" role="alert">
                    {loginError}
                  </p>
                )}
                <button className="button primary full" type="submit" disabled={busy}>
                  {busy ? <Loader2 size={18} className="spin" /> : registerPage ? "注册" : "登录"}
                </button>
                <div className="auth-links">
                  <a href={registerPage ? "#/admin" : "#/register"}>{registerPage ? "登录" : "注册"}</a>
                  <a href="#/">返回</a>
                </div>
              </form>
            </section>
          ) : (
            <section className="workspace">
              <aside className="workspace-sidebar">
                <div className="account-summary">
                  <strong>{user?.display_name}</strong>
                </div>
                <button
                  className={panel === "posts" ? "sidebar-item active" : "sidebar-item"}
                  onClick={() => setPanel("posts")}
                >
                  <FileText size={18} />
                  文章管理
                </button>
                <button className={panel === "editor" ? "sidebar-item active" : "sidebar-item"} onClick={newPost}>
                  <PenLine size={18} />
                  写文章
                </button>
                <div className="sidebar-bottom">
                  <button className="sidebar-item" onClick={() => void logout()}>
                    <LogOut size={17} />
                    退出
                  </button>
                </div>
              </aside>
              <div className="workspace-content">
                {adminError && (
                  <div className="error-banner" role="alert">
                    {adminError}
                    <button onClick={() => void loadAdmin()}>重试</button>
                  </div>
                )}
                {panel === "posts" && (
                  <>
                    <div className="workspace-heading">
                      <div>
                        <h1>文章管理</h1>
                      </div>
                      <button className="button primary" onClick={newPost}>
                        <Plus size={17} />
                        新建文章
                      </button>
                    </div>
                    <div className="management-summary">
                      <span>{allPosts.length} 篇文章</span>
                      <span>
                        <span className="status-dot" />
                        {allPosts.filter((p) => p.status === "published").length} 已发布
                      </span>
                      <span>{allPosts.filter((p) => p.status === "draft").length} 草稿</span>
                    </div>
                    {adminLoading ? (
                      loader
                    ) : allPosts.length ? (
                      <div className="management-list">
                        {allPosts.map((p) => (
                          <div className="manage-row" key={p.id}>
                            <span className="manage-icon">
                              <FileText size={20} />
                            </span>
                            <div>
                              <button className="text-button manage-title" onClick={() => editPost(p)}>
                                {p.title}
                              </button>
                              <p>
                                <span>{p.author_name}</span>
                                <span>·</span>
                                {date(p.created_at)}
                                <span>·</span>
                                {p.category}
                              </p>
                            </div>
                            <span className={`post-status ${p.status}`}>
                              {p.status === "published" ? "已发布" : "草稿"}
                            </span>
                            {canPosts && p.status === "published" && (
                              <button
                                className={"feature-button " + (p.featured ? "active" : "")}
                                disabled={busy}
                                onClick={() => void featurePost(p)}
                              >
                                {p.featured ? "取消推荐" : "推荐"}
                              </button>
                            )}
                            <button className="icon-button" aria-label="编辑文章" onClick={() => editPost(p)}>
                              <PenLine size={16} />
                            </button>
                            <button
                              className="icon-button"
                              aria-label="导出文章"
                              onClick={() => exportMarkdown(p)}
                            >
                              <Download size={16} />
                            </button>
                            <button
                              className="icon-button delete-button"
                              aria-label="删除文章"
                              onClick={() => deletePost(p)}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="empty-state">
                        <BookOpen size={30} />
                        <h3>暂无文章</h3>
                        <button className="button primary" onClick={newPost}>
                          新建文章
                          <ArrowRight size={16} />
                        </button>
                      </div>
                    )}
                  </>
                )}
                {panel === "editor" && (
                  <>
                    <div className="workspace-heading editor-heading">
                      <div>
                        <h1>{draft.id ? "编辑文章" : "写文章"}</h1>
                      </div>
                      <div className="editor-actions">
                        <button
                          className="button secondary"
                          disabled={busy}
                          onClick={() => void savePost("draft")}
                        >
                          保存草稿
                        </button>
                        <button
                          className="button primary"
                          disabled={busy}
                          onClick={() => void savePost("published")}
                        >
                          {busy ? (
                            <Loader2 size={16} className="spin" />
                          ) : (
                            <>
                              <ArrowUpRight size={16} />
                              {draft.status === "published" ? "更新" : "发布"}
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    <fieldset className="editor-card" disabled={busy}>
                      <input
                        className="title-input"
                        aria-label="文章标题"
                        placeholder="文章标题"
                        value={draft.title}
                        onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                        maxLength={150}
                      />
                      <div className="editor-meta">
                        <label>
                          分类
                          <input
                            value={draft.category}
                            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                            placeholder="随笔"
                            maxLength={30}
                          />
                        </label>
                        <label>
                          标签
                          <input
                            value={draft.tagsText}
                            onChange={(e) => setDraft({ ...draft, tagsText: e.target.value })}
                            placeholder="标签（逗号分隔）"
                          />
                        </label>
                      </div>
                      {canPosts && (
                        <label className="feature-check">
                          <input
                            type="checkbox"
                            checked={draft.featured}
                            onChange={(e) => setDraft({ ...draft, featured: e.target.checked })}
                          />
                          推荐文章
                        </label>
                      )}
                      <label className="excerpt-label">
                        摘要
                        <textarea
                          value={draft.excerpt}
                          onChange={(e) => setDraft({ ...draft, excerpt: e.target.value })}
                          placeholder="摘要（选填）"
                          maxLength={400}
                          rows={2}
                        />
                      </label>
                      <div className="editor-toolbar">
                        <span>正文</span>
                        <div className="editor-tools">
                          <button className="text-button" onClick={() => fileRef.current?.click()}>
                            <Upload size={14} />
                            导入
                          </button>
                          <input
                            ref={fileRef}
                            type="file"
                            accept=".md,.markdown,.txt,text/markdown,text/plain"
                            hidden
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              e.target.value = "";
                              if (!f) return;
                              try {
                                const text = await f.text();
                                if (text.length > 150000) {
                                  setToast("正文不能超过 150000 字符");
                                  return;
                                }
                                setDraft((d) => ({
                                  ...d,
                                  content: text,
                                  title:
                                    d.title ||
                                    (text.match(/^#\s+(.+)$/m)?.[1] || f.name.replace(/\.[^.]+$/, "")).slice(
                                      0,
                                      150,
                                    ),
                                }));
                              } catch (error) {
                                notifyError(error);
                              }
                            }}
                          />
                          <div className="segmented compact">
                            {[
                              ["write", "编辑"],
                              ["split", "分屏"],
                              ["preview", "预览"],
                            ].map(([v, l]) => (
                              <button key={v} className={view === v ? "active" : ""} onClick={() => setView(v)}>
                                {l}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      <div className={`editor-body ${view}`}>
                        {view !== "preview" && (
                          <textarea
                            className="markdown-input"
                            aria-label="正文"
                            spellCheck={false}
                            placeholder="正文"
                            value={draft.content}
                            onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                            maxLength={150000}
                            onKeyDown={(e) => {
                              if (e.key === "Tab") {
                                e.preventDefault();
                                const el = e.currentTarget;
                                const s = el.selectionStart,
                                  end = el.selectionEnd;
                                const next = draft.content.slice(0, s) + "    " + draft.content.slice(end);
                                if (next.length > 150000) return;
                                setDraft({ ...draft, content: next });
                                requestAnimationFrame(() => {
                                  el.selectionStart = el.selectionEnd = s + 4;
                                });
                              }
                            }}
                          />
                        )}
                        {view !== "write" && (
                          <div className="markdown-preview">
                            <span className="preview-label">
                              <Eye size={12} />
                              预览
                            </span>
                            {draft.content ? (
                              <Suspense fallback={loader}>
                                <Markdown content={draft.content} />
                              </Suspense>
                            ) : (
                              <p className="preview-empty">暂无内容</p>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="editor-footer">
                        <span>{draft.content.length.toLocaleString()} 字符</span>
                        <span>{draft.id ? (draft.status === "published" ? "已发布" : "草稿") : "未保存"}</span>
                      </div>
                    </fieldset>
                  </>
                )}
              </div>
            </section>
          )
        ) : postPage ? (
          <section className="reading-page">
            <a href="#/" className="back-link">
              <ArrowLeft size={15} />
              返回
            </a>
            {postLoading ? (
              loader
            ) : postError ? (
              <div className="empty-state">
                <h2>无法打开文章</h2>
                <p>{postError}</p>
                <button className="button secondary" onClick={() => setPostRetry((n) => n + 1)}>
                  重试
                </button>
              </div>
            ) : (
              post &&
              post.id === postId && (
                <Suspense fallback={loader}>
                  <ArticleReader key={post.id} revision={post.title + post.content}>
                    <article>
                      <div className="article-kicker">
                        <span className="category-label">{post.category}</span>
                        <span>{date(post.created_at, true)}</span>
                        <span>{reading(post.content)} 分钟阅读</span>
                        {post.status === "draft" && <span className="post-status draft">草稿</span>}
                      </div>
                      <h1>{post.title}</h1>
                      {post.excerpt && <p className="article-excerpt">{post.excerpt}</p>}
                      <div className="article-author">
                        <span className="avatar" aria-hidden="true">
                          {post.author_name.slice(0, 1)}
                        </span>
                        <strong>{post.author_name}</strong>
                        {auth && (canPosts || user?.id === post.author_id) && (
                          <button className="button secondary" onClick={() => editPost(post)}>
                            <PenLine size={14} />
                            编辑文章
                          </button>
                        )}
                      </div>
                      {canPosts && post.status === "published" && (
                        <button
                          className={"feature-button " + (post.featured ? "active" : "")}
                          disabled={busy}
                          onClick={() => void featurePost(post)}
                        >
                          {post.featured ? "取消推荐" : "推荐文章"}
                        </button>
                      )}
                      <Markdown content={post.content} />
                      <div className="article-bottom">
                        <div className="tags">
                          {post.tags.map((t) => (
                            <span key={t}>#{t}</span>
                          ))}
                        </div>
                        <button className="text-button" onClick={() => exportMarkdown(post)}>
                          <Download size={14} />
                          导出
                        </button>
                      </div>
                      <div className="article-end">
                        <a href="#/">
                          文章列表
                          <ArrowRight size={14} />
                        </a>
                      </div>
                    </article>
                  </ArticleReader>
                </Suspense>
              )
            )}
          </section>
        ) : path !== "/" ? (
          <section className="empty-state">
            <h1>找不到页面</h1>
            <a className="button secondary" href="#/">
              返回文章
            </a>
          </section>
        ) : (
          <div className="public-content">
            <section className="articles-section" aria-labelledby="articles-title">
              <div className="section-header">
                <h1 id="articles-title">文章</h1>
                <div className="blog-list-actions">
                  <label className="search-box">
                    <Search size={17} />
                    <input
                      type="search"
                      aria-label="搜索文章"
                      placeholder="搜索文章"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  {auth && (
                    <button className="button primary" onClick={newPost}>
                      <PenLine size={16} />
                      写文章
                    </button>
                  )}
                </div>
              </div>
              <div className="feed-tabs">
                {[
                  ["all", "全部文章"],
                  ["featured", "推荐"],
                ].map(([value, label]) => (
                  <button
                    key={value}
                    aria-pressed={feed === value}
                    className={feed === value ? "active" : ""}
                    onClick={() => {
                      setFeed(value);
                      setCategory("全部");
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {categories.length > 1 && (
                <div className="category-tabs" aria-label="文章分类">
                  {categories.map((name) => (
                    <button
                      key={name}
                      aria-pressed={category === name}
                      className={category === name ? "active" : ""}
                      onClick={() => setCategory(name)}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
              {loading ? (
                loader
              ) : loadError ? (
                <div className="empty-state" role="alert">
                  <p>{loadError}</p>
                  <button className="button secondary" onClick={() => void loadPosts()}>
                    重试
                  </button>
                </div>
              ) : visiblePosts.length ? (
                <div className="post-list">
                  {visiblePosts.map((item) => (
                    <PostCard post={item} linkAuthor={false} key={item.id} />
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <BookOpen size={29} />
                  <h3>
                    {needle || feedPosts.length ? "未找到文章" : feed === "featured" ? "暂无推荐文章" : "暂无文章"}
                  </h3>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
      <footer className="footer">
        <span>© {new Date().getFullYear()} Heruo</span>
      </footer>
      {toast && (
        <div className="toast" role="status">
          {toast}
          <button className="icon-button" onClick={() => setToast("")} aria-label="关闭提示">
            <X size={15} />
          </button>
        </div>
      )}
      {confirm && (
        <div className="modal-backdrop" onClick={() => !busy && setConfirm(null)}>
          <div
            className="confirm-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-label"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="delete-modal-icon">
              <Trash2 size={25} />
            </span>
            <h2 id="confirm-label">{confirm.label}</h2>
            <div>
              <button className="button secondary" autoFocus disabled={busy} onClick={() => setConfirm(null)}>
                取消
              </button>
              <button
                className="button danger"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await confirm.action();
                    setConfirm(null);
                  } catch (e) {
                    notifyError(e);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {busy ? <Loader2 size={16} className="spin" /> : "确认删除"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
