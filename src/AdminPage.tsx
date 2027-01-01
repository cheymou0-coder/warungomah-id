import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Check,
  Clock,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  ShoppingBag,
  Utensils,
} from "lucide-react";
import {
  formatRupiah,
  formatWaLocal,
  isSupabaseConfigured,
  paymentMethodLabel,
  supabase,
  type MenuRow,
  type OrderStatus,
  type ServerOrder,
} from "./lib/supabase";

const ADMIN_SESSION_KEY = "warungomah_admin_session_pw";
const ORDER_STATUSES: OrderStatus[] = [
  "Menunggu Konfirmasi",
  "Diproses",
  "Selesai",
  "Dibatalkan",
];

function formatOrderTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function statusBadgeClass(status: OrderStatus) {
  if (status === "Menunggu Konfirmasi")
    return "border-amber-300 bg-amber-50 text-amber-900";
  if (status === "Diproses") return "border-sky-300 bg-sky-50 text-sky-900";
  if (status === "Selesai")
    return "border-emerald-300 bg-emerald-50 text-emerald-900";
  return "border-stone-300 bg-stone-100 text-stone-600";
}

function playNewOrderChime(audioCtxRef: { current: AudioContext | null }) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = [659.25, 880, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.14 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.38);
    });
  } catch {
    // Abaikan jika browser memblokir audio otomatis
  }
}

export function AdminPage() {
  const [passwordInput, setPasswordInput] = useState("");
  const [authPassword, setAuthPassword] = useState<string>(() => {
    try {
      return window.sessionStorage.getItem(ADMIN_SESSION_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [tab, setTab] = useState<"orders" | "menus">("orders");
  const [todayOnly, setTodayOnly] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [orders, setOrders] = useState<ServerOrder[]>([]);
  const [todayRevenue, setTodayRevenue] = useState(0);
  const [menus, setMenus] = useState<MenuRow[]>([]);
  const [menuQuery, setMenuQuery] = useState("");
  const [totalMejaInput, setTotalMejaInput] = useState("20");
  const [savingMeja, setSavingMeja] = useState(false);
  const [mejaSaved, setMejaSaved] = useState(false);

  const [loadingOrders, setLoadingOrders] = useState(false);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [updatingMenuId, setUpdatingMenuId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [newOrderIds, setNewOrderIds] = useState<string[]>([]);
  const [lastRefreshLabel, setLastRefreshLabel] = useState("");

  const seenOrderIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const handleLogout = useCallback(() => {
    setAuthPassword("");
    setOrders([]);
    setMenus([]);
    setNewOrderIds([]);
    initializedRef.current = false;
    seenOrderIdsRef.current = new Set();
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Abaikan
    }
  }, []);

  const fetchOrders = useCallback(
    async (pw: string, filterToday: boolean, checkForNew: boolean) => {
      if (!supabase || !pw) return;
      setLoadingOrders(true);
      const { data, error } = await supabase.rpc("admin_list_orders", {
        p_password: pw,
        p_today_only: filterToday,
      });
      setLoadingOrders(false);

      if (error) {
        if (error.message.toLowerCase().includes("password")) {
          setLoginError("Sesi berakhir atau password telah berubah.");
          handleLogout();
        } else {
          setErrorMsg(error.message);
        }
        return;
      }

      const payload = data as {
        orders?: ServerOrder[];
        today_revenue?: number;
        total_meja?: number;
      };
      const nextOrders = Array.isArray(payload?.orders) ? payload.orders : [];
      setOrders(nextOrders);
      setTodayRevenue(Number(payload?.today_revenue ?? 0));
      if (
        typeof payload?.total_meja === "number" &&
        !savingMeja &&
        document.activeElement?.id !== "admin-total-meja-input"
      ) {
        setTotalMejaInput(String(payload.total_meja));
      }
      setErrorMsg("");
      setLastRefreshLabel(
        new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }).format(new Date()),
      );

      if (checkForNew && initializedRef.current) {
        const freshlyArrived = nextOrders
          .map((o) => o.id)
          .filter((id) => !seenOrderIdsRef.current.has(id));
        if (freshlyArrived.length > 0) {
          setNewOrderIds((prev) =>
            Array.from(new Set([...freshlyArrived, ...prev])),
          );
          if (soundEnabled) {
            playNewOrderChime(audioCtxRef);
          }
        }
      }

      nextOrders.forEach((o) => seenOrderIdsRef.current.add(o.id));
      initializedRef.current = true;
    },
    [handleLogout, savingMeja, soundEnabled],
  );

  const fetchMenus = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase
      .from("menus")
      .select("*")
      .order("sort_order", { ascending: true });
    if (!error && Array.isArray(data)) {
      setMenus(data as MenuRow[]);
    }
  }, []);

  useEffect(() => {
    document.title = "Panel Admin — WARUNGOMAH.ID";
  }, []);

  useEffect(() => {
    if (!authPassword || !supabase) return;
    void fetchOrders(authPassword, todayOnly, false);
    void fetchMenus();

    const interval = window.setInterval(() => {
      void fetchOrders(authPassword, todayOnly, true);
    }, 5000);

    return () => window.clearInterval(interval);
  }, [authPassword, todayOnly, fetchOrders, fetchMenus]);

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const trimmed = passwordInput.trim();
    if (!trimmed) {
      setLoginError("Masukkan password admin terlebih dulu.");
      return;
    }

    // Unlock audio context saat klik Login (gesture pengguna)
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        audioCtxRef.current = new AudioCtx();
        void audioCtxRef.current.resume();
      }
    } catch {
      // Abaikan
    }

    setLoggingIn(true);
    setLoginError("");
    const { data, error } = await supabase.rpc("admin_verify_login", {
      p_password: trimmed,
    });
    setLoggingIn(false);

    if (error) {
      setLoginError(`Gagal menghubungi database: ${error.message}`);
      return;
    }
    if (data !== true) {
      setLoginError("Password admin salah.");
      return;
    }

    setAuthPassword(trimmed);
    setPasswordInput("");
    try {
      window.sessionStorage.setItem(ADMIN_SESSION_KEY, trimmed);
    } catch {
      // Abaikan
    }
  };

  const handleUpdateStatus = async (orderId: string, status: OrderStatus) => {
    if (!supabase || !authPassword) return;
    setUpdatingOrderId(orderId);
    setErrorMsg("");
    const { error } = await supabase.rpc("admin_update_order_status", {
      p_password: authPassword,
      p_order_id: orderId,
      p_status: status,
    });
    setUpdatingOrderId(null);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setNewOrderIds((prev) => prev.filter((id) => id !== orderId));
    await fetchOrders(authPassword, todayOnly, false);
  };

  const handleToggleMenu = async (menu: MenuRow) => {
    if (!supabase || !authPassword) return;
    const nextAvailable = !menu.available;
    setUpdatingMenuId(menu.id);
    setErrorMsg("");
    const { error } = await supabase.rpc("admin_toggle_menu_availability", {
      p_password: authPassword,
      p_menu_id: menu.id,
      p_available: nextAvailable,
    });
    setUpdatingMenuId(null);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setMenus((prev) =>
      prev.map((m) =>
        m.id === menu.id ? { ...m, available: nextAvailable } : m,
      ),
    );
  };

  const handleSaveTotalMeja = async () => {
    if (!supabase || !authPassword) return;
    const cleaned = totalMejaInput.trim();
    if (!/^\d+$/.test(cleaned)) {
      setErrorMsg("Jumlah meja harus berupa angka.");
      return;
    }
    const parsed = Number(cleaned);
    if (parsed < 1 || parsed > 200) {
      setErrorMsg("Jumlah meja harus antara 1 sampai 200.");
      return;
    }
    setSavingMeja(true);
    setErrorMsg("");
    const { error } = await supabase.rpc("admin_update_total_meja", {
      p_password: authPassword,
      p_total_meja: parsed,
    });
    setSavingMeja(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setMejaSaved(true);
    window.setTimeout(() => setMejaSaved(false), 2000);
  };

  const filteredMenus = useMemo(() => {
    const q = menuQuery.trim().toLowerCase();
    if (!q) return menus;
    return menus.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.category.toLowerCase().includes(q),
    );
  }, [menus, menuQuery]);

  if (!isSupabaseConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F5F0] p-[1.25rem] text-[#1E352B]">
        <div className="w-full max-w-md rounded-3xl border border-[#163826]/15 bg-white p-[1.75rem] shadow-sm">
          <h1 className="font-serif text-[1.5rem] font-bold text-[#143623]">
            Database Belum Terhubung
          </h1>
          <p className="mt-[0.75rem] text-[0.875rem] leading-relaxed text-[#54655C]">
            Isi file <code>.env</code> dengan <code>VITE_SUPABASE_URL</code> dan{" "}
            <code>VITE_SUPABASE_ANON_KEY</code> (serta tambahkan di Environment
            Variables Vercel), lalu jalankan <code>supabase/schema.sql</code> di
            SQL Editor Supabase.
          </p>
          <a
            href="/"
            className="mt-[1.25rem] inline-flex min-h-[44px] items-center gap-[0.5rem] rounded-xl bg-[#163826] px-[1.25rem] py-[0.625rem] text-[0.875rem] font-bold text-white"
          >
            <ArrowLeft className="h-4 w-4" /> Kembali ke Website
          </a>
        </div>
      </div>
    );
  }

  if (!authPassword) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#EBF0E6] p-[1.25rem] text-[#1E352B]">
        <form
          onSubmit={handleLoginSubmit}
          className="w-full max-w-sm rounded-3xl border border-[#163826]/15 bg-white p-[1.75rem] shadow-lg"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#163826] text-[#C4FF00]">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-[1rem] text-center font-serif text-[1.5rem] font-bold text-[#143623]">
            Panel Admin
          </h1>
          <p className="mt-[0.25rem] text-center text-[0.8125rem] text-[#54655C]">
            WARUNGOMAH.ID — Masukkan password untuk masuk.
          </p>

          <label
            htmlFor="admin-pw-input"
            className="mt-[1.25rem] block text-[0.8125rem] font-semibold text-[#1E352B]"
          >
            Password Admin
          </label>
          <input
            id="admin-pw-input"
            type="password"
            autoComplete="current-password"
            value={passwordInput}
            onChange={(e) => {
              setPasswordInput(e.target.value);
              if (loginError) setLoginError("");
            }}
            placeholder="Masukkan password..."
            className="mt-[0.375rem] min-h-[48px] w-full rounded-xl border border-[#1E352B]/20 bg-[#F9F8F4] px-[0.875rem] text-[0.875rem] outline-none focus:border-[#163826]"
          />

          {loginError && (
            <p
              role="alert"
              className="mt-[0.75rem] rounded-xl bg-red-50 px-[0.875rem] py-[0.5rem] text-[0.75rem] font-semibold text-red-700"
            >
              {loginError}
            </p>
          )}

          <button
            type="submit"
            disabled={loggingIn}
            className="mt-[1.25rem] inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#163826] text-[0.875rem] font-extrabold text-white transition hover:bg-[#235238] disabled:opacity-60"
          >
            {loggingIn ? "Memeriksa..." : "Masuk Panel Admin"}
          </button>

          <a
            href="/"
            className="mt-[0.875rem] flex items-center justify-center gap-[0.375rem] text-[0.8125rem] font-semibold text-[#285437] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Website Customer
          </a>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F5F0] text-[#1E352B]">
      {/* Header Admin */}
      <header className="sticky top-0 z-30 border-b border-white/15 bg-[#163826] text-white">
        <div className="mx-auto flex w-[94%] max-w-7xl flex-wrap items-center justify-between gap-[0.75rem] py-[0.875rem]">
          <div>
            <p className="text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-[#C4FF00]">
              Panel Admin
            </p>
            <h1 className="font-serif text-[1.25rem] font-bold leading-tight">
              WARUNGOMAH.ID
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-[0.5rem]">
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playNewOrderChime(audioCtxRef);
              }}
              className={`inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-lg px-[0.75rem] text-[0.75rem] font-bold transition ${
                soundEnabled
                  ? "bg-[#C4FF00] text-[#143623]"
                  : "border border-white/25 bg-white/10 text-white"
              }`}
            >
              {soundEnabled ? (
                <Bell className="h-3.5 w-3.5" />
              ) : (
                <BellOff className="h-3.5 w-3.5" />
              )}
              <span>{soundEnabled ? "Suara Aktif" : "Suara Mati"}</span>
            </button>

            <a
              href="/"
              className="inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-lg border border-white/25 px-[0.75rem] text-[0.75rem] font-bold text-white hover:bg-white/10"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Web Customer
            </a>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-lg border border-red-300/40 bg-red-600/20 px-[0.75rem] text-[0.75rem] font-bold text-red-100 hover:bg-red-600/40"
            >
              <LogOut className="h-3.5 w-3.5" /> Keluar
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-[94%] max-w-7xl space-y-[1.25rem] py-[1.5rem]">
        {/* Banner Notifikasi Pesanan Baru */}
        {newOrderIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-[0.75rem] rounded-2xl border-2 border-[#163826] bg-[#C4FF00] px-[1.25rem] py-[0.875rem] text-[#143623] shadow-sm">
            <div className="flex items-center gap-[0.625rem] font-extrabold">
              <Bell className="h-5 w-5 animate-bounce" />
              <span>
                {newOrderIds.length} Pesanan Baru masuk! Silakan cek di baris
                teratas.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setNewOrderIds([])}
              className="min-h-[38px] rounded-lg bg-[#163826] px-[1rem] text-[0.75rem] font-bold text-white"
            >
              Tandai Sudah Dilihat
            </button>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-[1rem] py-[0.75rem] text-[0.8125rem] font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Ringkasan & Navigasi Tab */}
        <div className="grid gap-[1rem] md:grid-cols-3">
          <div className="rounded-2xl border border-[#163826]/15 bg-[#163826] p-[1.25rem] text-white md:col-span-2">
            <p className="text-[0.75rem] font-bold uppercase tracking-wider text-[#BFE1A4]">
              Total Pemasukan Hari Ini (Status Diproses & Selesai)
            </p>
            <p className="mt-[0.375rem] font-serif text-[2.25rem] font-bold leading-none tabular-nums text-[#C4FF00]">
              {formatRupiah(todayRevenue)}
            </p>
            <p className="mt-[0.5rem] flex items-center gap-[0.375rem] text-[0.75rem] text-white/75">
              <Clock className="h-3.5 w-3.5" />
              <span>
                Pembaruan otomatis setiap 5 detik
                {lastRefreshLabel ? ` · terakhir ${lastRefreshLabel}` : ""}
              </span>
            </p>
          </div>

          <div className="flex flex-col justify-between gap-[0.625rem] rounded-2xl border border-[#1E352B]/10 bg-white p-[1.25rem]">
            <p className="text-[0.75rem] font-bold uppercase tracking-wider text-[#285437]">
              Tampilan Panel
            </p>
            <div className="grid grid-cols-2 gap-[0.5rem]">
              <button
                type="button"
                onClick={() => setTab("orders")}
                className={`inline-flex min-h-[46px] items-center justify-center gap-[0.375rem] rounded-xl text-[0.8125rem] font-bold transition ${
                  tab === "orders"
                    ? "bg-[#163826] text-white"
                    : "bg-[#EBF0E6] text-[#1E352B]"
                }`}
              >
                <ShoppingBag className="h-4 w-4" /> Pesanan
              </button>
              <button
                type="button"
                onClick={() => setTab("menus")}
                className={`inline-flex min-h-[46px] items-center justify-center gap-[0.375rem] rounded-xl text-[0.8125rem] font-bold transition ${
                  tab === "menus"
                    ? "bg-[#163826] text-white"
                    : "bg-[#EBF0E6] text-[#1E352B]"
                }`}
              >
                <Utensils className="h-4 w-4" /> Stok Menu
              </button>
            </div>
          </div>
        </div>

        {/* TAB 1: RIWAYAT PESANAN */}
        {tab === "orders" && (
          <section className="overflow-hidden rounded-3xl border border-[#1E352B]/10 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-[0.75rem] border-b border-[#1E352B]/10 bg-[#F9F8F4] px-[1.25rem] py-[0.875rem]">
              <div className="flex flex-wrap items-center gap-[0.5rem]">
                <button
                  type="button"
                  onClick={() => setTodayOnly(true)}
                  className={`min-h-[40px] rounded-xl px-[0.875rem] text-[0.8125rem] font-bold transition ${
                    todayOnly
                      ? "bg-[#163826] text-white"
                      : "border border-[#1E352B]/15 bg-white text-[#1E352B]"
                  }`}
                >
                  Hari Ini Saja
                </button>
                <button
                  type="button"
                  onClick={() => setTodayOnly(false)}
                  className={`min-h-[40px] rounded-xl px-[0.875rem] text-[0.8125rem] font-bold transition ${
                    !todayOnly
                      ? "bg-[#163826] text-white"
                      : "border border-[#1E352B]/15 bg-white text-[#1E352B]"
                  }`}
                >
                  Semua Pesanan
                </button>
                <span className="ml-[0.25rem] text-[0.75rem] font-semibold text-[#5A6C62]">
                  ({orders.length} order)
                </span>
              </div>

              <button
                type="button"
                onClick={() => void fetchOrders(authPassword, todayOnly, true)}
                disabled={loadingOrders}
                className="inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-xl border border-[#1E352B]/15 bg-white px-[0.875rem] text-[0.75rem] font-bold text-[#1E352B] hover:bg-[#EBF0E6]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingOrders ? "animate-spin" : ""}`}
                />
                Refresh
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[920px] text-left text-[0.8125rem]">
                <thead className="border-b border-[#1E352B]/10 bg-[#EEF2EB] text-[0.6875rem] uppercase tracking-wider text-[#285437]">
                  <tr>
                    <th className="px-[1rem] py-[0.75rem]">Order ID</th>
                    <th className="px-[0.75rem] py-[0.75rem]">Waktu</th>
                    <th className="px-[0.75rem] py-[0.75rem]">Nama</th>
                    <th className="px-[0.75rem] py-[0.75rem]">No. Meja</th>
                    <th className="px-[0.75rem] py-[0.75rem]">Item Pesanan</th>
                    <th className="px-[0.75rem] py-[0.75rem]">Total</th>
                    <th className="px-[0.75rem] py-[0.75rem]">Metode Bayar</th>
                    <th className="px-[1rem] py-[0.75rem]">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1E352B]/10">
                  {orders.length === 0 ? (
                    <tr>
                      <td
                        colSpan={8}
                        className="px-[1rem] py-[3rem] text-center text-[#5A6C62]"
                      >
                        Belum ada pesanan
                        {todayOnly ? " untuk hari ini." : "."}
                      </td>
                    </tr>
                  ) : (
                    orders.map((order) => {
                      const isNew = newOrderIds.includes(order.id);
                      return (
                        <tr
                          key={order.id}
                          className={
                            isNew ? "bg-[#C4FF00]/20" : "hover:bg-[#F9F8F4]"
                          }
                        >
                          <td className="whitespace-nowrap px-[1rem] py-[0.875rem] font-mono text-[0.75rem] font-bold text-[#143623]">
                            {order.order_code}
                            {isNew && (
                              <span className="ml-[0.375rem] rounded-full bg-[#163826] px-[0.5rem] py-[0.1rem] font-sans text-[0.625rem] font-extrabold text-[#C4FF00]">
                                BARU
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-[0.75rem] py-[0.875rem] text-[#54655C]">
                            {formatOrderTime(order.created_at)}
                          </td>
                          <td className="px-[0.75rem] py-[0.875rem]">
                            <p className="font-bold text-[#143623]">
                              {order.customer_name}
                            </p>
                            <p className="font-mono text-[0.6875rem] text-[#5A6C62]">
                              {formatWaLocal(order.customer_phone)}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-[0.75rem] py-[0.875rem]">
                            {order.order_type === "dine-in" ? (
                              <span className="rounded-full bg-[#EBF0E6] px-[0.625rem] py-[0.2rem] text-[0.75rem] font-bold text-[#163826]">
                                Meja {order.table_no}
                              </span>
                            ) : (
                              <span className="rounded-full bg-stone-100 px-[0.625rem] py-[0.2rem] text-[0.75rem] font-semibold text-stone-700">
                                Ambil Sendiri
                              </span>
                            )}
                          </td>
                          <td className="max-w-[18rem] px-[0.75rem] py-[0.875rem]">
                            <ul className="space-y-[0.2rem]">
                              {(order.items ?? []).map((item, idx) => (
                                <li
                                  key={`${item.item_id}-${idx}`}
                                  className="leading-snug"
                                >
                                  <span className="font-semibold text-[#143623]">
                                    {item.name}
                                  </span>{" "}
                                  x{item.qty}
                                  {item.variant !== "Serve" && (
                                    <span className="text-[#5A6C62]">
                                      {" "}
                                      (
                                      {item.variant === "Hot"
                                        ? "Panas"
                                        : "Dingin"}
                                      )
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                            {order.notes && (
                              <p className="mt-[0.25rem] text-[0.6875rem] italic text-[#5A6C62]">
                                Catatan: {order.notes}
                              </p>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-[0.75rem] py-[0.875rem]">
                            <p className="font-bold tabular-nums text-[#143623]">
                              {formatRupiah(order.total_amount)}
                            </p>
                            <p className="text-[0.6875rem] text-[#5A6C62]">
                              unik +{order.unique_code}
                            </p>
                          </td>
                          <td className="whitespace-nowrap px-[0.75rem] py-[0.875rem] font-semibold">
                            {paymentMethodLabel(order.payment_method)}
                          </td>
                          <td className="px-[1rem] py-[0.875rem]">
                            <select
                              value={order.status}
                              disabled={updatingOrderId === order.id}
                              onChange={(e) =>
                                void handleUpdateStatus(
                                  order.id,
                                  e.target.value as OrderStatus,
                                )
                              }
                              className={`min-h-[40px] cursor-pointer rounded-xl border px-[0.625rem] text-[0.75rem] font-bold outline-none disabled:opacity-60 ${statusBadgeClass(order.status)}`}
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* TAB 2: STOK MENU & JUMLAH MEJA */}
        {tab === "menus" && (
          <section className="space-y-[1rem]">
            {/* Pengaturan Jumlah Meja */}
            <div className="flex flex-wrap items-center justify-between gap-[0.75rem] rounded-2xl border border-[#1E352B]/10 bg-white p-[1.25rem]">
              <div>
                <p className="text-[0.875rem] font-bold text-[#143623]">
                  Jumlah Meja (TOTAL_MEJA)
                </p>
                <p className="text-[0.75rem] text-[#5A6C62]">
                  Menentukan rentang nomor meja valid untuk makan di tempat (1
                  sampai jumlah ini).
                </p>
              </div>
              <div className="flex items-center gap-[0.5rem]">
                <input
                  id="admin-total-meja-input"
                  type="number"
                  min={1}
                  max={200}
                  value={totalMejaInput}
                  onChange={(e) => setTotalMejaInput(e.target.value)}
                  className="min-h-[44px] w-24 rounded-xl border border-[#1E352B]/20 px-[0.75rem] text-center font-bold outline-none focus:border-[#163826]"
                />
                <button
                  type="button"
                  onClick={() => void handleSaveTotalMeja()}
                  disabled={savingMeja}
                  className="inline-flex min-h-[44px] items-center gap-[0.375rem] rounded-xl bg-[#163826] px-[1rem] text-[0.8125rem] font-bold text-white disabled:opacity-60"
                >
                  {mejaSaved ? (
                    <>
                      <Check className="h-4 w-4 text-[#C4FF00]" /> Tersimpan
                    </>
                  ) : savingMeja ? (
                    "Menyimpan..."
                  ) : (
                    "Simpan"
                  )}
                </button>
              </div>
            </div>

            {/* Daftar Menu & Sakelar Tersedia / Habis */}
            <div className="overflow-hidden rounded-3xl border border-[#1E352B]/10 bg-white">
              <div className="flex flex-wrap items-center justify-between gap-[0.75rem] border-b border-[#1E352B]/10 bg-[#F9F8F4] px-[1.25rem] py-[0.875rem]">
                <p className="text-[0.8125rem] font-bold text-[#143623]">
                  Kelola Stok Menu ({menus.length} item) — perubahan langsung
                  terlihat di website customer
                </p>
                <div className="relative w-full sm:w-64">
                  <Search className="pointer-events-none absolute left-[0.75rem] top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A6C62]" />
                  <input
                    type="text"
                    value={menuQuery}
                    onChange={(e) => setMenuQuery(e.target.value)}
                    placeholder="Cari nama / kategori..."
                    className="min-h-[40px] w-full rounded-xl border border-[#1E352B]/15 bg-white pl-[2.25rem] pr-[0.75rem] text-[0.8125rem] outline-none focus:border-[#163826]"
                  />
                </div>
              </div>

              <div className="divide-y divide-[#1E352B]/10">
                {filteredMenus.map((menu) => (
                  <div
                    key={menu.id}
                    className={`flex flex-wrap items-center justify-between gap-[0.75rem] px-[1.25rem] py-[0.875rem] ${
                      menu.available ? "" : "bg-stone-50"
                    }`}
                  >
                    <div className={menu.available ? "" : "opacity-65"}>
                      <p className="text-[0.875rem] font-bold text-[#143623]">
                        {menu.name}
                      </p>
                      <p className="text-[0.75rem] text-[#5A6C62]">
                        {menu.category} · Harga backend:{" "}
                        <span className="font-semibold text-[#163826]">
                          {menu.price_raw}
                        </span>
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled={updatingMenuId === menu.id}
                      onClick={() => void handleToggleMenu(menu)}
                      className={`min-h-[44px] min-w-[140px] rounded-xl px-[1rem] text-[0.8125rem] font-bold transition disabled:opacity-60 ${
                        menu.available
                          ? "bg-[#163826] text-white hover:bg-[#235238]"
                          : "border border-stone-400 bg-stone-200 text-stone-800 hover:bg-stone-300"
                      }`}
                    >
                      {updatingMenuId === menu.id
                        ? "Menyimpan..."
                        : menu.available
                          ? "Tersedia (Klik: Habis)"
                          : "Habis (Klik: Tersedia)"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default AdminPage;
