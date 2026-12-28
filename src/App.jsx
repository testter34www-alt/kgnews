import { useState, useEffect, useCallback, useRef } from "react";
import { ArrowDownToLine, Wifi, WifiOff, Moon, Sun, RefreshCw, Bookmark, X, Search, Home, Save, Lock, Eye, EyeOff, KeyRound, Newspaper } from "lucide-react";
import { validateKey, generateKey } from "./utils/keyGenerator";

const CATEGORIES = [
  { key: "all", label: "အားလုံး" },
  { key: "local", label: "ပြည်တွင်း" },
  { key: "intl", label: "နိုင်ငံတကာ" },
  { key: "business", label: "စီးပွားရေး" },
  { key: "tech", label: "နည်းပညာ" },
];

const SOURCE_COLORS = {};

function categorize(title, desc) {
  const t = title + " " + desc;
  if (/နည်းပညာ|ဖုန်း|ကွန်ပျူတာ|ဒစ်ဂျစ်တယ်|အက်ပ်/.test(t)) return "tech";
  if (/စီးပွား|Trade|Economy|ရင်းနှီး|ငွေ/.test(t)) return "business";
  if (/နိုင်ငံတကာ|ကမ္ဘာ|World|International/.test(t)) return "intl";
  return "local";
}

function loadSaved() {
  try { return JSON.parse(localStorage.getItem("offlineArticles") || "null") || []; }
  catch { return []; }
}

function relTime(d) {
  try {
    const ms = Date.now() - new Date(d).getTime();
    const h = Math.round(ms / 3600000);
    if (h < 1) return "just now";
    if (h < 24) return h + "h ago";
    return Math.round(h / 24) + "d ago";
  } catch { return ""; }
}

export default function App() {
  const [articles, setArticles] = useState(loadSaved());
  const [bookmarkedIds, setBookmarkedIds] = useState(() => new Set(JSON.parse(localStorage.getItem("bookmarkedIds") || "[]")));
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [forcedOffline, setForcedOffline] = useState(false);
  const [lastSync, setLastSync] = useState(localStorage.getItem("lastSync") || "");
  const [reading, setReading] = useState(null);
  const [fontSize, setFontSize] = useState(20);
  const [progress, setProgress] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [dark, setDark] = useState(localStorage.getItem("dark") !== "0");
  const [pullY, setPullY] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [dataBytes, setDataBytes] = useState(0);
  const [bottomTab, setBottomTab] = useState("feed");
  const [unlocked, setUnlocked] = useState(() => !!localStorage.getItem("kg_news_unlocked_key"));
  const [keyInput, setKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [keyError, setKeyError] = useState("");
  const [adminMode, setAdminMode] = useState(false);
  const [showGen, setShowGen] = useState(false);
  const [genDuration, setGenDuration] = useState(30);
  const [genLabel, setGenLabel] = useState("");
  const [genResult, setGenResult] = useState(null);
  const [genHistory, setGenHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem("kg_admin_generated_keys") || "[]"); } catch { return []; }
  });
  const logoTaps = useRef(0);
  const logoTimer = useRef(null);
  const touchStart = useRef(0);
  const readerRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    const on = () => setOffline(false);
    const off = () => setOffline(true);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const pullText = isRefreshing ? "သတင်းအသစ်များ ရှာဖွေနေသည်..." : pullY > 60 ? "လွှတ်လိုက်ပါ..." : "ဆွဲချ၍ သတင်းအသစ်ရယူရန်...";

  return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  useEffect(() => { localStorage.setItem("dark", dark ? "1" : "0"); }, [dark]);

  useEffect(() => {
    const k = localStorage.getItem("kg_news_unlocked_key");
    if (k === "KG-ADMIN-2026") setAdminMode(true);
  }, [unlocked]);

  useEffect(() => {
    if (searchOpen && searchInputRef.current) searchInputRef.current.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (!localStorage.getItem("offlineArticles")) localStorage.setItem("offlineArticles", JSON.stringify([]));
    setDataBytes((localStorage.getItem("offlineArticles") || "").length);
  }, []);

  const fetchWithTimeout = async (url, ms = 8000) => {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
      const r = await fetch(url, { signal: ctrl.signal });
      clearTimeout(t);
      return r;
    } catch { clearTimeout(t); throw new Error("timeout"); }
  };

  const cleanJina = (text) => {
    if (!text) return "";
    let t = text.replace(/^Title:.*$/gm, "")
      .replace(/^URL Source:.*$/gm, "")
      .replace(/^Published Time:.*$/gm, "")
      .replace(/^Markdown Content:.*$/gm, "");
    t = t.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
    const lines = t.split("\n").map((l) => l.trim()).filter((l) => {
      if (!l) return false;
      if (l.startsWith("*") || l.startsWith("#") || l.startsWith("-")) return false;
      if (/Share|Related|လက်ရှိကြည့်|ပင်မစာမျက်နှာ/.test(l)) return false;
      return l.length > 45;
    });
    return lines.join("\n\n");
  };

  const fetchFullFromLink = async (link) => {
    if (!link) return null;
    try {
      const res = await fetchWithTimeout("https://r.jina.ai/" + link, 12000);
      if (res.ok) {
        const text = await res.text();
        const cleaned = cleanJina(text);
        if (cleaned.length > 80) return cleaned;
      }
    } catch { /* ignore */ }
    return null;
  };

  const fetchRSS = async () => {
    const feeds = [
      "https://burmese.dvb.no/feed",
      "https://feeds.bbci.co.uk/burmese/rss.xml",
      "https://burmese.voanews.com/api/z$pqmetg$q",
    ];
    let all = [];
    let bytes = 0;
    for (const feed of feeds) {
      let items = [];
      try {
        const res = await fetchWithTimeout("https://api.rss2json.com/v1/api.json?rss_url=" + encodeURIComponent(feed), 6000);
        if (res.ok) {
          const txt = await res.text();
          bytes += txt.length;
          const j = JSON.parse(txt);
          if (j.items) items = j.items;
        }
      } catch { /* fallback */ }
      if (!items.length) {
        try {
          const res = await fetchWithTimeout("https://api.codetabs.com/v1/proxy?quest=" + encodeURIComponent(feed), 6000);
          if (res.ok) {
            const txt = await res.text();
            bytes += txt.length;
            const m = txt.match(/<item>[\s\S]*?<\/item>/g) || [];
            items = m.map((x) => ({
              title: (x.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || "",
              description: (x.match(/<description>([\s\S]*?)<\/description>/) || [])[1] || "",
              content: (x.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/) || [])[1] || "",
              link: (x.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || "",
              pubDate: (x.match(/<pubDate>([\s\S]*?)<\/pubDate>/) || [])[1] || "",
            }));
          }
        } catch { /* ignore */ }
      }
      for (const it of items.slice(0, 12)) {
        const title = (it.title || "").replace(/<[^>]+>/g, "").trim();
        const desc = (it.description || it.content || "").replace(/<[^>]+>/g, " ").trim();
        const link = it.link || "";
        let content = desc;
        all.push({
          id: (link || title || Math.random()).toString(),
          title,
          category: categorize(title, desc),
          source: feed.includes("dvb") ? "DVB" : feed.includes("bbc") ? "BBC" : feed.includes("voa") ? "VOA" : "RFA",
          date: (it.pubDate || "").slice(0, 16) || new Date().toISOString().slice(0, 16),
          summary: desc.slice(0, 160),
          content,
          link,
        });
      }
    }
    setDataBytes(bytes);
    return all;
  };

  const downloadAll = useCallback(async () => {
    if (forcedOffline) return;
    setSyncing(true);
    let count = 0;
    const total = articles.length;
    try {
      const updated = [...articles];
      for (let i = 0; i < updated.length; i++) {
        const full = await fetchFullFromLink(updated[i].link);
        if (full) updated[i] = { ...updated[i], content: full };
        count++;
        // progress toast
      }
      setArticles(updated);
      localStorage.setItem("offlineArticles", JSON.stringify(updated));
      setDataBytes((localStorage.getItem("offlineArticles") || "").length);
      alert("သတင်း " + updated.length + " ပုဒ်လုံး Offline ဖတ်ရန် သိမ်းဆည်းပြီးပါပြီ");
    } finally { setSyncing(false); }
  }, [articles, forcedOffline]);

  const sync = useCallback(async () => {
    if (forcedOffline) return;
    setSyncing(true);
    try {
      const fetched = await fetchRSS();
      if (fetched.length) {
        setArticles(fetched);
        localStorage.setItem("offlineArticles", JSON.stringify(fetched));
        const ts = new Date().toLocaleString();
        setLastSync(ts);
        localStorage.setItem("lastSync", ts);
        setDataBytes((localStorage.getItem("offlineArticles") || "").length);
      }
    } finally { setSyncing(false); }
  }, [forcedOffline]);

  useEffect(() => {
    if (articles.length === 0 && !forcedOffline && !offline) sync();
  }, []);

  const effectiveOffline = offline || forcedOffline;

  const openArticle = async (a) => {
    setReading(a);
    setProgress(0);
    if (!a.content || a.content.length < 200) {
      const full = await fetchFullFromLink(a.link);
      if (full) {
        const updated = articles.map((x) => x.id === a.id ? { ...x, content: full } : x);
        setArticles(updated);
        setReading({ ...a, content: full });
        localStorage.setItem("offlineArticles", JSON.stringify(updated));
        setDataBytes((localStorage.getItem("offlineArticles") || "").length);
      }
    }
  };

  const toggleBookmark = (a) => {
    const next = new Set(bookmarkedIds);
    if (next.has(a.id)) next.delete(a.id); else next.add(a.id);
    setBookmarkedIds(next);
    localStorage.setItem("bookmarkedIds", JSON.stringify([...next]));
  };

  const filtered = articles.filter((a) => {
    if (bottomTab === "saved") return bookmarkedIds.has(a.id);
    if (category !== "all" && a.category !== category) return false;
    if (query && !a.title.includes(query) && !a.content.includes(query)) return false;
    return true;
  });

  const onTouchStart = (e) => { touchStart.current = e.touches[0].clientY; };
  const onTouchMove = (e) => {
    const diff = e.touches[0].clientY - touchStart.current;
    if (window.scrollY === 0 && diff > 0) {
      setPullY(Math.min(diff, 90));
      if (diff > 60) setPullText("လွှတ်လိုက်ပါ...");
      else setPullText("ဆွဲချ၍ သတင်းအသစ်ရယူရန်...");
    }
  };
  const onTouchEnd = () => {
    if (pullY > 60) { setPullText("သတင်းအသစ်များ ရှာဖွေနေသည်..."); sync(); }
    setPullY(0);
    setTimeout(() => setPullText(""), 1500);
  };

  const handleScroll = () => {
    if (readerRef.current) {
      const el = readerRef.current;
      const pct = (el.scrollTop / (el.scrollHeight - el.clientHeight)) * 100;
      setProgress(Math.min(100, Math.max(0, pct)));
    }
  };

  const bg = dark ? "#09090B" : "#FAF9F6";
  const card = dark ? "#141416" : "#FFFFFF";
  const text = dark ? "#f3f2ee" : "#1a1a1a";
  const accent = "#E2B96F";
  const glass = dark ? "backdrop-blur-xl bg-[#09090B]/85 border-b border-white/[0.07]" : "backdrop-blur-xl bg-[#FAF9F6]/85 border-b border-black/[0.07]";
  const hairline = dark ? "border-white/[0.07]" : "border-black/[0.07]";

  // Lock screen
  if (!unlocked) {
    const pullText = isRefreshing ? "သတင်းအသစ်များ ရှာဖွေနေသည်..." : pullY > 60 ? "လွှတ်လိုက်ပါ..." : "ဆွဲချ၍ သတင်းအသစ်ရယူရန်...";

  return (
      <div style={{ background: bg, color: text }} className="fixed inset-0 z-50 overflow-hidden flex items-center justify-center p-4">
        <div className="absolute top-4 right-4">
          <button onClick={() => setDark((d) => !d)} className="p-2">{dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}</button>
        </div>
        <div className="w-full max-w-sm rounded-2xl p-6 space-y-4 text-center" style={{ background: card }}>
          <div className="w-14 h-14 mx-auto rounded-xl flex items-center justify-center font-extrabold text-xl" style={{ background: accent, color: "#09090B" }}>KG</div>
          <h1 className="text-xl font-bold">KG News</h1>
          <p className="text-sm text-zinc-500">ဆက်လက်အသုံးပြုရန် Access Key ထည့်သွင်းပါ</p>
          <div className="relative">
            <input type={showKey ? "text" : "password"} value={keyInput} onChange={(e) => setKeyInput(e.target.value)} placeholder="Access Key ရိုက်ထည့်ပါ..." className="w-full p-3 pr-10 rounded-xl text-sm" style={{ background: dark ? "#1a1a1d" : "#e5e5e0", color: text }} onKeyDown={(e) => { if (e.key === "Enter") {
              const r = validateKey(keyInput);
              if (r.valid) { localStorage.setItem("kg_news_unlocked_key", keyInput.trim().toUpperCase()); localStorage.setItem("kg_news_unlocked_at", new Date().toISOString()); if (keyInput.trim().toUpperCase() === "KG-ADMIN-2026") setAdminMode(true); setUnlocked(true); setKeyError(""); }
              else setKeyError("Key မှားယွင်းနေပါသည် သို့မဟုတ် သက်တမ်းကုန်ဆုံးသွားပါပြီ");
            } }} />
            <button onClick={() => setShowKey((s) => !s)} className="absolute right-3 top-1/2 -translate-y-1/2">
              {showKey ? <EyeOff className="w-4 h-4 text-gray-400" /> : <Eye className="w-4 h-4 text-gray-400" />}
            </button>
          </div>
          {keyError && <p className="text-xs text-red-500">{keyError}</p>}
          <button onClick={() => {
            const r = validateKey(keyInput);
            if (r.valid) { localStorage.setItem("kg_news_unlocked_key", keyInput.trim().toUpperCase()); localStorage.setItem("kg_news_unlocked_at", new Date().toISOString()); if (keyInput.trim().toUpperCase() === "KG-ADMIN-2026") setAdminMode(true); setUnlocked(true); setKeyError(""); }
            else setKeyError("Key မှားယွင်းနေပါသည် သို့မဟုတ် သက်တမ်းကုန်ဆုံးသွားပါပြီ");
          }} className="w-full py-3 rounded-xl font-semibold" style={{ background: accent, color: "#09090B" }}>
            အတည်ပြုမည် (Unlock)
          </button>
        </div>
      </div>
    );
  }

  if (reading) {
    const paragraphs = (reading.content || "").split(/\n\n+/).filter(Boolean);
    // dedup title
    let paras = paragraphs;
    if (paras.length && paras[0].trim() === (reading.title || "").trim()) paras = paras.slice(1);
    // split long single-newline
    const final = [];
    for (const p of paras) {
      if (p.includes("\n") && !p.includes("\n\n")) {
        const lines = p.split("\n").map((l) => l.trim()).filter(Boolean);
        let buf = "";
        for (const l of lines) {
          if (buf && buf.length > 60 && (buf.endsWith("။") || buf.endsWith("”"))) {
            final.push(buf); buf = l;
          } else {
            buf = buf ? buf + " " + l : l;
          }
        }
        if (buf) final.push(buf);
      } else {
        final.push(p);
      }
    }
    const readMin = Math.max(1, Math.round((reading.content || "").length / 800));
    const isSaved = bookmarkedIds.has(reading.id);
    const pullText = isRefreshing ? "သတင်းအသစ်များ ရှာဖွေနေသည်..." : pullY > 60 ? "လွှတ်လိုက်ပါ..." : "ဆွဲချ၍ သတင်းအသစ်ရယူရန်...";

  return (
      <div ref={readerRef} onScroll={handleScroll} style={{ background: bg, color: text, minHeight: "100vh", overflowY: "auto" }} className="p-4 pb-20">
        <div className="fixed top-0 left-0 h-0.5 z-50" style={{ width: progress + "%", background: accent }}></div>
        <div className={"sticky top-0 z-40 flex items-center justify-between py-2 mb-3 " + glass}>
          <button onClick={() => setReading(null)} className="text-sm" style={{ color: accent }}>← နောက်သို့</button>
          <div className="flex items-center gap-2">
            <button onClick={() => toggleBookmark(reading)} className="p-1">
              <Bookmark className={"w-4 h-4 " + (isSaved ? "fill-amber-400 text-amber-400" : "text-zinc-500")} strokeWidth={1.75} />
            </button>
            <button onClick={() => setFontSize((f) => Math.max(16, f - 2))} className="px-2 py-1 border rounded text-xs">A-</button>
            <button onClick={() => setFontSize(20)} className="px-2 py-1 border rounded text-xs">A</button>
            <button onClick={() => setFontSize((f) => Math.min(28, f + 2))} className="px-2 py-1 border rounded text-xs">A+</button>
          </div>
        </div>
        <h1 className="font-bold mb-2" style={{ fontSize: fontSize + 4 }}>{reading.title}</h1>
        <div className="text-xs text-zinc-500 mb-3 pb-3 border-b" style={{ borderColor: "rgba(255,255,255,0.07)" }}>{reading.source} · {relTime(reading.date)} · ~{readMin} min read</div>
        <div className="space-y-5" style={{ fontSize, lineHeight: 1.95 }}>
          {final.map((p, i) => <p key={i} className="mb-5">{p}</p>)}
        </div>
        {reading.link && (
          <a href={reading.link} target="_blank" rel="noopener noreferrer" className="inline-block mt-6 px-4 py-2 rounded text-sm" style={{ background: accent, color: "#09090B" }}>
            မူရင်းဝဘ်ဆိုက်တွင် ဖတ်ရန်
          </a>
        )}
      </div>
    );
  }

  const pullText = isRefreshing ? "သတင်းအသစ်များ ရှာဖွေနေသည်..." : pullY > 60 ? "လွှတ်လိုက်ပါ..." : "ဆွဲချ၍ သတင်းအသစ်ရယူရန်...";

  return (
    <div style={{ background: bg, color: text, minHeight: "100vh" }} className="pb-16">
      {pullY > 0 && <div className="text-center text-xs py-1" style={{ height: pullY }}>{pullText}</div>}
      <header className={"sticky top-0 z-40 " + glass}>
        <div className="flex items-center justify-between h-14 px-4">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg flex items-center justify-center font-extrabold text-xs" style={{ background: accent, color: "#09090B" }}>KG</div>
            <span className="font-semibold tracking-tight text-[17px] whitespace-nowrap">KG News</span>
            <span className={"w-1.5 h-1.5 rounded-full " + (effectiveOffline ? "bg-amber-500" : "bg-emerald-500")}></span>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setSearchOpen((s) => !s)} className="p-2" aria-label="search">
              <Search className="w-5 h-5" strokeWidth={1.75} />
            </button>
            <button onClick={downloadAll} disabled={syncing} className="p-2 relative" aria-label="sync">
              {syncing ? <RefreshCw className="w-5 h-5 animate-spin" strokeWidth={1.75} /> : <ArrowDownToLine className="w-5 h-5" strokeWidth={1.75} />}
              {articles.length > 0 && <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full" style={{ background: accent }}></span>}
            </button>
            <button onClick={() => { if (adminMode) setShowGen(true); else { localStorage.removeItem("kg_news_unlocked_key"); setUnlocked(false); } }} className="p-2" aria-label="key">
              <KeyRound className="w-5 h-5" strokeWidth={1.75} />
            </button>
            <button onClick={() => setDark((d) => !d)} className="p-2" aria-label="theme">
              {dark ? <Sun className="w-5 h-5" strokeWidth={1.75} /> : <Moon className="w-5 h-5" strokeWidth={1.75} />}
            </button>
          </div>
        </div>
        {searchOpen && (
          <div className="px-4 pb-2 flex items-center gap-2">
            <div className="flex-1 relative">
              <input ref={searchInputRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="သတင်း ရှာဖွေရန်..." className="w-full p-2 pl-3 pr-8 rounded-lg text-sm" style={{ background: dark ? "#1a1a18" : "#eee", color: text }} />
              {query && <button onClick={() => setQuery("")} className="absolute right-2 top-1/2 -translate-y-1/2"><X className="w-4 h-4 text-gray-400" strokeWidth={1.75} /></button>}
            </div>
            <button onClick={() => setSearchOpen(false)} className="text-xs" style={{ color: accent }}>Close</button>
          </div>
        )}
        <div className="flex gap-6 overflow-x-auto no-scrollbar px-4 pb-2 whitespace-nowrap border-b" style={{ borderColor: dark ? "rgba(255,255,255,0.07)" : "rgba(0,0,0,0.07)" }}>
          {CATEGORIES.map((c) => (
            <button key={c.key} onClick={() => setCategory(c.key)} className="pb-1.5 text-xs font-medium transition-all relative" style={{ color: category === c.key ? (dark ? "#fff" : "#000") : (dark ? "#71717a" : "#a1a1aa") }}>
              {c.label}
              {category === c.key && <span className="absolute bottom-0 left-0 right-0 h-0.5" style={{ background: accent }}></span>}
            </button>
          ))}
        </div>
      </header>
      <div className={"divide-y " + (dark ? "divide-white/[0.07]" : "divide-black/[0.07]")} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
        {filtered.map((a, idx) => {
          const isSaved = bookmarkedIds.has(a.id);
          const isTop = idx === 0 && category === "all" && !query && bottomTab !== "saved";
          const pullText = isRefreshing ? "သတင်းအသစ်များ ရှာဖွေနေသည်..." : pullY > 60 ? "လွှတ်လိုက်ပါ..." : "ဆွဲချ၍ သတင်းအသစ်ရယူရန်...";

  return (
            <article key={a.id} className="px-4 py-4 cursor-pointer transition-all active:opacity-70" onClick={() => openArticle(a)}>
              {isTop && <div className="text-[10px] font-semibold uppercase tracking-wider mb-1" style={{ color: accent }}>ထိပ်တန်းသတင်း • {a.source}</div>}
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11.5px] font-medium text-zinc-500">{a.source} · {relTime(a.date)} · ~2 min</span>
                <div className="flex items-center gap-2">
                  {a.content && a.content.length > 200 && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>}
                  <button onClick={(e) => { e.stopPropagation(); toggleBookmark(a); }}>
                    <Bookmark className={"w-4 h-4 " + (isSaved ? "fill-amber-400 text-amber-400" : "text-zinc-600")} strokeWidth={1.75} />
                  </button>
                </div>
              </div>
              <h2 className={"font-semibold leading-[1.5] line-clamp-2 " + (isTop ? "text-[19px] text-zinc-100" : "text-[16.5px] text-zinc-100")}>{a.title}</h2>
              <p className="text-[13.5px] text-zinc-400 leading-[1.6] line-clamp-2 mt-1.5">{a.summary}</p>
            </article>
          );
        })}
        {filtered.length === 0 && <p className="text-center text-zinc-500 py-8">သတင်း မရှိပါ</p>}
      </div>

      {/* Key Generator Modal */}
      {showGen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: "rgba(0,0,0,0.6)" }}>
          <div className="w-full max-w-md rounded-2xl p-4 space-y-3" style={{ background: card, color: text }}>
            <div className="flex items-center justify-between">
              <h2 className="font-bold">Key ထုတ်ရန်</h2>
              <button onClick={() => setShowGen(false)}><X className="w-4 h-4" /></button>
            </div>
            <div className="flex gap-2 flex-wrap">
              {[{d:7,l:"7 ရက်"},{d:30,l:"1 လ"},{d:90,l:"3 လ"},{d:365,l:"1 နှစ်"},{d:"lifetime",l:"Lifetime"}].map((o) => (
                <button key={o.d} onClick={() => setGenDuration(o.d)} className="px-2 py-1 rounded-full text-xs" style={{ background: genDuration === o.d ? accent : (dark ? "#1a1a1d" : "#e5e5e0"), color: genDuration === o.d ? "#09090B" : text }}>{o.l}</button>
              ))}
            </div>
            <input value={genLabel} onChange={(e) => setGenLabel(e.target.value)} placeholder="User note (optional)" className="w-full p-2 rounded text-sm" style={{ background: dark ? "#1a1a1d" : "#e5e5e0", color: text }} />
            <button onClick={() => {
              const k = generateKey(genDuration);
              setGenResult(k);
              const entry = { key: k, label: genLabel, created: new Date().toISOString() };
              const next = [entry, ...genHistory];
              setGenHistory(next);
              localStorage.setItem("kg_admin_generated_keys", JSON.stringify(next));
            }} className="w-full py-2 rounded font-semibold" style={{ background: accent, color: "#09090B" }}>
              Key အသစ်ထုတ်မည်
            </button>
            {genResult && (
              <div className="p-3 rounded" style={{ background: dark ? "#1a1a1d" : "#e5e5e0" }}>
                <div className="font-mono text-lg text-center">{genResult}</div>
                <button onClick={() => { navigator.clipboard.writeText(genResult); alert("ကူးယူပြီးပါပြီ"); }} className="mt-2 w-full py-1 rounded text-xs" style={{ background: accent, color: "#09090B" }}>Copy Key</button>
              </div>
            )}
            <div className="max-h-40 overflow-y-auto space-y-1">
              {genHistory.map((h, i) => (
                <div key={i} className="flex items-center justify-between text-xs p-2 rounded" style={{ background: dark ? "#1a1a1d" : "#e5e5e0" }}>
                  <span className="font-mono truncate">{h.key}</span>
                  <div className="flex gap-1">
                    <button onClick={() => { navigator.clipboard.writeText(h.key); }}>Copy</button>
                    <button onClick={() => {
                      const next = genHistory.filter((_, j) => j !== i);
                      setGenHistory(next);
                      localStorage.setItem("kg_admin_generated_keys", JSON.stringify(next));
                    }}>Del</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bottom Nav */}
      <nav className={"fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around h-14 border-t " + (dark ? "bg-[#09090B]/90 backdrop-blur-xl border-white/[0.07]" : "bg-[#FAF9F6]/90 backdrop-blur-xl border-black/[0.07]")}>
        <button onClick={() => { setBottomTab("feed"); setCategory("all"); }} className="flex flex-col items-center gap-0.5 text-[11px]" style={{ color: bottomTab === "feed" ? accent : (dark ? "#71717a" : "#a1a1aa") }}>
          <Newspaper className="w-5 h-5" strokeWidth={1.75} />
          <span>သတင်းများ</span>
        </button>
        <button onClick={() => { setBottomTab("saved"); setCategory("all"); }} className="flex flex-col items-center gap-0.5 text-[11px]" style={{ color: bottomTab === "saved" ? accent : (dark ? "#71717a" : "#a1a1aa") }}>
          <Bookmark className="w-5 h-5" strokeWidth={1.75} />
          <span>သိမ်းထားသော ({bookmarkedIds.size})</span>
        </button>
        <button onClick={() => setForcedOffline((v) => !v)} className="flex flex-col items-center gap-0.5 text-[11px]" style={{ color: dark ? "#71717a" : "#a1a1aa" }}>
          {effectiveOffline ? <WifiOff className="w-5 h-5" strokeWidth={1.75} /> : <Wifi className="w-5 h-5" strokeWidth={1.75} />}
          <span>Data: {(dataBytes / 1024).toFixed(2)} KB</span>
        </button>
      </nav>
    </div>
  );
}
