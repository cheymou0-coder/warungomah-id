import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Coffee,
  Cookie,
  Copy,
  CreditCard,
  CupSoda,
  ExternalLink,
  MapPin,
  Minus,
  Moon,
  Navigation,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Star,
  Sun,
  Trash2,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import AdminPage from "./AdminPage";
import {
  isSupabaseConfigured,
  supabase,
  type MenuRow,
  type ServerOrder,
} from "./lib/supabase";

gsap.registerPlugin(ScrollTrigger);

// =====================================================================
// KONFIGURASI UTAMA — GANTI DI SINI (SEMUA DATA ADA DI SATU TEMPAT)
// Jangan menaruh PIN, OTP, atau password di file ini.
// =====================================================================
const SHOP_CONFIG = {
  // GANTI DI SINI: Nomor WhatsApp admin (format 628xxx tanpa + atau spasi)
  whatsappAdminNumber: "6282123061327",
  // GANTI DI SINI: Tampilan nomor WhatsApp admin di website
  whatsappAdminDisplay: "0821-2306-1327",
  totalMeja: 20,

  payment: {
    // GANTI DI SINI: Lokasi file gambar QRIS asli (simpan gambarnya di folder public/)
    qrisImage: "/qris.png",
    // GANTI DI SINI: Nama merchant yang tampil di atas gambar QRIS
    qrisMerchantName: "WARUNGOMAH.ID",

    dana: {
      // GANTI DI SINI: Nomor DANA tujuan (contoh: "082123061327")
      number: "ISI_NO_DANA",
      // GANTI DI SINI: Nama penerima akun DANA
      holderName: "WARUNGOMAH.ID",
    },

    seabank: {
      // GANTI DI SINI: Nomor rekening SeaBank tujuan (contoh: "901234567890")
      accountNumber: "ISI_NO_REKENING_SEABANK",
      // GANTI DI SINI: Nama penerima rekening SeaBank
      holderName: "WARUNGOMAH.ID",
    },
  },

  operatingHours: {
    // GANTI DI SINI: Jam & menit buka (format 24 jam, contoh 7 & 0 = jam 07.00)
    openHour: 7,
    openMinute: 0,
    // GANTI DI SINI: Jam & menit tutup (format 24 jam, contoh 22 & 0 = jam 22.00)
    closeHour: 22,
    closeMinute: 0,
    // GANTI DI SINI: Zona waktu ("Asia/Jakarta" = WIB, "Asia/Makassar" = WITA, "Asia/Jayapura" = WIT)
    timeZone: "Asia/Jakarta",
  },

  // GANTI DI SINI: Durasi batas waktu pembayaran dalam menit
  paymentTimerMinutes: 15,
};
// =====================================================================

type Lang = "id" | "en";
type MenuCategory = "Heavy Meals" | "Coffee" | "Non Coffee" | "Mie" | "Snack";
type OrderType = "dine-in" | "takeaway";
type PaymentMethod = "qris" | "dana" | "seabank";
type VariantKey = "Hot" | "Iced" | "Serve";

interface LocalizedText {
  id: string;
  en: string;
}

interface MenuItem {
  id: string;
  name: string;
  price: string;
  category: MenuCategory;
  /** true = tersedia & bisa dipesan, false = habis (abu-abu, label "Habis", tombol nonaktif) */
  available: boolean;
  badge?: string;
  description: LocalizedText;
  temperature: "Iced" | "Hot" | "Hot / Iced" | "Serve";
}

interface PriceOption {
  variant: VariantKey;
  amount: number;
  label: LocalizedText;
}

/** Data yang disimpan di cart/localStorage HANYA id menu, jumlah, dan varian (tanpa harga). */
interface StoredCartEntry {
  itemId: string;
  variant: VariantKey;
  qty: number;
}

interface CartItem {
  key: string;
  itemId: string;
  name: string;
  category: MenuCategory;
  variant: VariantKey;
  unitPrice: number;
  qty: number;
}

interface VerifiedOrder {
  items: CartItem[];
  subtotal: number;
  uniqueCode: number;
  grandTotal: number;
}

interface ShopOpenStatus {
  isOpen: boolean;
  openLabel: string;
  closeLabel: string;
}

interface HighlightPillar {
  id: "minuman" | "makanan" | "layanan";
  title: LocalizedText;
  morningAtmosphere: LocalizedText;
  eveningAtmosphere: LocalizedText;
  amenities: Record<Lang, string[]>;
  morningSources: string[];
  eveningSources: string[];
}

interface BranchLocation {
  id: "singaparna";
  label: LocalizedText;
  address: string;
  plusCode?: string;
  services: LocalizedText;
  hours: Record<Lang, string[]>;
  mapsUrl: string;
  mapsEmbedUrl: string;
}

interface GoogleReview {
  id: string;
  author: string;
  meta: LocalizedText;
  rating: number;
  date: LocalizedText;
  quote: LocalizedText;
}

const EASE_EDITORIAL = [0.22, 1, 0.36, 1] as const;
const EASE_SLOW_RIPPLE = [0.25, 0.85, 0.25, 1] as const;
const COLOR_TRANSITION_SEC = 1;
const MENU_SLIDE_DURATION_SEC = 0.35;
const MENU_SLIDE_COOLDOWN_MS = 400;
const CART_STORAGE_KEY = "warungomah_cart_v3";
const LEGACY_CART_STORAGE_KEYS = ["warungomah_cart_v1", "warungomah_cart_v2"];
const MAX_QTY_PER_ITEM = 50;
const WA_RESEND_COOLDOWN_SEC = 10;

const pad2 = (n: number) => String(n).padStart(2, "0");

const formatClockLabel = (hour: number, minute: number) =>
  `${pad2(((Math.floor(hour) % 24) + 24) % 24)}.${pad2(Math.min(59, Math.max(0, Math.floor(minute))))}`;

const OPEN_TIME_LABEL = formatClockLabel(
  SHOP_CONFIG.operatingHours.openHour,
  SHOP_CONFIG.operatingHours.openMinute,
);
const CLOSE_TIME_LABEL = formatClockLabel(
  SHOP_CONFIG.operatingHours.closeHour,
  SHOP_CONFIG.operatingHours.closeMinute,
);

const CLEAN_ADMIN_WA = SHOP_CONFIG.whatsappAdminNumber.replace(/\D/g, "");

const buildQrisImageCandidates = (primaryPath: string): string[] => {
  const clean = primaryPath.trim();
  const baseMatch = clean.match(/^(.*)\.(png|jpe?g|webp)$/i);
  const candidates = [clean];
  if (baseMatch) {
    const stem = baseMatch[1];
    candidates.push(
      `${stem}.png`,
      `${stem}.jpg`,
      `${stem}.jpeg`,
      `${stem}.webp`,
    );
  }
  return Array.from(new Set(candidates.filter(Boolean)));
};

const QRIS_IMAGE_CANDIDATES = buildQrisImageCandidates(
  SHOP_CONFIG.payment.qrisImage,
);

const isConfiguredValue = (val: string) =>
  val.trim().length > 0 && !val.startsWith("ISI_");

/** Format harga Rupiah tanpa spasi setelah Rp, contoh: Rp47.123 */
const formatRupiah = (amount: number) =>
  `Rp${Math.round(amount).toLocaleString("id-ID")}`;

const formatTimer = (totalSeconds: number) => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
};

const sanitizeText = (value: string, maxLen: number) =>
  value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);

const normalizeIndoWhatsApp = (raw: string): string | null => {
  const cleaned = raw.replace(/[\s\-().+]/g, "");
  if (!/^\d+$/.test(cleaned)) return null;

  let normalized = cleaned;
  if (normalized.startsWith("08")) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith("8")) {
    normalized = `62${normalized}`;
  } else if (!normalized.startsWith("628")) {
    return null;
  }

  if (normalized.length < 10 || normalized.length > 15) return null;

  // Tolak pola angka semua sama seperti 081111111111 / 080000000000
  const subscriber = normalized.slice(3);
  if (/^(\d)\1{6,}$/.test(subscriber)) return null;

  return normalized;
};

const formatWaLocalDisplay = (normalized62: string) =>
  normalized62.startsWith("62") ? `0${normalized62.slice(2)}` : normalized62;

const copyTextToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Lanjut ke fallback execCommand di bawah
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "0";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
};

const validateTableNumber = (raw: string, maxTables: number): number | null => {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed) || trimmed.length > 6) return null;
  const num = Number(trimmed);
  return Number.isInteger(num) && num >= 1 && num <= maxTables ? num : null;
};

const mapRowToMenuItem = (row: MenuRow): MenuItem => ({
  id: row.id,
  name: row.name,
  price: row.price_raw,
  category: row.category,
  available: row.available,
  badge: row.badge ?? undefined,
  temperature: row.temperature,
  description: { id: row.description_id, en: row.description_en },
});

const getShopOpenStatus = (now: Date): ShopOpenStatus => {
  const { openHour, openMinute, closeHour, closeMinute, timeZone } =
    SHOP_CONFIG.operatingHours;
  const openMins =
    (((Math.floor(openHour) % 24) + 24) % 24) * 60 +
    Math.min(59, Math.max(0, Math.floor(openMinute)));
  const closeMins =
    (((Math.floor(closeHour) % 24) + 24) % 24) * 60 +
    Math.min(59, Math.max(0, Math.floor(closeMinute)));

  let currentHour = now.getHours();
  let currentMinute = now.getMinutes();

  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const hPart = parts.find((p) => p.type === "hour")?.value;
    const mPart = parts.find((p) => p.type === "minute")?.value;
    if (hPart !== undefined && mPart !== undefined) {
      currentHour = Number(hPart) % 24;
      currentMinute = Number(mPart);
    }
  } catch {
    // Fallback ke waktu lokal perangkat jika timeZone tidak didukung
  }

  const nowMins = currentHour * 60 + currentMinute;
  let isOpen = false;
  if (openMins === closeMins) {
    isOpen = true;
  } else if (openMins < closeMins) {
    isOpen = nowMins >= openMins && nowMins < closeMins;
  } else {
    // Mendukung jam operasional melewati tengah malam (misal 18.00 – 02.00)
    isOpen = nowMins >= openMins || nowMins < closeMins;
  }

  return {
    isOpen,
    openLabel: OPEN_TIME_LABEL,
    closeLabel: CLOSE_TIME_LABEL,
  };
};

const getCurrentDateCompact = (timeZone: string): string => {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}${m}${d}`;
  } catch {
    // Fallback waktu lokal
  }
  return `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
};

/** Membuat Order ID format ORD-YYYYMMDD-XXX dan kode unik 3 digit (001–999). */
const generateOrderIdentity = (): { orderCode: string; uniqueCode: number } => {
  const ymd = getCurrentDateCompact(SHOP_CONFIG.operatingHours.timeZone);
  const randomArr = new Uint32Array(1);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(randomArr);
  } else {
    randomArr[0] = Math.floor(Math.random() * 999);
  }
  const uniqueCode = (randomArr[0] % 999) + 1; // 1 s.d. 999
  const suffix = String(uniqueCode).padStart(3, "0");
  return {
    orderCode: `ORD-${ymd}-${suffix}`,
    uniqueCode,
  };
};

const parsePriceOptions = (item: MenuItem): PriceOption[] => {
  const parts = item.price.split("/").map((p) => Number(p.trim()) * 1000);

  if (
    parts.length === 2 &&
    !Number.isNaN(parts[0]) &&
    !Number.isNaN(parts[1])
  ) {
    return [
      { variant: "Hot", amount: parts[0], label: { id: "Panas", en: "Hot" } },
      {
        variant: "Iced",
        amount: parts[1],
        label: { id: "Dingin", en: "Iced" },
      },
    ];
  }

  const single = Number.isNaN(parts[0]) ? 0 : parts[0];
  if (item.temperature === "Hot") {
    return [
      { variant: "Hot", amount: single, label: { id: "Panas", en: "Hot" } },
    ];
  }
  if (item.temperature === "Iced") {
    return [
      { variant: "Iced", amount: single, label: { id: "Dingin", en: "Iced" } },
    ];
  }
  if (item.temperature === "Hot / Iced") {
    return [
      { variant: "Hot", amount: single, label: { id: "Panas", en: "Hot" } },
      { variant: "Iced", amount: single, label: { id: "Dingin", en: "Iced" } },
    ];
  }
  return [
    { variant: "Serve", amount: single, label: { id: "Sajian", en: "Serve" } },
  ];
};

const variantLabel = (variant: VariantKey, lang: Lang) => {
  if (variant === "Hot") return lang === "id" ? "Panas" : "Hot";
  if (variant === "Iced") return lang === "id" ? "Dingin" : "Iced";
  return lang === "id" ? "Reguler" : "Regular";
};

const paymentMethodLabel = (method: PaymentMethod) => {
  if (method === "qris") return "QRIS";
  if (method === "dana") return "DANA";
  return "SeaBank";
};

const pexels = (id: string, w = 900) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}`;
const unsplash = (id: string, w = 900) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

const FALLBACK_MATCHA = unsplash("1536256263959-770b48d82b0a", 1000);

const LOGO_CANDIDATES = [
  "/logo.png",
  "/logo-warungomah.png",
  "/warungomah-logo.png",
  "/logo.svg",
  "/logo.jpg",
  "/logo.webp",
  "/logo-warungomah.jpg",
  "/logo-warungomah.webp",
] as const;

const HERO_MATCHA_CANDIDATES = [
  "/hero-matcha.png",
  "/matcha.png",
  "/matcha.jpg",
  FALLBACK_MATCHA,
] as const;
const SIDE_COFFEE_LEFT_CANDIDATES = [
  "/side-coffee-1.png",
  unsplash("1461023058943-07fcbe16d735", 700),
] as const;
const SIDE_COFFEE_RIGHT_CANDIDATES = [
  "/side-coffee-2.png",
  unsplash("1514432324607-a09d9b4aefdd", 700),
] as const;

const STOCK = {
  icedMatcha: unsplash("1536256263959-770b48d82b0a", 800),
  hotMatcha: unsplash("1515823662972-da6a2e4d3002", 800),
  matchaAlt: pexels("29173450", 800),
  chocolate: unsplash("1517578239113-b03992dcdd25", 800),
  chocolateAlt: pexels("13238604", 800),
  peachTea: unsplash("1499638673689-79a0b5115d87", 800),
  lemonTea: unsplash("1556679343-c7306c1976bc", 800),
  jasmineTea: unsplash("1544787219-7f47ccb76574", 800),
  teaAlt: pexels("33573170", 800),
  icedLatte: unsplash("1517701550927-30cf4ba1dba5", 800),
  icedCoffee: unsplash("1461023058943-07fcbe16d735", 800),
  americano: unsplash("1514432324607-a09d9b4aefdd", 800),
  hotAmericano: unsplash("1497935586351-b67a49e012bf", 800),
  latteArt: unsplash("1541167760496-1628856ab772", 800),
  caramel: unsplash("1572442388796-11668a67e53d", 800),
  cappuccino: unsplash("1534778101976-62847782c213", 800),
  sanger: unsplash("1509042239860-f550ce710b93", 800),
  coffeePour: unsplash("1511920170033-f8396924c348", 800),
  pourOver: unsplash("1447933601403-0c6688de566e", 800),
  espresso: unsplash("1510591509098-f4fdc6d0ff04", 800),
  riceBowl: unsplash("1603133872878-684f208fb84b", 800),
  friedRiceAlt: pexels("31423007", 800),
  friedNoodles: unsplash("1585032226651-759b368d7246", 800),
  ramenBowl: unsplash("1569718212165-3a8278d5f624", 800),
  ramenAlt: pexels("28177414", 800),
  cafeInteriorDay: unsplash("1554118811-1e0d58224f24", 900),
  cafeInteriorWarm: unsplash("1501339847302-ac426a4a7cbb", 900),
  cafeExteriorDay: unsplash("1521017432531-fbd92d768814", 900),
  cafeNightVibe: unsplash("1442512595331-e89e73853f31", 900),
};

const CATEGORY_ORDER: MenuCategory[] = [
  "Heavy Meals",
  "Coffee",
  "Non Coffee",
  "Mie",
  "Snack",
];

const localMenuPaths = (id: string): string[] => [
  `/menu/${id}.jpg`,
  `/menu/${id}.png`,
  `/menu/${id}.webp`,
];

const localSuasanaPaths = (name: string): string[] => [
  `/suasana/${name}.jpg`,
  `/suasana/${name}.png`,
  `/suasana/${name}.webp`,
];

const MENU_IMAGE_CANDIDATES: Record<string, string[]> = {
  "nasi-goreng-kampoeng": [
    ...localMenuPaths("nasi-goreng-kampoeng"),
    STOCK.riceBowl,
    STOCK.friedRiceAlt,
  ],
  "nasi-goreng-komplit": [
    ...localMenuPaths("nasi-goreng-komplit"),
    STOCK.friedRiceAlt,
    STOCK.riceBowl,
  ],
  "nasi-goreng-rempah-bakso": [
    ...localMenuPaths("nasi-goreng-rempah-bakso"),
    STOCK.riceBowl,
    STOCK.friedRiceAlt,
  ],
  "nasi-goreng-rempah-ayam": [
    ...localMenuPaths("nasi-goreng-rempah-ayam"),
    STOCK.riceBowl,
    STOCK.friedRiceAlt,
  ],
  "nasi-goreng-rempah-sosis": [
    ...localMenuPaths("nasi-goreng-rempah-sosis"),
    STOCK.riceBowl,
    STOCK.friedRiceAlt,
  ],
  "ayam-cabe-ijo-nasi": localMenuPaths("ayam-cabe-ijo-nasi"),
  "ayam-sambal-matah-nasi": localMenuPaths("ayam-sambal-matah-nasi"),
  "ayam-geprek-nasi": localMenuPaths("ayam-geprek-nasi"),
  "ayam-saus-korean-nasi": localMenuPaths("ayam-saus-korean-nasi"),
  "ayam-asam-manis-nasi": localMenuPaths("ayam-asam-manis-nasi"),
  "ayam-black-paper-nasi": localMenuPaths("ayam-black-paper-nasi"),
  "ayam-bakar-nasi": localMenuPaths("ayam-bakar-nasi"),
  "ayam-kalasan-nasi": localMenuPaths("ayam-kalasan-nasi"),
  "sop-daging-sapi-nasi": localMenuPaths("sop-daging-sapi-nasi"),
  "soto-medan-nasi": localMenuPaths("soto-medan-nasi"),
  espresso: [...localMenuPaths("espresso"), STOCK.espresso],
  americano: [
    ...localMenuPaths("americano"),
    STOCK.americano,
    STOCK.hotAmericano,
  ],
  cappuccino: [
    ...localMenuPaths("cappuccino"),
    STOCK.cappuccino,
    STOCK.latteArt,
  ],
  "vietnam-drip": [
    ...localMenuPaths("vietnam-drip"),
    STOCK.pourOver,
    STOCK.coffeePour,
  ],
  "sanger-classic": [
    ...localMenuPaths("sanger-classic"),
    STOCK.sanger,
    STOCK.coffeePour,
  ],
  "kopi-pandan": [
    ...localMenuPaths("kopi-pandan"),
    STOCK.icedLatte,
    STOCK.icedCoffee,
  ],
  "kopi-gula-aren": [
    ...localMenuPaths("kopi-gula-aren"),
    STOCK.icedLatte,
    STOCK.caramel,
  ],
  "kopi-hazelnut": [
    ...localMenuPaths("kopi-hazelnut"),
    STOCK.caramel,
    STOCK.latteArt,
  ],
  "kopi-caramel": [
    ...localMenuPaths("kopi-caramel"),
    STOCK.caramel,
    STOCK.cappuccino,
  ],
  "kopi-susu": [
    ...localMenuPaths("kopi-susu"),
    STOCK.icedLatte,
    STOCK.icedCoffee,
  ],
  "kopi-taro": localMenuPaths("kopi-taro"),
  "kopi-matcha": [
    ...localMenuPaths("kopi-matcha"),
    STOCK.icedMatcha,
    STOCK.hotMatcha,
  ],
  "kopi-redvelvet": localMenuPaths("kopi-redvelvet"),
  "green-tea": [
    ...localMenuPaths("green-tea"),
    STOCK.jasmineTea,
    STOCK.hotMatcha,
  ],
  "thai-tea": [...localMenuPaths("thai-tea"), STOCK.caramel, STOCK.teaAlt],
  "taro-latte": localMenuPaths("taro-latte"),
  "cokelat-latte": [
    ...localMenuPaths("cokelat-latte"),
    STOCK.chocolate,
    STOCK.chocolateAlt,
  ],
  "matcha-latte": [
    ...localMenuPaths("matcha-latte"),
    "/hero-matcha.png",
    STOCK.icedMatcha,
    STOCK.hotMatcha,
    STOCK.matchaAlt,
  ],
  "redvelvet-latte": localMenuPaths("redvelvet-latte"),
  "lemon-tea": [...localMenuPaths("lemon-tea"), STOCK.lemonTea],
  "tea-lychee": [
    ...localMenuPaths("tea-lychee"),
    STOCK.peachTea,
    STOCK.lemonTea,
  ],
  "mie-goreng": [...localMenuPaths("mie-goreng"), STOCK.friedNoodles],
  "mie-kuah": [...localMenuPaths("mie-kuah"), STOCK.ramenBowl, STOCK.ramenAlt],
  "mie-banglades": [
    ...localMenuPaths("mie-banglades"),
    STOCK.friedNoodles,
    STOCK.ramenBowl,
  ],
  "kentang-goreng": localMenuPaths("kentang-goreng"),
  "jamur-enoki": localMenuPaths("jamur-enoki"),
  "pisang-cokelat-keju": localMenuPaths("pisang-cokelat-keju"),
};

const getMenuSources = (item: MenuItem): string[] =>
  MENU_IMAGE_CANDIDATES[item.id] ?? localMenuPaths(item.id);

// Data resmi WARUNGOMAH.ID (nomor WA diambil otomatis dari SHOP_CONFIG di atas)
const WARUNGOMAH_INFO = {
  brandName: "WARUNGOMAH.ID",
  legalName: "WARUNGOMAH.ID",
  cityLabel: "Singaparna, Tasikmalaya",
  phoneDisplay: SHOP_CONFIG.whatsappAdminDisplay,
  whatsappNumber: CLEAN_ADMIN_WA,
  whatsappUrl: `https://wa.me/${CLEAN_ADMIN_WA}`,
  rating: { id: "5,0", en: "5.0" },
  reviewCount: 4,
  priceRangeShort: { id: "Rp10–27K / menu", en: "IDR 10–27K / item" },
  googleMapsUrl: "https://maps.app.goo.gl/taZFpzWETVQCWsvb9",
  grabFoodUrl: "https://r.grab.com/g/2-1-6-C7CJN4LZSCBVT6",
  socials: {
    instagram: "@warungomahid",
    instagramUrl: "https://www.instagram.com/warungomahid/",
    tiktok: "@warungomah.id",
    tiktokUrl: "https://www.tiktok.com/@warungomah.id",
  },
};

const BRANCHES: BranchLocation[] = [
  {
    id: "singaparna",
    label: { id: "Singaparna", en: "Singaparna" },
    address:
      "PERUM MARGAMULYA INDAH, BLOK A27, Cikunir, Kec. Singaparna, Kabupaten Tasikmalaya, Jawa Barat 46418",
    plusCode: "M47X+9G Cikunir, Kabupaten Tasikmalaya, Jawa Barat",
    services: {
      id: "Makan di tempat · Ambil sendiri",
      en: "Dine-in · Self Pickup",
    },
    hours: {
      id: [`Senin – Minggu: ${OPEN_TIME_LABEL} – ${CLOSE_TIME_LABEL}`],
      en: [`Monday – Sunday: ${OPEN_TIME_LABEL} – ${CLOSE_TIME_LABEL}`],
    },
    mapsUrl: WARUNGOMAH_INFO.googleMapsUrl,
    mapsEmbedUrl:
      "https://maps.google.com/maps?q=PERUM+MARGAMULYA+INDAH+BLOK+A27+Cikunir+Singaparna+Tasikmalaya+Jawa+Barat+46418&z=16&output=embed",
  },
];

// Ulasan asli dari Google Maps WARUNGOMAH.ID
const GOOGLE_REVIEWS: GoogleReview[] = [
  {
    id: "rev-1",
    author: "Tasik 123",
    meta: { id: "1 ulasan", en: "1 review" },
    rating: 5,
    date: { id: "Setahun lalu", en: "1 year ago" },
    quote: {
      id: "mantap · Makanan: 5 · Layanan: 5",
      en: "Great · Food: 5 · Service: 5",
    },
  },
  {
    id: "rev-2",
    author: "RP YUDA OFFICIAL",
    meta: { id: "1 ulasan", en: "1 review" },
    rating: 5,
    date: { id: "8 bulan lalu", en: "8 months ago" },
    quote: {
      id: "Makanannya sangat lezat, bumbunya khas Medan, dan pemenangnya memang juara, jika Anda tidak belajar cara minum kopi, Anda benar-benar melewatkan sesuatu yang luar biasa, 100 bintang ⭐⭐",
      en: "Delicious food with authentic Medan-style spices, and the coffee is genuinely standout. 100 stars ⭐⭐",
    },
  },
  {
    id: "rev-3",
    author: "Cinta Wandira29",
    meta: { id: "Google Review", en: "Google Review" },
    rating: 5,
    date: { id: "Setahun lalu", en: "1 year ago" },
    quote: {
      id: "Makanan: 5 · Layanan: 5",
      en: "Food: 5 · Service: 5",
    },
  },
];

const HIGHLIGHT_PILLARS: HighlightPillar[] = [
  {
    id: "minuman",
    title: {
      id: "Kopi & Non-Coffee",
      en: "Coffee & Non-Coffee",
    },
    morningAtmosphere: {
      id: "Mulai hari dengan kopi susu, sanger, vietnam drip, atau latte dingin dan panas yang segar.",
      en: "Start the day with milk coffee, sanger, vietnam drip, or refreshing hot and iced lattes.",
    },
    eveningAtmosphere: {
      id: "Teman santai sore hingga malam dengan pilihan kopi favorit serta matcha, taro, dan red velvet.",
      en: "Relax from afternoon till night with favorite coffees plus matcha, taro, and red velvet.",
    },
    amenities: {
      id: ["Best Seller", "Panas / Dingin", "Mulai 12K"],
      en: ["Best Seller", "Hot / Iced", "From 12K"],
    },
    morningSources: [
      ...localSuasanaPaths("minuman-pagi"),
      ...localSuasanaPaths("minuman"),
      STOCK.icedLatte,
      STOCK.coffeePour,
    ],
    eveningSources: [
      ...localSuasanaPaths("minuman-malam"),
      ...localSuasanaPaths("minuman"),
      STOCK.latteArt,
      STOCK.coffeePour,
    ],
  },
  {
    id: "makanan",
    title: {
      id: "Makanan Berat & Mie",
      en: "Heavy Meals & Noodles",
    },
    morningAtmosphere: {
      id: "Nasi goreng rempah, aneka olahan ayam, sop daging sapi, dan soto Medan untuk sarapan hingga makan siang.",
      en: "Spiced fried rice, chicken dishes, beef soup, and Medan soto for breakfast through lunch.",
    },
    eveningAtmosphere: {
      id: "Hangat di malam hari dengan mie kuah, mie banglades, serta camilan seperti pisang cokelat keju dan jamur enoki.",
      en: "Warm evening comfort with noodle soup, mie banglades, and snacks like chocolate cheese banana and enoki.",
    },
    amenities: {
      id: ["Nasi & Ayam", "Mie & Kuah", "Camilan"],
      en: ["Rice & Chicken", "Noodles & Soup", "Snacks"],
    },
    morningSources: [
      ...localSuasanaPaths("makanan-pagi"),
      ...localSuasanaPaths("makanan"),
      STOCK.riceBowl,
      STOCK.friedNoodles,
    ],
    eveningSources: [
      ...localSuasanaPaths("makanan-malam"),
      ...localSuasanaPaths("makanan"),
      STOCK.ramenBowl,
      STOCK.friedNoodles,
    ],
  },
  {
    id: "layanan",
    title: {
      id: "Makan di Tempat & Takeaway",
      en: "Dine-in & Takeaway",
    },
    morningAtmosphere: {
      id: `Buka mulai pukul ${OPEN_TIME_LABEL} — mampir langsung untuk sarapan dan ngopi pagi, atau bungkus sebelum beraktivitas.`,
      en: `Open from ${OPEN_TIME_LABEL} — drop by for breakfast and morning coffee, or grab takeaway on the go.`,
    },
    eveningAtmosphere: {
      id: `Tempat singgah santai untuk makan dan ngobrol ringan bersama teman atau keluarga sampai pukul ${CLOSE_TIME_LABEL}.`,
      en: `A laid-back spot for dinner and casual chats with friends or family until ${CLOSE_TIME_LABEL}.`,
    },
    amenities: {
      id: [
        `${OPEN_TIME_LABEL} – ${CLOSE_TIME_LABEL}`,
        "Harga 10–27K",
        "GrabFood",
      ],
      en: [
        `${OPEN_TIME_LABEL} – ${CLOSE_TIME_LABEL}`,
        "IDR 10–27K",
        "GrabFood",
      ],
    },
    morningSources: [
      ...localSuasanaPaths("suasana-pagi"),
      ...localSuasanaPaths("suasana"),
      STOCK.cafeExteriorDay,
      STOCK.cafeInteriorDay,
    ],
    eveningSources: [
      ...localSuasanaPaths("suasana-malam"),
      ...localSuasanaPaths("suasana"),
      STOCK.cafeInteriorWarm,
      STOCK.cafeNightVibe,
    ],
  },
];

// =====================================================================
// DAFTAR MENU WARUNGOMAH.ID (harga dalam ribuan Rupiah; "X/Y" = Panas / Dingin)
// Cara mudah menandai menu HABIS untuk admin:
//   available: true   -> Menu TERSEDIA & bisa dipesan
//   available: false  -> Menu HABIS (abu-abu, label "Habis", tombol tambah mati)
// Cukup ubah nilai true / false pada menu yang diinginkan.
// =====================================================================
const MENU_ITEMS: MenuItem[] = [
  // HEAVY MEALS (15)
  {
    id: "nasi-goreng-kampoeng",
    name: "Nasi Goreng Kampoeng",
    price: "16",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Nasi goreng bumbu kampoeng gurih disajikan hangat.",
      en: "Savory village-style fried rice served warm.",
    },
  },
  {
    id: "nasi-goreng-komplit",
    name: "Nasi Goreng Komplit",
    price: "17",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Nasi goreng porsi komplit dengan isian lengkap yang mengenyangkan.",
      en: "Hearty complete fried rice with full toppings.",
    },
  },
  {
    id: "nasi-goreng-rempah-bakso",
    name: "Nasi Goreng Rempah + Bakso",
    price: "12",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Nasi goreng bumbu rempah hangat dengan topping bakso.",
      en: "Spiced fried rice topped with savory meatballs.",
    },
  },
  {
    id: "nasi-goreng-rempah-ayam",
    name: "Nasi Goreng Rempah + Ayam",
    price: "12",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Nasi goreng bumbu rempah harum dengan topping ayam.",
      en: "Spiced fried rice served with chicken topping.",
    },
  },
  {
    id: "nasi-goreng-rempah-sosis",
    name: "Nasi Goreng Rempah + Sosis",
    price: "10",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Nasi goreng bumbu rempah praktis dengan potongan sosis.",
      en: "Spiced fried rice paired with sliced sausage.",
    },
  },
  {
    id: "ayam-cabe-ijo-nasi",
    name: "Ayam Cabe Ijo + Nasi",
    price: "15",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Ayam gurih dengan sambal cabe ijo segar lengkap bersama nasi hangat.",
      en: "Savory chicken with green chili sambal and warm rice.",
    },
  },
  {
    id: "ayam-sambal-matah-nasi",
    name: "Ayam Sambal Matah + Nasi",
    price: "17",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Ayam dengan sambal matah pedas segar disajikan bersama nasi hangat.",
      en: "Chicken topped with fresh Balinese sambal matah and rice.",
    },
  },
  {
    id: "ayam-geprek-nasi",
    name: "Ayam Geprek + Nasi",
    price: "13",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Ayam crispy geprek sambal pedas lengkap dengan nasi hangat.",
      en: "Crispy smashed chicken with spicy chili paste and rice.",
    },
  },
  {
    id: "ayam-saus-korean-nasi",
    name: "Ayam Saus Korean + Nasi",
    price: "13",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Ayam balut saus ala Korea manis pedas lengkap dengan nasi hangat.",
      en: "Sweet and spicy Korean-style glazed chicken with rice.",
    },
  },
  {
    id: "ayam-asam-manis-nasi",
    name: "Ayam Asam Manis + Nasi",
    price: "17",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Ayam bersaus asam manis segar disajikan bersama nasi hangat.",
      en: "Sweet and sour sauced chicken served with warm rice.",
    },
  },
  {
    id: "ayam-black-paper-nasi",
    name: "Ayam Black Paper + Nasi",
    price: "17",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Ayam saus lada hitam gurih hangat lengkap dengan nasi putih.",
      en: "Savory black pepper chicken served with warm rice.",
    },
  },
  {
    id: "ayam-bakar-nasi",
    name: "Ayam Bakar + Nasi",
    price: "18",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Ayam bakar bumbu meresap disajikan hangat bersama nasi.",
      en: "Grilled marinated chicken served with warm rice.",
    },
  },
  {
    id: "ayam-kalasan-nasi",
    name: "Ayam Kalasan + Nasi",
    price: "16",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Serve",
    description: {
      id: "Ayam goreng kalasan gurih manis lengkap dengan nasi hangat.",
      en: "Kalasan-style savory sweet fried chicken with rice.",
    },
  },
  {
    id: "sop-daging-sapi-nasi",
    name: "Sop Daging Sapi + Nasi",
    price: "27",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Sop daging sapi kuah gurih hangat disajikan lengkap bersama nasi.",
      en: "Warm savory beef soup served with steamed rice.",
    },
  },
  {
    id: "soto-medan-nasi",
    name: "Soto Medan + Nasi",
    price: "18",
    category: "Heavy Meals",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Soto Medan kuah rempah santan gurih lengkap bersama nasi hangat.",
      en: "Rich spiced coconut Medan soto served with warm rice.",
    },
  },

  // COFFEE (13)
  {
    id: "espresso",
    name: "Espresso",
    price: "12",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot",
    description: {
      id: "Ekstrak kopi murni berkarakter pekat dan aromatik.",
      en: "Rich and aromatic single espresso shot.",
    },
  },
  {
    id: "americano",
    name: "Americano",
    price: "13/15",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Espresso dengan air panas atau dingin yang ringan dan bersih.",
      en: "Clean espresso diluted hot or over ice.",
    },
  },
  {
    id: "cappuccino",
    name: "Cappuccino",
    price: "15/17",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Perpaduan seimbang espresso, susu hangat, dan foam lembut.",
      en: "Balanced espresso with steamed milk and soft foam.",
    },
  },
  {
    id: "vietnam-drip",
    name: "Vietnam Drip",
    price: "16",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Kopi seduh filter Vietnam klasik dengan rasa tebal dan manis pas.",
      en: "Classic Vietnamese drip coffee with bold sweet balance.",
    },
  },
  {
    id: "sanger-classic",
    name: "Sanger Classic",
    price: "13/16",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Kopi sanger klasik mantap pilihan untuk sajian panas maupun dingin.",
      en: "Classic robust sanger coffee served hot or iced.",
    },
  },
  {
    id: "kopi-pandan",
    name: "Kopi Pandan",
    price: "16/18",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Kopi susu harum aroma pandan yang lembut dan unik.",
      en: "Smooth milk coffee infused with fragrant pandan notes.",
    },
  },
  {
    id: "kopi-gula-aren",
    name: "Kopi Gula Aren",
    price: "15/17",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Kopi susu berpadu manis legit gula aren pilihan.",
      en: "Creamy milk coffee sweetened with palm sugar.",
    },
  },
  {
    id: "kopi-hazelnut",
    name: "Kopi Hazelnut",
    price: "16/18",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Kopi susu creamy dengan aroma kacang hazelnut panggang.",
      en: "Creamy milk coffee accented with roasted hazelnut.",
    },
  },
  {
    id: "kopi-caramel",
    name: "Kopi Caramel",
    price: "16/18",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Kopi susu lembut dengan sentuhan karamel manis gurih.",
      en: "Smooth milk coffee finished with rich caramel.",
    },
  },
  {
    id: "kopi-susu",
    name: "Kopi Susu",
    price: "16/18",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Kopi susu andalan yang seimbang dan nyaman dinikmati setiap hari.",
      en: "Everyday balanced signature milk coffee.",
    },
  },
  {
    id: "kopi-taro",
    name: "Kopi Taro",
    price: "16/18",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Kombinasi kopi susu dengan rasa taro manis lembut.",
      en: "Milk coffee blended with sweet velvety taro.",
    },
  },
  {
    id: "kopi-matcha",
    name: "Kopi Matcha",
    price: "16/18",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Lapisan kopi susu berpadu matcha creamy yang menyegarkan.",
      en: "Milk coffee layered with creamy earthy matcha.",
    },
  },
  {
    id: "kopi-redvelvet",
    name: "Kopi Redvelvet",
    price: "16/18",
    category: "Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Perpaduan unik kopi susu dan red velvet creamy.",
      en: "Signature milk coffee paired with creamy red velvet.",
    },
  },

  // NON COFFEE (8)
  {
    id: "green-tea",
    name: "Green Tea",
    price: "14/16",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Minuman teh hijau creamy yang ringan dan menenangkan.",
      en: "Light and calming creamy green tea beverage.",
    },
  },
  {
    id: "thai-tea",
    name: "Thai Tea",
    price: "14/16",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Teh Thailand aromatik berpadu susu manis creamy klasik.",
      en: "Classic aromatic Thai tea blended with sweet milk.",
    },
  },
  {
    id: "taro-latte",
    name: "Taro Latte",
    price: "13/15",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Taro manis lembut berpadu susu segar yang creamy.",
      en: "Sweet velvety taro blended with fresh creamy milk.",
    },
  },
  {
    id: "cokelat-latte",
    name: "Cokelat Latte",
    price: "13/15",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Cokelat kental lembut berpadu susu hangat atau dingin.",
      en: "Rich smooth chocolate paired with hot or chilled milk.",
    },
  },
  {
    id: "matcha-latte",
    name: "Matcha Latte",
    price: "13/15",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Matcha creamy lembut berpadu susu putih segar.",
      en: "Creamy matcha balanced with fresh milk.",
    },
  },
  {
    id: "redvelvet-latte",
    name: "Redvelvet Latte",
    price: "13/15",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    badge: "Best Seller",
    temperature: "Hot / Iced",
    description: {
      id: "Susu creamy bernuansa red velvet manis lembut tanpa kopi.",
      en: "Non-coffee creamy red velvet milk drink.",
    },
  },
  {
    id: "lemon-tea",
    name: "Lemon Tea",
    price: "13/16",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Teh segar berpadu perasan lemon asam manis menyegarkan.",
      en: "Crisp tea brightened with tangy lemon notes.",
    },
  },
  {
    id: "tea-lychee",
    name: "Tea Lychee",
    price: "15/17",
    category: "Non Coffee",
    available: true, // ubah ke false jika menu habis
    temperature: "Hot / Iced",
    description: {
      id: "Teh manis wangi dengan kesegaran rasa buah leci.",
      en: "Fragrant sweet tea refreshed with lychee flavor.",
    },
  },

  // MIE (3)
  {
    id: "mie-goreng",
    name: "Mie Goreng",
    price: "12",
    category: "Mie",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Mie goreng hangat bumbu gurih klasik untuk teman nongkrong.",
      en: "Classic savory fried noodles served warm.",
    },
  },
  {
    id: "mie-kuah",
    name: "Mie Kuah",
    price: "12",
    category: "Mie",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Mie kuah hangat berbumbu gurih nyaman dinikmati kapan saja.",
      en: "Comforting warm noodle soup with savory broth.",
    },
  },
  {
    id: "mie-banglades",
    name: "Mie Banglades",
    price: "16",
    category: "Mie",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Mie rempah gurih khas nyemek pedas aromatik.",
      en: "Aromatic spiced semi-dry noodles with rich seasoning.",
    },
  },

  // SNACK (3)
  {
    id: "kentang-goreng",
    name: "Kentang Goreng",
    price: "13",
    category: "Snack",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Kentang goreng renyah gurih cocok untuk camilan santai.",
      en: "Crispy golden french fries made for snacking.",
    },
  },
  {
    id: "jamur-enoki",
    name: "Jamur Enoki",
    price: "18",
    category: "Snack",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Jamur enoki goreng renyah gurih untuk berbagi bersama teman.",
      en: "Crispy fried enoki mushrooms great for sharing.",
    },
  },
  {
    id: "pisang-cokelat-keju",
    name: "Pisang Cokelat Keju",
    price: "15",
    category: "Snack",
    available: true, // ubah ke false jika menu habis
    temperature: "Serve",
    description: {
      id: "Pisang goreng hangat dengan topping cokelat manis dan parutan keju.",
      en: "Warm fried banana topped with chocolate and grated cheese.",
    },
  },
];

const MENU_BY_ID = new Map(MENU_ITEMS.map((item) => [item.id, item]));

/**
 * Menghitung ulang seluruh item & total pembayaran murni dari MENU_ITEMS asli
 * (tidak pernah membaca harga dari HTML/DOM maupun localStorage).
 */
const calculateVerifiedOrder = (
  raw: StoredCartEntry[],
  uniqueCode = 0,
): VerifiedOrder => {
  const items: CartItem[] = [];
  let subtotal = 0;

  for (const entry of raw) {
    if (!entry || typeof entry.itemId !== "string") continue;
    const item = MENU_BY_ID.get(entry.itemId);
    if (!item || !item.available) continue;
    const option = parsePriceOptions(item).find(
      (opt) => opt.variant === entry.variant,
    );
    if (!option) continue;
    const safeQty = Math.min(
      MAX_QTY_PER_ITEM,
      Math.max(1, Math.floor(Number(entry.qty) || 0)),
    );
    if (safeQty <= 0) continue;

    items.push({
      key: `${item.id}__${option.variant}`,
      itemId: item.id,
      name: item.name,
      category: item.category,
      variant: option.variant,
      unitPrice: option.amount,
      qty: safeQty,
    });
    subtotal += option.amount * safeQty;
  }

  const safeUniqueCode =
    Number.isInteger(uniqueCode) && uniqueCode >= 1 && uniqueCode <= 999
      ? uniqueCode
      : 0;

  return {
    items,
    subtotal,
    uniqueCode: safeUniqueCode,
    grandTotal: subtotal + safeUniqueCode,
  };
};

const loadStoredCart = (): StoredCartEntry[] => {
  try {
    const saved = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!saved) return [];
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is StoredCartEntry =>
          entry !== null &&
          typeof entry === "object" &&
          typeof entry.itemId === "string" &&
          (entry.variant === "Hot" ||
            entry.variant === "Iced" ||
            entry.variant === "Serve") &&
          typeof entry.qty === "number",
      )
      .map((entry) => ({
        itemId: entry.itemId,
        variant: entry.variant,
        qty: Math.min(MAX_QTY_PER_ITEM, Math.max(1, Math.floor(entry.qty))),
      }));
  } catch {
    return [];
  }
};

const UI_COPY = {
  id: {
    nav: {
      home: "Beranda",
      reviews: "Ulasan",
      highlights: "Suasana",
      menu: "Menu",
      location: "Lokasi",
      ctaMenu: "Pesan",
    },
    hero: {
      titleLine1: "WARUNGOMAH.ID",
      hoursLabel: "Layanan",
      hoursValue: "Makan di tempat · Ambil sendiri",
      waLabel: "WhatsApp",
      desc: "Ruang santai bernuansa hijau segar di Singaparna untuk menikmati kopi, non-kopi, makanan berat, mie hingga camilan bersama teman.",
      ctaMenu: "LIHAT & PESAN",
      sideLeftLabel: "TARO LATTE",
      sideRightLabel: "RED VELVET LATTE",
    },
    status: {
      openUntil: "Buka sampai jam {time}",
      closedUntil: "Kami sedang tutup, buka lagi jam {time}",
    },
    highlights: {
      title: "Makan kenyang, ngopi santai setiap hari.",
      dayBtn: "Pagi / Siang",
      nightBtn: "Malam / Relax",
    },
    menu: {
      sidebarLabel: "DAFTAR MENU",
      iced: "Dingin",
      hot: "Panas",
      hotOrIced: "Panas / Dingin",
      serve: "Sajian",
      itemsUnit: "item",
      photoSoon: "Foto segera hadir",
      addBtn: "Tambah",
      soldOut: "Habis",
      bestSeller: "Best Seller",
      priceNote: "Harga dalam ribuan Rupiah · Pilih menu untuk pesan langsung.",
    },
    cart: {
      title: "Keranjang & Checkout",
      payTitle: "Pembayaran Pesanan",
      empty: "Keranjang masih kosong. Pilih menu favoritmu terlebih dulu.",
      browseBtn: "Pilih Menu",
      soldOutRemovedNote: "Menu berikut sedang habis dan tidak ikut dihitung:",
      removeSoldOutBtn: "Hapus",
      orderType: "Pilihan Pesanan",
      dineIn: "Makan di tempat",
      takeaway: "Ambil sendiri",
      nameLabel: "Nama Pemesan",
      namePlaceholder: "Contoh: Budi",
      tableLabel: "Nomor Meja",
      tablePlaceholder: "Contoh: 5",
      phoneLabel: "Nomor WA Pemesan",
      phonePlaceholder: "Contoh: 081234567890",
      notesLabel: "Catatan Pesanan (Opsional)",
      notesPlaceholder: "Contoh: less sugar, es sedikit, pedas sedang",
      paymentMethodLabel: "Pilih Metode Pembayaran",
      confirmCheckLabel:
        "Saya memastikan pesanan ini benar dan siap melampirkan bukti pembayaran via WhatsApp.",
      privacyNote:
        "Total harga selalu dihitung ulang otomatis dari data menu resmi. Nama & no. WA tidak disimpan di browser/server.",
      subtotalLabel: "Subtotal Menu",
      uniqueCodeLabel: "Kode Unik (3 digit Order ID)",
      totalLabel: "Total Pembayaran",
      continueBtn: "Lanjut ke Pembayaran",
      closedCheckoutBtn: "Sedang Tutup (Buka jam {time})",
      nameRequired: "Silakan isi nama pemesan terlebih dulu.",
      phoneRequired:
        "Masukkan nomor WhatsApp aktif yang valid (contoh: 081234567890).",
      confirmRequired:
        "Centang konfirmasi pesanan terlebih dulu untuk melanjutkan.",
      orderIdLabel: "Order ID",
      timerLabel: "Selesaikan pembayaran dalam",
      expiredMsg: "Waktu pembayaran habis, silakan pesan ulang",
      payExactNote: "Bayar tepat sejumlah ini ya",
      qrisGuide:
        "Scan kode QRIS di atas memakai aplikasi m-banking atau e-wallet sesuai nominal tepat di atas.",
      qrisMissingTitle: "Gambar QRIS belum dipasang",
      qrisMissingBody:
        "Simpan gambar QRIS asli di folder public/qris.png atau ubah SHOP_CONFIG.payment.qrisImage di bagian atas src/App.tsx.",
      danaMissingBody:
        "Nomor DANA belum diisi. Ubah SHOP_CONFIG.payment.dana.number di bagian atas src/App.tsx.",
      seabankMissingBody:
        "Nomor rekening SeaBank belum diisi. Ubah SHOP_CONFIG.payment.seabank.accountNumber di bagian atas src/App.tsx.",
      accountHolder: "Nama Penerima",
      copyNumber: "Salin Nomor",
      copied: "Nomor tersalin",
      waReminder: "Jangan lupa lampirkan bukti pembayarannya di WhatsApp ya",
      confirmWaBtn: "Saya Sudah Bayar, Kirim Bukti",
      cooldownBtn: "Tunggu {s} dtk sebelum kirim ulang",
      reorderBtn: "Pesan Ulang",
      backEditBtn: "Ubah Pesanan",
      doneClearBtn: "Selesai & Kosongkan Data",
      manualNote:
        "Pesanan mulai diproses setelah dana benar-benar terverifikasi masuk di mutasi QRIS/DANA/SeaBank kasir.",
      floatingLabel: "Keranjang",
    },
    reviews: {
      title: "Google Review",
      reviewsUnit: "ulasan",
      openMaps: "Buka di Google Maps",
    },
    visit: {
      eyebrow: "LOKASI & KONTAK",
      title: "Kunjungi WARUNGOMAH.ID.",
      subtitle:
        "Perum Margamulya Indah, Cikunir, Singaparna — buka setiap hari.",
      addressTitle: "Alamat Kedai",
      copyAddress: "Salin Alamat",
      copied: "Tersalin",
      openMaps: "Petunjuk Arah",
      hoursTitle: "Jam Operasional",
      contactTitle: "Kontak & Sosial Media",
    },
    footer: {
      tagline:
        "Just Quality Coffee — Heavy Meals, Coffee, Non Coffee, Mie & Snack.",
      rights: "© 2027 WARUNGOMAH.ID. Seluruh hak cipta dilindungi.",
    },
  },
  en: {
    nav: {
      home: "Home",
      reviews: "Reviews",
      highlights: "Space",
      menu: "Menu",
      location: "Location",
      ctaMenu: "Order",
    },
    hero: {
      titleLine1: "WARUNGOMAH.ID",
      hoursLabel: "Service",
      hoursValue: "Dine-in · Self Pickup",
      waLabel: "WhatsApp",
      desc: "A fresh green hangout spot in Singaparna for coffee, non-coffee drinks, heavy meals, noodles, and snacks with friends.",
      ctaMenu: "MENU & ORDER",
      sideLeftLabel: "TARO LATTE",
      sideRightLabel: "RED VELVET LATTE",
    },
    status: {
      openUntil: "Open until {time}",
      closedUntil: "We are currently closed, reopening at {time}",
    },
    highlights: {
      title: "Hearty meals & fresh drinks, every day.",
      dayBtn: "Morning / Day",
      nightBtn: "Night / Relax",
    },
    menu: {
      sidebarLabel: "MENU LIST",
      iced: "Iced",
      hot: "Hot",
      hotOrIced: "Hot / Iced",
      serve: "Serve",
      itemsUnit: "items",
      photoSoon: "Photo coming soon",
      addBtn: "Add",
      soldOut: "Habis",
      bestSeller: "Best Seller",
      priceNote: "Prices in thousands IDR · Select an item to order directly.",
    },
    cart: {
      title: "Cart & Checkout",
      payTitle: "Order Payment",
      empty: "Your cart is empty. Pick your favorite menu items first.",
      browseBtn: "Browse Menu",
      soldOutRemovedNote:
        "The following items are sold out and excluded from totals:",
      removeSoldOutBtn: "Remove",
      orderType: "Order Type",
      dineIn: "Dine-in",
      takeaway: "Self Pickup",
      nameLabel: "Customer Name",
      namePlaceholder: "e.g. Budi",
      tableLabel: "Table Number",
      tablePlaceholder: "e.g. 5",
      phoneLabel: "Customer WhatsApp No.",
      phonePlaceholder: "e.g. 081234567890",
      notesLabel: "Order Notes (Optional)",
      notesPlaceholder: "e.g. less sugar, less ice, medium spicy",
      paymentMethodLabel: "Choose Payment Method",
      confirmCheckLabel:
        "I confirm this order is genuine and I am ready to attach payment proof via WhatsApp.",
      privacyNote:
        "Totals are always recalculated from official menu data. Name & WhatsApp number are not saved in browser/server storage.",
      subtotalLabel: "Menu Subtotal",
      uniqueCodeLabel: "Unique Code (3-digit Order ID)",
      totalLabel: "Total Payment",
      continueBtn: "Proceed to Payment",
      closedCheckoutBtn: "Closed (Opens at {time})",
      nameRequired: "Please enter customer name first.",
      phoneRequired:
        "Please enter a valid active WhatsApp number (e.g. 081234567890).",
      confirmRequired: "Please tick the order confirmation checkbox first.",
      orderIdLabel: "Order ID",
      timerLabel: "Complete payment within",
      expiredMsg: "Payment time expired, please reorder",
      payExactNote: "Please pay this exact amount",
      qrisGuide:
        "Scan the QRIS code above using any banking app or e-wallet and transfer the exact amount shown.",
      qrisMissingTitle: "QRIS image not uploaded yet",
      qrisMissingBody:
        "Place your QRIS image at public/qris.png or update SHOP_CONFIG.payment.qrisImage at the top of src/App.tsx.",
      danaMissingBody:
        "DANA number is not configured yet. Update SHOP_CONFIG.payment.dana.number at the top of src/App.tsx.",
      seabankMissingBody:
        "SeaBank account number is not configured yet. Update SHOP_CONFIG.payment.seabank.accountNumber at the top of src/App.tsx.",
      accountHolder: "Recipient Name",
      copyNumber: "Copy Number",
      copied: "Number copied",
      waReminder: "Don't forget to attach your payment receipt in WhatsApp",
      confirmWaBtn: "I've Paid, Send Receipt",
      cooldownBtn: "Wait {s}s before resending",
      reorderBtn: "Reorder",
      backEditBtn: "Edit Order",
      doneClearBtn: "Done & Clear Data",
      manualNote:
        "Orders begin preparation only after incoming funds are verified in the cashier's QRIS/DANA/SeaBank statement.",
      floatingLabel: "Cart",
    },
    reviews: {
      title: "Google Review",
      reviewsUnit: "reviews",
      openMaps: "View on Google Maps",
    },
    visit: {
      eyebrow: "LOCATION & CONTACT",
      title: "Visit WARUNGOMAH.ID.",
      subtitle: "Perum Margamulya Indah, Cikunir, Singaparna — open daily.",
      addressTitle: "Shop Address",
      copyAddress: "Copy Address",
      copied: "Copied",
      openMaps: "Directions",
      hoursTitle: "Opening Hours",
      contactTitle: "Contact & Socials",
    },
    footer: {
      tagline:
        "Just Quality Coffee — Heavy Meals, Coffee, Non Coffee, Noodles & Snacks.",
      rights: "© 2027 WARUNGOMAH.ID. All rights reserved.",
    },
  },
};

function QrisImage({
  missingTitle,
  missingBody,
}: {
  missingTitle: string;
  missingBody: string;
}) {
  const [idx, setIdx] = useState(0);
  const [failedAll, setFailedAll] = useState(false);

  if (failedAll || QRIS_IMAGE_CANDIDATES.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#163826]/25 bg-[#F6F9F2] px-[1.25rem] py-[2rem] text-center">
        <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#163826]/10 text-[#163826]">
          <QrCode className="h-6 w-6" />
        </span>
        <p className="mt-[0.75rem] text-[0.875rem] font-bold text-[#163826]">
          {missingTitle}
        </p>
        <p className="mt-[0.375rem] max-w-xs text-[0.75rem] leading-relaxed text-[#54655C]">
          {missingBody}
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#163826]/15 bg-white p-[0.75rem]">
      <img
        src={QRIS_IMAGE_CANDIDATES[idx]}
        alt={`QRIS ${SHOP_CONFIG.payment.qrisMerchantName}`}
        className="mx-auto max-h-[16rem] w-auto object-contain"
        onError={() => {
          if (idx < QRIS_IMAGE_CANDIDATES.length - 1) {
            setIdx((p) => p + 1);
          } else {
            setFailedAll(true);
          }
        }}
      />
    </div>
  );
}

function WhatsAppIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
    </svg>
  );
}

function InstagramIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      className={className}
    >
      <rect x="3" y="3" width="18" height="18" rx="5" ry="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function TikTokIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

function WordRevealTitle({
  text,
  className = "",
  style,
  as = "h2",
}: {
  text: string;
  className?: string;
  style?: CSSProperties;
  as?: "h1" | "h2" | "p";
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const words = useMemo(() => text.split(" "), [text]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ctx = gsap.context(() => {
      const wordEls = el.querySelectorAll<HTMLElement>("[data-word]");
      gsap.fromTo(
        wordEls,
        { y: 18, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.55,
          stagger: 0.06,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 88%",
            once: true,
          },
        },
      );
    }, containerRef);
    return () => ctx.revert();
  }, [text]);

  const Tag = as;
  return (
    <div ref={containerRef}>
      <Tag className={className} style={style}>
        {words.map((word, idx) => (
          <span key={`${word}-${idx}`} data-word="" className="inline-block">
            {word}
            {idx < words.length - 1 ? "\u00A0" : ""}
          </span>
        ))}
      </Tag>
    </div>
  );
}

function CategoryIcon({
  category,
  className,
}: {
  category: MenuCategory;
  className?: string;
}) {
  if (category === "Non Coffee") return <CupSoda className={className} />;
  if (category === "Coffee") return <Coffee className={className} />;
  if (category === "Snack") return <Cookie className={className} />;
  return <Utensils className={className} />;
}

function HighlightIcon({
  id,
  className,
}: {
  id: HighlightPillar["id"];
  className?: string;
}) {
  if (id === "minuman") return <Coffee className={className} />;
  if (id === "makanan") return <Utensils className={className} />;
  return <Clock className={className} />;
}

function HighlightImage({
  pillar,
  mode,
  lang,
}: {
  pillar: HighlightPillar;
  mode: "day" | "night";
  lang: Lang;
}) {
  const sources =
    mode === "day" ? pillar.morningSources : pillar.eveningSources;
  const [idx, setIdx] = useState(0);
  const [exhausted, setExhausted] = useState(false);

  useEffect(() => {
    setIdx(0);
    setExhausted(false);
  }, [pillar.id, mode]);

  if (exhausted || sources.length === 0) {
    return (
      <div
        className={`flex h-full w-full flex-col items-center justify-center p-[1.5rem] text-center transition-colors duration-1000 ${
          mode === "night" ? "text-[#E6ECE1]" : "text-[#1E352B]"
        }`}
        style={{
          background:
            mode === "night"
              ? "radial-gradient(ellipse 80% 80% at 50% 40%, #274836 0%, #183024 65%, #112219 100%)"
              : "radial-gradient(ellipse 80% 80% at 50% 40%, #FFFFFF 0%, #EDF4E6 60%, #D5E6C9 100%)",
        }}
      >
        <span
          className={`inline-flex h-14 w-14 items-center justify-center rounded-full border transition-colors duration-1000 ${
            mode === "night"
              ? "border-white/15 bg-white/10 text-[#C5DFB6]"
              : "border-[#1E352B]/15 bg-white/85 text-[#2E5939]"
          }`}
        >
          <HighlightIcon id={pillar.id} className="h-6 w-6" />
        </span>
        <p className="mt-[0.75rem] font-serif text-[1rem] font-semibold leading-snug">
          {pillar.title[lang]}
        </p>
      </div>
    );
  }

  return (
    <img
      src={sources[idx]}
      alt={pillar.title[lang]}
      loading="lazy"
      decoding="async"
      className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
      onError={() => {
        if (idx < sources.length - 1) {
          setIdx((p) => p + 1);
        } else {
          setExhausted(true);
        }
      }}
    />
  );
}

function MenuSquareImage({
  item,
  emptyLabel,
}: {
  item: MenuItem;
  emptyLabel: string;
}) {
  const sources = useMemo(() => getMenuSources(item), [item]);
  const [idx, setIdx] = useState(0);
  const [exhausted, setExhausted] = useState(false);

  useEffect(() => {
    setIdx(0);
    setExhausted(false);
  }, [item.id]);

  if (exhausted || sources.length === 0) {
    return (
      <div
        className={`flex h-full w-full flex-col items-center justify-center p-[1.5rem] text-center text-[#1E352B] transition ${
          item.available ? "" : "opacity-60 grayscale"
        }`}
        style={{
          background:
            "radial-gradient(ellipse 75% 75% at 50% 45%, #FFFFFF 0%, #EDF4E6 60%, #D5E6C9 100%)",
        }}
      >
        <span className="inline-flex h-16 w-16 items-center justify-center rounded-full border border-[#1E352B]/15 bg-white/80">
          <CategoryIcon
            category={item.category}
            className="h-7 w-7 text-[#2E5939]"
          />
        </span>
        <p className="mt-[1rem] max-w-[85%] font-serif text-[1.125rem] font-semibold leading-snug text-[#1E352B]">
          {item.name}
        </p>
        <span className="mt-[0.5rem] rounded-full bg-[#1E352B]/10 px-[0.75rem] py-[0.25rem] text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-[#2E5939]">
          {emptyLabel}
        </span>
      </div>
    );
  }

  const src = sources[idx];
  const isCutout = src === "/hero-matcha.png";

  return (
    <div
      className={`h-full w-full transition ${
        item.available ? "" : "opacity-60 grayscale"
      }`}
      style={
        isCutout
          ? {
              background:
                "radial-gradient(ellipse 72% 72% at 50% 55%, #FFFFFF 0%, #DDF0CE 55%, #8CC074 100%)",
            }
          : undefined
      }
    >
      <img
        src={src}
        alt={item.name}
        loading="lazy"
        decoding="async"
        className={`h-full w-full ${
          isCutout
            ? "object-contain object-bottom p-[0.75rem]"
            : "object-cover object-center"
        }`}
        onError={() => {
          if (idx < sources.length - 1) {
            setIdx((p) => p + 1);
          } else {
            setExhausted(true);
          }
        }}
      />
    </div>
  );
}

function SmartImage({
  sources,
  alt,
  className,
  style,
  loading = "lazy",
}: {
  sources: readonly string[];
  alt: string;
  className?: string;
  style?: CSSProperties;
  loading?: "eager" | "lazy";
}) {
  const [idx, setIdx] = useState(0);
  const key = sources[0];
  useEffect(() => {
    setIdx(0);
  }, [key]);
  const src = sources[Math.min(idx, sources.length - 1)];
  return (
    <img
      src={src}
      alt={alt}
      loading={loading}
      decoding="async"
      style={style}
      className={className}
      onError={() => {
        if (idx < sources.length - 1) setIdx((p) => p + 1);
      }}
    />
  );
}

// Logo bulat putih bersih memakai object-contain tanpa scale transform agar garis tidak pecah
function LogoMark({ className = "h-11 w-11" }: { className?: string }) {
  const [idx, setIdx] = useState(0);
  const [failedAll, setFailedAll] = useState(false);

  if (failedAll) {
    return (
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-full border border-[#163826]/15 bg-white text-[0.75rem] font-extrabold tracking-widest text-[#163826] shadow-sm ${className}`}
      >
        W
      </span>
    );
  }

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white p-[0.125rem] shadow-sm ring-1 ring-[#163826]/10 ${className}`}
    >
      <img
        src={LOGO_CANDIDATES[idx]}
        alt="Logo WARUNGOMAH.ID"
        loading="eager"
        decoding="async"
        className="h-full w-full object-contain object-center"
        onError={() => {
          if (idx < LOGO_CANDIDATES.length - 1) {
            setIdx((p) => p + 1);
          } else {
            setFailedAll(true);
          }
        }}
      />
    </span>
  );
}

function CustomerApp() {
  const [lang, setLang] = useState<Lang>("id");
  const [mode, setMode] = useState<"day" | "night">("day");
  const [prevMode, setPrevMode] = useState<"day" | "night">("day");
  const [rippleKey, setRippleKey] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [activeCategory, setActiveCategory] =
    useState<MenuCategory>("Heavy Meals");
  const [activeItemIdx, setActiveItemIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const [copiedPayKey, setCopiedPayKey] = useState<PaymentMethod | null>(null);
  const [expandedReviewId, setExpandedReviewId] = useState<string | null>(null);

  // Cart di localStorage HANYA menyimpan id menu, varian, dan jumlah (TANPA harga & data pribadi)
  const [storedCart, setStoredCart] =
    useState<StoredCartEntry[]>(loadStoredCart);

  // Waktu aktual untuk cek jam operasional otomatis & timer pembayaran 15 menit
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Data checkout & pembayaran hanya disimpan di memori sementara tab
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<"cart" | "payment">("cart");
  const [orderType, setOrderType] = useState<OrderType>("dine-in");
  const [customerName, setCustomerName] = useState("");
  const [tableNo, setTableNo] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("qris");
  const [orderConfirmed, setOrderConfirmed] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [orderError, setOrderError] = useState("");
  const [orderCode, setOrderCode] = useState("");
  const [orderUniqueCode, setOrderUniqueCode] = useState(0);
  const [paymentExpiresAt, setPaymentExpiresAt] = useState<number | null>(null);
  const [lastOrderSignature, setLastOrderSignature] = useState("");
  const [waCooldown, setWaCooldown] = useState(0);
  const [menuItems, setMenuItems] = useState<MenuItem[]>(MENU_ITEMS);
  const [totalMeja, setTotalMeja] = useState<number>(SHOP_CONFIG.totalMeja);
  const [tableTouched, setTableTouched] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [serverOrder, setServerOrder] = useState<ServerOrder | null>(null);
  const [paidPopupOrder, setPaidPopupOrder] = useState<ServerOrder | null>(
    null,
  );

  const heroRef = useRef<HTMLElement>(null);
  const lenisRef = useRef<Lenis | null>(null);
  const lockRef = useRef(false);
  const t = UI_COPY[lang];
  const branch = BRANCHES[0];

  const menuById = useMemo(
    () => new Map(menuItems.map((item) => [item.id, item])),
    [menuItems],
  );

  // Sinkronisasi menu & total meja dari Supabase (real-time)
  useEffect(() => {
    if (!supabase) return;
    const client = supabase;
    const load = async () => {
      const [{ data: rows }, { data: settings }] = await Promise.all([
        client
          .from("menus")
          .select("*")
          .order("sort_order", { ascending: true }),
        client.rpc("get_public_settings"),
      ]);
      if (Array.isArray(rows) && rows.length > 0) {
        setMenuItems((rows as MenuRow[]).map(mapRowToMenuItem));
      }
      if (
        settings &&
        typeof (settings as { total_meja?: number }).total_meja === "number"
      ) {
        setTotalMeja((settings as { total_meja: number }).total_meja);
      }
    };
    void load();

    const channel = client
      .channel("menus-live-updates")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "menus" },
        (payload) => {
          const updated = payload.new as MenuRow;
          if (updated?.id) {
            setMenuItems((prev) =>
              prev.map((m) =>
                m.id === updated.id ? mapRowToMenuItem(updated) : m,
              ),
            );
          }
        },
      )
      .subscribe();

    return () => {
      void client.removeChannel(channel);
    };
  }, []);

  const categoryItems = useMemo(
    () => menuItems.filter((item) => item.category === activeCategory),
    [menuItems, activeCategory],
  );
  const activeItem = categoryItems[activeItemIdx] ?? categoryItems[0];

  // Menu yang tersimpan di cart lama namun statusnya diubah menjadi Habis (available: false)
  const soldOutInCartEntries = useMemo(
    () =>
      storedCart.filter((entry) => {
        const item = menuById.get(entry.itemId);
        return item && !item.available;
      }),
    [storedCart],
  );

  // Selalu hitung ulang harga & total dari MENU_ITEMS asli
  const verifiedOrder = useMemo(
    () =>
      calculateVerifiedOrder(
        storedCart,
        checkoutStep === "payment" ? orderUniqueCode : 0,
      ),
    [storedCart, checkoutStep, orderUniqueCode],
  );

  const totalItems = useMemo(
    () => verifiedOrder.items.reduce((sum, entry) => sum + entry.qty, 0),
    [verifiedOrder.items],
  );

  const shopStatus = useMemo(() => getShopOpenStatus(new Date(nowMs)), [nowMs]);

  const remainingSeconds =
    paymentExpiresAt !== null
      ? Math.max(0, Math.ceil((paymentExpiresAt - nowMs) / 1000))
      : 0;
  const isPaymentExpired =
    checkoutStep === "payment" &&
    paymentExpiresAt !== null &&
    remainingSeconds <= 0;

  const hasCustomerName = sanitizeText(customerName, 50).length > 0;
  const hasCustomerPhone = customerPhone.trim().length > 0;
  const isCheckoutButtonDisabled =
    !shopStatus.isOpen ||
    verifiedOrder.items.length === 0 ||
    !hasCustomerName ||
    !hasCustomerPhone;

  useEffect(() => {
    document.title = "WARUNGOMAH.ID — Just Quality Coffee";
    try {
      for (const oldKey of LEGACY_CART_STORAGE_KEYS) {
        window.localStorage.removeItem(oldKey);
      }
    } catch {
      // Abaikan jika localStorage diblokir browser
    }
    const fontId = "warungomah-barlow-condensed-font";
    if (!document.getElementById(fontId)) {
      const link = document.createElement("link");
      link.id = fontId;
      link.rel = "stylesheet";
      link.href =
        "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700;800;900&display=swap";
      document.head.appendChild(link);
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(storedCart));
    } catch {
      // Abaikan jika penyimpanan browser tidak tersedia
    }
  }, [storedCart]);

  // Sinkronisasi jam operasional (setiap 30 dtk) & timer pembayaran (setiap 1 dtk saat aktif)
  useEffect(() => {
    const intervalMs =
      cartOpen && checkoutStep === "payment" && paymentExpiresAt !== null
        ? 1000
        : 30000;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, intervalMs);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [cartOpen, checkoutStep, paymentExpiresAt]);

  useEffect(() => {
    if (waCooldown <= 0) return;
    const timer = window.setTimeout(() => {
      setWaCooldown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [waCooldown]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 40);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const lenis = new Lenis({ duration: 0.95, smoothWheel: true });
    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);
    const raf = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(raf);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, []);

  useEffect(() => {
    const lenis = lenisRef.current;
    if (cartOpen) {
      lenis?.stop();
    } else {
      lenis?.start();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCartOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      lenis?.start();
    };
  }, [cartOpen]);

  useEffect(() => {
    if (!heroRef.current) return;
    const mm = gsap.matchMedia();
    mm.add("(min-width: 768px)", () => {
      gsap.to(".hero-parallax-main", {
        y: 18,
        scrollTrigger: {
          trigger: heroRef.current,
          start: "top top",
          end: "bottom top",
          scrub: true,
        },
      });
    });
    return () => mm.revert();
  }, []);

  const handleNavClick = (
    e: MouseEvent<HTMLAnchorElement>,
    targetId: string,
  ) => {
    e.preventDefault();
    const lenis = lenisRef.current;

    if (targetId === "#home") {
      if (lenis) {
        lenis.scrollTo(0, {
          duration: 1.15,
          easing: (x: number) => 1 - Math.pow(1 - x, 3),
        });
      } else {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      window.history.replaceState(null, "", targetId);
      return;
    }

    const el = document.querySelector<HTMLElement>(targetId);
    if (!el) return;

    if (lenis) {
      lenis.scrollTo(el, {
        offset: -68,
        duration: 1.15,
        easing: (x: number) => 1 - Math.pow(1 - x, 3),
      });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    window.history.replaceState(null, "", targetId);
  };

  const handleModeChange = (next: "day" | "night") => {
    if (next === mode) return;
    setPrevMode(mode);
    setMode(next);
    setRippleKey((k) => k + 1);
  };

  const handleCategoryChange = (cat: MenuCategory) => {
    setActiveCategory(cat);
    setActiveItemIdx(0);
  };

  const stepItem = (dir: -1 | 1) => {
    if (lockRef.current || categoryItems.length <= 1) return;
    lockRef.current = true;
    setActiveItemIdx(
      (prev) => (prev + dir + categoryItems.length) % categoryItems.length,
    );
    window.setTimeout(() => {
      lockRef.current = false;
    }, MENU_SLIDE_COOLDOWN_MS);
  };

  const tempLabel = (temp: MenuItem["temperature"]) => {
    if (temp === "Iced") return t.menu.iced;
    if (temp === "Hot") return t.menu.hot;
    if (temp === "Hot / Iced") return t.menu.hotOrIced;
    return t.menu.serve;
  };

  const addToCart = (item: MenuItem, option: PriceOption) => {
    if (!item.available) return;
    setStoredCart((prev) => {
      const existing = prev.find(
        (entry) => entry.itemId === item.id && entry.variant === option.variant,
      );
      if (existing) {
        return prev.map((entry) =>
          entry.itemId === item.id && entry.variant === option.variant
            ? { ...entry, qty: Math.min(MAX_QTY_PER_ITEM, entry.qty + 1) }
            : entry,
        );
      }
      return [...prev, { itemId: item.id, variant: option.variant, qty: 1 }];
    });
    if (checkoutStep === "payment") {
      setCheckoutStep("cart");
    }
  };

  const updateCartQty = (
    itemId: string,
    variant: VariantKey,
    delta: number,
  ) => {
    const item = menuById.get(itemId);
    if (delta > 0 && (!item || !item.available)) return;
    setStoredCart((prev) =>
      prev
        .map((entry) =>
          entry.itemId === itemId && entry.variant === variant
            ? { ...entry, qty: Math.min(MAX_QTY_PER_ITEM, entry.qty + delta) }
            : entry,
        )
        .filter((entry) => entry.qty > 0),
    );
  };

  const removeFromCart = (itemId: string, variant: VariantKey) => {
    setStoredCart((prev) =>
      prev.filter(
        (entry) => !(entry.itemId === itemId && entry.variant === variant),
      ),
    );
  };

  const removeSoldOutItems = () => {
    setStoredCart((prev) =>
      prev.filter((entry) => menuById.get(entry.itemId)?.available),
    );
  };

  const handleOpenCart = () => {
    setNowMs(Date.now());
    setOrderError("");
    setCartOpen(true);
  };

  const handleProceedPayment = async () => {
    // Cek jam operasional terbaru sebelum memproses checkout
    const currentStatus = getShopOpenStatus(new Date());
    if (!currentStatus.isOpen) {
      setNowMs(Date.now());
      setOrderError(
        t.status.closedUntil.replace("{time}", currentStatus.openLabel),
      );
      return;
    }

    // Jebakan bot otomatis (honeypot)
    if (honeypot.trim().length > 0) return;

    // Hitung ulang menu asli (pastikan minimal 1 menu tersedia)
    const freshCheck = calculateVerifiedOrder(storedCart, 0);
    if (freshCheck.items.length === 0) return;

    const cleanName = sanitizeText(customerName, 50);
    if (cleanName.length === 0) {
      setOrderError(t.cart.nameRequired);
      return;
    }

    const normalizedPhone = normalizeIndoWhatsApp(customerPhone);
    if (!normalizedPhone) {
      setOrderError(t.cart.phoneRequired);
      return;
    }

    if (orderType === "dine-in") {
      setTableTouched(true);
      if (validateTableNumber(tableNo, totalMeja) === null) {
        setOrderError("Nomor meja tidak valid");
        return;
      }
    }

    if (!orderConfirmed) {
      setOrderError(t.cart.confirmRequired);
      return;
    }

    const cleanTable = sanitizeText(tableNo, 12);
    const cleanNotes = sanitizeText(orderNotes, 200);
    const now = Date.now();

    if (supabase) {
      setSubmittingOrder(true);
      setOrderError("");
      const { data, error } = await supabase.rpc("create_order", {
        p_customer_name: cleanName,
        p_customer_phone: normalizedPhone,
        p_order_type: orderType,
        p_table_no: orderType === "dine-in" ? cleanTable : "",
        p_items: freshCheck.items.map((entry) => ({
          item_id: entry.itemId,
          variant: entry.variant,
          qty: entry.qty,
        })),
        p_payment_method: paymentMethod,
        p_notes: cleanNotes,
      });
      setSubmittingOrder(false);
      if (error || !data) {
        setOrderError(error?.message || "Gagal menyimpan pesanan.");
        return;
      }
      const created = data as ServerOrder;
      setServerOrder(created);
      setOrderCode(created.order_code);
      setOrderUniqueCode(created.unique_code);
      setPaymentMethod(created.payment_method);
      setPaymentExpiresAt(now + SHOP_CONFIG.paymentTimerMinutes * 60 * 1000);
      setNowMs(now);
      setCheckoutStep("payment");
      return;
    }

    const signature = JSON.stringify({
      items: freshCheck.items.map((entry) => [
        entry.itemId,
        entry.variant,
        entry.qty,
      ]),
      name: cleanName,
      phone: normalizedPhone,
      type: orderType,
      table: orderType === "dine-in" ? cleanTable : "",
      notes: cleanNotes,
    });

    const timerExpiredOrMissing =
      paymentExpiresAt === null || paymentExpiresAt <= now;

    setNowMs(now);
    setOrderError("");

    if (
      !orderCode ||
      signature !== lastOrderSignature ||
      timerExpiredOrMissing
    ) {
      const generated = generateOrderIdentity();
      setOrderCode(generated.orderCode);
      setOrderUniqueCode(generated.uniqueCode);
      setPaymentExpiresAt(now + SHOP_CONFIG.paymentTimerMinutes * 60 * 1000);
      setLastOrderSignature(signature);
    }

    setCheckoutStep("payment");
  };

  /**
   * Membangun URL WhatsApp admin dengan harga & total yang DIHITUNG ULANG
   * langsung dari MENU_ITEMS asli + kode unik 3 digit dari Order ID.
   */
  const buildWhatsAppOrderUrl = () => {
    const cleanName = sanitizeText(customerName, 50);
    const normalizedPhone = normalizeIndoWhatsApp(customerPhone) ?? "";
    const waDisplay = normalizedPhone
      ? formatWaLocalDisplay(normalizedPhone)
      : "";
    const cleanTable = sanitizeText(tableNo, 12);
    const cleanNotes = sanitizeText(orderNotes, 200);

    // Hitung ulang sekali lagi murni dari data menu asli (anti inspect element)
    const trustedOrder = calculateVerifiedOrder(storedCart, orderUniqueCode);

    const pesananText =
      orderType === "dine-in"
        ? cleanTable
          ? `Makan di tempat, Meja ${cleanTable}`
          : "Makan di tempat"
        : "Ambil sendiri";

    const lines = [
      `Halo kak, saya sudah bayar.`,
      `Order ID: ${orderCode}`,
      `Nama: ${cleanName}`,
      `No WA: ${waDisplay}`,
      `Pesanan: ${pesananText}`,
      ...trustedOrder.items.map((entry) => {
        const varText =
          entry.variant === "Serve"
            ? ""
            : ` (${variantLabel(entry.variant, "id").toLowerCase()})`;
        return `- ${entry.name} x${entry.qty}${varText} = ${formatRupiah(
          entry.unitPrice * entry.qty,
        )}`;
      }),
      `Metode bayar: ${paymentMethodLabel(paymentMethod)}`,
      `Total dibayar: ${formatRupiah(trustedOrder.grandTotal)} (sudah termasuk kode unik)`,
      `Catatan: ${cleanNotes || "-"}`,
      `Berikut bukti pembayarannya ya kak.`,
    ];

    return `https://wa.me/${CLEAN_ADMIN_WA}?text=${encodeURIComponent(
      lines.join("\n"),
    )}`;
  };

  const handleConfirmWaClick = (e: MouseEvent<HTMLAnchorElement>) => {
    const now = Date.now();
    if (
      waCooldown > 0 ||
      !normalizeIndoWhatsApp(customerPhone) ||
      paymentExpiresAt === null ||
      now >= paymentExpiresAt
    ) {
      e.preventDefault();
      setNowMs(now);
      return;
    }
    setWaCooldown(WA_RESEND_COOLDOWN_SEC);
    if (serverOrder) {
      const snap: ServerOrder = {
        ...serverOrder,
        payment_method: paymentMethod,
      };
      window.setTimeout(() => {
        setPaidPopupOrder(snap);
        setStoredCart([]);
        setCustomerName("");
        setCustomerPhone("");
        setOrderNotes("");
        setTableNo("");
        setTableTouched(false);
        setOrderConfirmed(false);
        setServerOrder(null);
        setOrderCode("");
        setOrderUniqueCode(0);
        setPaymentExpiresAt(null);
        setCheckoutStep("cart");
        setCartOpen(false);
      }, 120);
    }
  };

  const handleReorderReset = () => {
    setOrderCode("");
    setOrderUniqueCode(0);
    setPaymentExpiresAt(null);
    setLastOrderSignature("");
    setOrderError("");
    setCheckoutStep("cart");
  };

  const handleCopyAddress = async () => {
    const ok = await copyTextToClipboard(branch.address);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleCopyPaymentNumber = async (
    method: PaymentMethod,
    value: string,
  ) => {
    if (!isConfiguredValue(value)) return;
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedPayKey(method);
      window.setTimeout(() => setCopiedPayKey(null), 2200);
    }
  };

  // Kosongkan keranjang & seluruh data pribadi dari memori tab
  const handleFinishOrder = () => {
    setStoredCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setOrderNotes("");
    setTableNo("");
    setOrderConfirmed(false);
    setOrderCode("");
    setOrderUniqueCode(0);
    setPaymentExpiresAt(null);
    setLastOrderSignature("");
    setOrderError("");
    setCheckoutStep("cart");
    setCartOpen(false);
  };

  const statusText = shopStatus.isOpen
    ? t.status.openUntil.replace("{time}", shopStatus.closeLabel)
    : t.status.closedUntil.replace("{time}", shopStatus.openLabel);

  const normalizedDisplayPhone = normalizeIndoWhatsApp(customerPhone);

  return (
    <div className="min-h-screen w-full overflow-x-clip bg-[#F6F5F0] text-[1rem] text-[#1E352B] selection:bg-[#7B9A6E]/30">
      {/* NAVBAR */}
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
          scrolled
            ? "border-b border-white/15 bg-[#163826]/95 py-[0.75rem] backdrop-blur-md"
            : "bg-transparent py-[1rem] md:py-[1.25rem]"
        }`}
      >
        <div className="mx-auto flex w-[92%] max-w-7xl items-center justify-between md:grid md:grid-cols-[1fr_auto_1fr]">
          <a
            href="#home"
            onClick={(e) => handleNavClick(e, "#home")}
            className={`flex w-fit items-center gap-[0.625rem] whitespace-nowrap text-[0.9375rem] font-extrabold tracking-[0.12em] transition sm:text-[1.0625rem] md:justify-self-start ${
              scrolled ? "text-white" : "text-[#143623]"
            }`}
          >
            <LogoMark className="h-11 w-11" />
            <span>{WARUNGOMAH_INFO.brandName}</span>
          </a>

          <nav
            className={`hidden items-center gap-[1.25rem] text-[0.875rem] font-semibold transition md:flex md:justify-self-center lg:gap-[2rem] ${
              scrolled ? "text-white/90" : "text-[#143623]"
            }`}
          >
            <a
              href="#home"
              onClick={(e) => handleNavClick(e, "#home")}
              className={`transition ${scrolled ? "hover:text-white" : "hover:text-[#3A7D39]"}`}
            >
              {t.nav.home}
            </a>
            <a
              href="#reviews"
              onClick={(e) => handleNavClick(e, "#reviews")}
              className={`transition ${scrolled ? "hover:text-white" : "hover:text-[#3A7D39]"}`}
            >
              {t.nav.reviews}
            </a>
            <a
              href="#highlights"
              onClick={(e) => handleNavClick(e, "#highlights")}
              className={`transition ${scrolled ? "hover:text-white" : "hover:text-[#3A7D39]"}`}
            >
              {t.nav.highlights}
            </a>
            <a
              href="#menu"
              onClick={(e) => handleNavClick(e, "#menu")}
              className={`transition ${scrolled ? "hover:text-white" : "hover:text-[#3A7D39]"}`}
            >
              {t.nav.menu}
            </a>
            <a
              href="#location"
              onClick={(e) => handleNavClick(e, "#location")}
              className={`transition ${scrolled ? "hover:text-white" : "hover:text-[#3A7D39]"}`}
            >
              {t.nav.location}
            </a>
          </nav>

          <div className="flex items-center gap-[0.5rem] md:justify-self-end">
            <div
              className={`flex items-center rounded-md bg-white/95 p-[0.125rem] text-[0.6875rem] font-bold ${
                scrolled ? "" : "border border-[#163826]/15"
              }`}
            >
              <button
                onClick={() => setLang("id")}
                className={`rounded px-[0.5rem] py-[0.25rem] transition ${lang === "id" ? "bg-[#163826] text-white" : "text-[#163826]"}`}
              >
                ID
              </button>
              <button
                onClick={() => setLang("en")}
                className={`rounded px-[0.5rem] py-[0.25rem] transition ${lang === "en" ? "bg-[#163826] text-white" : "text-[#163826]"}`}
              >
                EN
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenCart}
              aria-label={t.cart.title}
              className={`relative inline-flex min-h-[40px] items-center justify-center rounded-lg border px-[0.625rem] py-[0.5rem] transition ${
                scrolled
                  ? "border-white/25 bg-white/10 text-white hover:bg-white/20"
                  : "border-[#163826]/15 bg-white/90 text-[#143623] hover:bg-white"
              }`}
            >
              <ShoppingBag className="h-4 w-4" />
              {totalItems > 0 && (
                <span className="ml-[0.375rem] inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-[#C4FF00] px-[0.25rem] text-[0.6875rem] font-extrabold text-[#143623]">
                  {totalItems}
                </span>
              )}
            </button>

            <a
              href="#menu"
              onClick={(e) => handleNavClick(e, "#menu")}
              className="hidden items-center justify-center whitespace-nowrap rounded-lg border border-[#143623]/20 bg-[#C4FF00] px-[1.125rem] py-[0.5rem] text-[0.875rem] font-extrabold text-[#143623] shadow-sm transition hover:bg-[#D2FF33] sm:inline-flex"
            >
              {t.nav.ctaMenu}
            </a>
          </div>
        </div>
      </header>

      {/* HERO / BERANDA */}
      <section
        id="home"
        ref={heroRef}
        className="relative flex min-h-[100svh] w-[100vw] flex-col overflow-hidden pt-[5.25rem] sm:pt-[6rem]"
        style={{
          backgroundColor: "#EBF5E2",
          backgroundImage: [
            "radial-gradient(ellipse 68% 64% at 4% 96%, #FFFFFF 0%, #F7FBF3 42%, rgba(255,255,255,0) 76%)",
            "radial-gradient(ellipse 64% 62% at 98% 6%, #FFFFFF 0%, #F6FAF1 36%, rgba(255,255,255,0) 74%)",
            "radial-gradient(ellipse 52% 48% at 34% 4%, #62A948 0%, #7CBF5F 45%, rgba(124,191,95,0) 80%)",
            "radial-gradient(ellipse 54% 58% at 10% 34%, #8EC872 0%, rgba(142,200,114,0) 72%)",
            "radial-gradient(ellipse 62% 58% at 64% 56%, #BFE1A4 0%, #D2EBC0 45%, rgba(210,235,192,0) 78%)",
          ].join(", "),
        }}
      >
        <div className="relative z-10 mx-auto w-[92%] max-w-[1440px] pt-[0.5rem] text-center sm:pt-[1rem]">
          <h1
            className="select-none font-black uppercase tracking-[-0.015em] text-[#143623]"
            style={{
              fontFamily:
                "'Barlow Condensed', 'Oswald', 'Arial Narrow', Impact, sans-serif",
              fontSize: "clamp(2.85rem, min(11.5vw, 18vh), 10.5rem)",
              lineHeight: 0.9,
            }}
          >
            <span className="block whitespace-nowrap">{t.hero.titleLine1}</span>
          </h1>
        </div>

        {/* PITA / BENANG DARI public/pita.png */}
        <img
          src="/pita.png"
          alt=""
          aria-hidden="true"
          loading="eager"
          decoding="async"
          className="pointer-events-none absolute left-1/2 top-[52%] z-[5] h-auto w-[140%] max-w-none -translate-x-1/2 -translate-y-1/2 select-none sm:w-[115%] md:top-[50%] lg:w-full"
          style={{
            filter: "drop-shadow(0 10px 18px rgba(20,54,35,0.14))",
          }}
        />

        {/* TARO LATTE KIRI */}
        <div className="pointer-events-none absolute bottom-0 left-1/2 z-[15] -translate-x-[calc(50%+140px)] sm:-translate-x-[calc(50%+215px)] lg:-translate-x-[calc(50%+245px)] xl:-translate-x-[calc(50%+300px)]">
          <div className="relative flex flex-col items-center">
            <span className="relative z-30 mb-0 hidden translate-y-4 rounded-full border border-white/30 bg-[#143623]/85 px-[0.875rem] py-[0.25rem] text-[0.625rem] font-bold tracking-[0.16em] text-white backdrop-blur-sm md:inline-block lg:translate-y-6">
              {t.hero.sideLeftLabel}
            </span>
            <div className="relative aspect-square w-[12.5rem] translate-y-[24%] sm:w-[18rem] lg:w-[22rem] xl:w-[26rem]">
              <SmartImage
                sources={SIDE_COFFEE_LEFT_CANDIDATES}
                alt={t.hero.sideLeftLabel}
                loading="eager"
                className="h-full w-full origin-bottom -rotate-6 scale-[1.18] object-contain object-bottom"
                style={{
                  filter: "drop-shadow(0 14px 20px rgba(20,54,35,0.22))",
                }}
              />
            </div>
          </div>
        </div>

        {/* MATCHA LATTE TENGAH */}
        <div className="pointer-events-none absolute bottom-0 left-1/2 z-20 -translate-x-1/2">
          <div className="hero-parallax-main">
            <div className="relative h-[54svh] w-[20rem] translate-y-[10%] sm:h-[58svh] sm:w-[27rem] lg:h-[62svh] lg:w-[33rem] xl:h-[64svh] xl:w-[39rem]">
              <SmartImage
                sources={HERO_MATCHA_CANDIDATES}
                alt="Matcha Latte WARUNGOMAH.ID"
                loading="eager"
                className="h-full w-full origin-bottom scale-[1.14] object-contain object-bottom"
                style={{
                  filter: "drop-shadow(0 16px 24px rgba(20,54,35,0.24))",
                }}
              />
            </div>
          </div>
        </div>

        {/* RED VELVET LATTE KANAN */}
        <div className="pointer-events-none absolute bottom-0 left-1/2 z-[15] translate-x-[calc(-50%+140px)] sm:translate-x-[calc(-50%+215px)] lg:translate-x-[calc(-50%+245px)] xl:translate-x-[calc(-50%+300px)]">
          <div className="relative flex flex-col items-center">
            <span className="relative z-30 mb-0 hidden translate-y-4 rounded-full border border-white/30 bg-[#143623]/85 px-[0.875rem] py-[0.25rem] text-[0.625rem] font-bold tracking-[0.16em] text-white backdrop-blur-sm md:inline-block lg:translate-y-6">
              {t.hero.sideRightLabel}
            </span>
            <div className="relative aspect-square w-[12.5rem] translate-y-[24%] sm:w-[18rem] lg:w-[22rem] xl:w-[26rem]">
              <SmartImage
                sources={SIDE_COFFEE_RIGHT_CANDIDATES}
                alt={t.hero.sideRightLabel}
                loading="eager"
                className="h-full w-full origin-bottom rotate-6 scale-[1.18] object-contain object-bottom"
                style={{
                  filter: "drop-shadow(0 14px 20px rgba(20,54,35,0.22))",
                }}
              />
            </div>
          </div>
        </div>

        {/* Info Sudut Bawah Kiri (Desktop) */}
        <div className="absolute bottom-[1.75rem] left-[1.25rem] z-30 hidden max-w-[15rem] flex-col gap-[0.75rem] rounded-2xl border border-[#163826]/15 bg-white/85 p-[1rem] text-[#143623] backdrop-blur-md lg:flex xl:left-[2.5rem] xl:max-w-[16rem]">
          <div className="flex items-center gap-[0.75rem]">
            <LogoMark className="h-12 w-12" />
            <div className="min-w-0">
              <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-[#143623]/70">
                {WARUNGOMAH_INFO.legalName}
              </p>
              <p className="truncate text-[0.75rem] font-bold text-[#143623]">
                {WARUNGOMAH_INFO.cityLabel}
              </p>
            </div>
          </div>
          <div className="grid gap-[0.5rem] border-t border-[#163826]/10 pt-[0.625rem] text-[0.75rem]">
            <div>
              <p className="text-[0.625rem] text-[#143623]/70">
                {t.hero.hoursLabel}
              </p>
              <p className="font-bold text-[#143623]">{t.hero.hoursValue}</p>
            </div>
            <div>
              <p className="text-[0.625rem] text-[#143623]/70">
                {t.hero.waLabel}
              </p>
              <a
                href={WARUNGOMAH_INFO.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-[#143623] underline-offset-4 hover:underline"
              >
                {WARUNGOMAH_INFO.phoneDisplay}
              </a>
            </div>
          </div>
        </div>

        {/* Info & CTA Sudut Bawah Kanan (Desktop) */}
        <div className="absolute bottom-[1.75rem] right-[1.25rem] z-30 hidden max-w-[14rem] flex-col items-end rounded-2xl border border-[#163826]/15 bg-white/85 p-[1rem] text-right text-[#143623] backdrop-blur-md lg:flex xl:right-[2.5rem] xl:max-w-[16rem]">
          <p className="text-[0.75rem] leading-relaxed text-[#143623]/85">
            {t.hero.desc}
          </p>
          <a
            href="#menu"
            onClick={(e) => handleNavClick(e, "#menu")}
            className="mt-[0.75rem] inline-flex min-h-[40px] items-center gap-[0.5rem] rounded-md bg-[#163826] px-[1rem] py-[0.5rem] text-[0.6875rem] font-extrabold tracking-[0.12em] text-white transition hover:bg-[#235238]"
          >
            {t.hero.ctaMenu} <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </div>

        {/* Bar Bawah Khusus Mobile / Tablet */}
        <div className="relative z-30 mt-auto pb-[1.25rem] lg:hidden">
          <div className="mx-auto flex w-[92%] max-w-md items-center justify-between gap-[0.75rem] rounded-2xl border border-[#163826]/15 bg-white/90 p-[0.875rem] text-[#143623] backdrop-blur-md">
            <div className="flex min-w-0 items-center gap-[0.625rem] text-left text-[0.75rem]">
              <LogoMark className="h-10 w-10" />
              <div className="min-w-0">
                <p className="truncate font-bold leading-tight">
                  {WARUNGOMAH_INFO.cityLabel}
                </p>
                <a
                  href={WARUNGOMAH_INFO.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[0.6875rem] text-[#143623]/80 underline-offset-2 hover:underline"
                >
                  {WARUNGOMAH_INFO.phoneDisplay}
                </a>
              </div>
            </div>
            <a
              href="#menu"
              onClick={(e) => handleNavClick(e, "#menu")}
              className="inline-flex min-h-[44px] shrink-0 items-center gap-[0.375rem] rounded-md bg-[#163826] px-[0.875rem] py-[0.5rem] text-[0.6875rem] font-extrabold tracking-[0.1em] text-white"
            >
              {t.hero.ctaMenu} <ArrowRight className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </section>

      {/* GOOGLE REVIEWS */}
      <section
        id="reviews"
        className="scroll-mt-20 bg-[#1E352B] py-[2rem] text-[#F6F5F0] md:py-[2.25rem]"
      >
        <div className="mx-auto w-[92%] max-w-6xl">
          <div className="flex flex-wrap items-center justify-between gap-[0.75rem]">
            <div className="flex flex-wrap items-center gap-[0.625rem]">
              <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-[#A8C19A]">
                {t.reviews.title}
              </span>
              <span className="font-serif text-[1.5rem] font-semibold leading-none">
                {WARUNGOMAH_INFO.rating[lang]}
              </span>
              <div className="flex gap-[0.125rem]">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className="h-3.5 w-3.5 fill-amber-400 text-amber-400"
                  />
                ))}
              </div>
              <span className="text-[0.75rem] text-[#CFD9CE]">
                ({WARUNGOMAH_INFO.reviewCount} {t.reviews.reviewsUnit})
              </span>
              <span className="hidden text-[0.75rem] text-[#A8B8AC] sm:inline">
                · {WARUNGOMAH_INFO.priceRangeShort[lang]}
              </span>
            </div>
            <a
              href={WARUNGOMAH_INFO.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[36px] items-center gap-[0.375rem] rounded-full border border-white/25 px-[0.875rem] py-[0.375rem] text-[0.75rem] font-medium transition hover:bg-white/10"
            >
              {t.reviews.openMaps} <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="mt-[1rem] grid gap-[0.75rem] md:grid-cols-3">
            {GOOGLE_REVIEWS.map((rev, idx) => {
              const isExpanded = expandedReviewId === rev.id;
              return (
                <motion.button
                  key={rev.id}
                  type="button"
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{
                    duration: 0.45,
                    delay: idx * 0.08,
                    ease: EASE_EDITORIAL,
                  }}
                  whileHover={{ y: -3 }}
                  onClick={() =>
                    setExpandedReviewId(isExpanded ? null : rev.id)
                  }
                  className="flex flex-col rounded-2xl border border-white/10 bg-white/5 px-[1rem] py-[0.75rem] text-left transition hover:bg-white/10"
                >
                  <p
                    className={`text-[0.75rem] leading-relaxed text-[#E6ECE1] ${isExpanded ? "" : "line-clamp-2"}`}
                  >
                    “{rev.quote[lang]}”
                  </p>
                  <div className="mt-[0.625rem] flex items-center justify-between gap-[0.5rem] text-[0.6875rem]">
                    <span className="font-semibold text-white">
                      {rev.author}
                    </span>
                    <span className="shrink-0 text-[#A8B8AC]">
                      {rev.date[lang]}
                    </span>
                  </div>
                </motion.button>
              );
            })}
          </div>
        </div>
      </section>

      {/* HIGHLIGHTS / SPACE */}
      <section
        id="highlights"
        className="relative scroll-mt-20 overflow-hidden py-[5rem]"
        style={{
          backgroundColor: prevMode === "night" ? "#172821" : "#EBF0E6",
        }}
      >
        {rippleKey > 0 && (
          <motion.div
            key={rippleKey}
            aria-hidden="true"
            initial={{ clipPath: "circle(0% at 50% 50%)" }}
            animate={{ clipPath: "circle(150% at 50% 50%)" }}
            transition={{
              duration: COLOR_TRANSITION_SEC,
              ease: EASE_SLOW_RIPPLE,
            }}
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              backgroundColor: mode === "night" ? "#172821" : "#EBF0E6",
            }}
          />
        )}

        <div
          className={`relative z-10 mx-auto w-[92%] max-w-6xl transition-colors duration-1000 ${
            mode === "night" ? "text-[#F2F1EC]" : "text-[#1E352B]"
          }`}
        >
          <div className="flex flex-wrap items-end justify-between gap-[1.5rem]">
            <WordRevealTitle
              text={t.highlights.title}
              className="max-w-xl font-serif text-[1.875rem] leading-tight md:text-[2.25rem]"
            />
            <div className="inline-flex rounded-full border border-current/15 p-[0.25rem] text-[0.75rem] font-semibold">
              <button
                type="button"
                onClick={() => handleModeChange("day")}
                className={`inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-full px-[1rem] py-[0.5rem] transition duration-500 ${
                  mode === "day"
                    ? "bg-[#1E352B] text-[#F6F5F0]"
                    : "opacity-75 hover:opacity-100"
                }`}
              >
                <Sun className="h-3.5 w-3.5" /> {t.highlights.dayBtn}
              </button>
              <button
                type="button"
                onClick={() => handleModeChange("night")}
                className={`inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-full px-[1rem] py-[0.5rem] transition duration-500 ${
                  mode === "night"
                    ? "bg-[#DCE5D6] text-[#1E352B]"
                    : "opacity-75 hover:opacity-100"
                }`}
              >
                <Moon className="h-3.5 w-3.5" /> {t.highlights.nightBtn}
              </button>
            </div>
          </div>

          <div className="mt-[3rem] grid gap-[1.5rem] md:grid-cols-3">
            {HIGHLIGHT_PILLARS.map((pillar, idx) => (
              <motion.article
                key={pillar.id}
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                transition={{
                  duration: 0.55,
                  delay: idx * 0.1,
                  ease: EASE_EDITORIAL,
                }}
                whileHover={{ y: -6 }}
                className={`group flex flex-col overflow-hidden rounded-3xl border transition-colors duration-1000 ${
                  mode === "night"
                    ? "border-white/10 bg-white/5"
                    : "border-[#1E352B]/10 bg-white"
                }`}
              >
                <div className="aspect-[4/3] w-full overflow-hidden">
                  <HighlightImage pillar={pillar} mode={mode} lang={lang} />
                </div>
                <div className="flex flex-1 flex-col p-[1.5rem]">
                  <h3 className="font-serif text-[1.25rem]">
                    {pillar.title[lang]}
                  </h3>
                  <p className="mt-[0.5rem] text-[0.875rem] leading-relaxed opacity-80">
                    {mode === "day"
                      ? pillar.morningAtmosphere[lang]
                      : pillar.eveningAtmosphere[lang]}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-[0.5rem] pt-[1.25rem]">
                    {pillar.amenities[lang].map((tag) => (
                      <span
                        key={tag}
                        className={`rounded-full px-[0.75rem] py-[0.25rem] text-[0.6875rem] font-medium transition-colors duration-1000 ${
                          mode === "night"
                            ? "bg-white/10 text-[#E6ECE1]"
                            : "bg-[#EBF0E6] text-[#284738]"
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* MENU & PEMESANAN */}
      <section id="menu" className="scroll-mt-20 py-[5rem]">
        <div className="mx-auto w-[92%] max-w-6xl">
          {/* Status Jam Operasional Otomatis */}
          <div
            role="status"
            className={`mb-[1.5rem] flex items-center gap-[0.625rem] rounded-2xl border px-[1rem] py-[0.75rem] text-[0.875rem] font-bold ${
              shopStatus.isOpen
                ? "border-[#163826]/15 bg-[#EBF0E6] text-[#163826]"
                : "border-amber-300 bg-amber-50 text-amber-900"
            }`}
          >
            <Clock className="h-4 w-4 shrink-0" />
            <span>{statusText}</span>
          </div>

          <div className="grid gap-[1.5rem] lg:grid-cols-12 lg:items-stretch">
            <aside className="flex flex-col lg:col-span-3">
              <WordRevealTitle
                text={t.menu.sidebarLabel}
                className="text-[1.125rem] font-extrabold tracking-[0.12em] text-[#285437] md:text-[1.25rem]"
              />
              <div className="mt-[1rem] flex flex-wrap gap-[0.5rem] lg:flex-col">
                {CATEGORY_ORDER.map((cat) => {
                  const count = MENU_ITEMS.filter(
                    (i) => i.category === cat,
                  ).length;
                  const active = cat === activeCategory;
                  return (
                    <button
                      key={cat}
                      onClick={() => handleCategoryChange(cat)}
                      className={`flex min-h-[44px] items-center justify-between rounded-2xl px-[1rem] py-[0.625rem] text-left text-[0.875rem] font-medium transition ${
                        active
                          ? "bg-[#1E352B] text-[#F6F5F0]"
                          : "bg-white text-[#2F443A] hover:bg-[#EBF0E6]"
                      }`}
                    >
                      <span>{cat}</span>
                      <span
                        className={`ml-[0.75rem] rounded-full px-[0.5rem] py-[0.125rem] text-[0.6875rem] ${
                          active ? "bg-white/15" : "bg-[#EBF0E6]"
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-[1rem] text-[0.75rem] font-medium text-[#607067]">
                Total: {MENU_ITEMS.length} {t.menu.itemsUnit}
              </p>
              <p className="mt-[0.375rem] text-[0.75rem] leading-relaxed text-[#607067]">
                {t.menu.priceNote}
              </p>
              <div className="mt-[1rem] flex flex-wrap gap-[0.375rem]">
                <span className="rounded-full border border-[#1E352B]/15 bg-white px-[0.625rem] py-[0.2rem] text-[0.6875rem] font-semibold text-[#1E352B]">
                  QRIS
                </span>
                <span className="rounded-full border border-[#1E352B]/15 bg-white px-[0.625rem] py-[0.2rem] text-[0.6875rem] font-semibold text-[#1E352B]">
                  DANA
                </span>
                <span className="rounded-full border border-[#1E352B]/15 bg-white px-[0.625rem] py-[0.2rem] text-[0.6875rem] font-semibold text-[#1E352B]">
                  SeaBank
                </span>
              </div>
            </aside>

            <div className="lg:col-span-4">
              {activeItem && (
                <div
                  className={`flex h-full flex-col overflow-hidden rounded-3xl border bg-white ${
                    activeItem.available
                      ? "border-[#1E352B]/10"
                      : "border-stone-300"
                  }`}
                >
                  <div className="relative aspect-square w-full shrink-0 overflow-hidden bg-[#EBF0E6]">
                    <AnimatePresence mode="wait">
                      <motion.div
                        key={activeItem.id}
                        initial={{ opacity: 0, scale: 1.02 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{
                          duration: MENU_SLIDE_DURATION_SEC,
                          ease: EASE_EDITORIAL,
                        }}
                        className="absolute inset-0 h-full w-full"
                      >
                        <MenuSquareImage
                          item={activeItem}
                          emptyLabel={t.menu.photoSoon}
                        />
                      </motion.div>
                    </AnimatePresence>

                    {!activeItem.available ? (
                      <span className="pointer-events-none absolute left-[0.875rem] top-[0.875rem] z-10 inline-flex items-center rounded-full border border-stone-500/40 bg-stone-800 px-[0.875rem] py-[0.3rem] text-[0.75rem] font-black uppercase tracking-[0.1em] text-white shadow-md">
                        {t.menu.soldOut}
                      </span>
                    ) : (
                      activeItem.badge && (
                        <span className="pointer-events-none absolute left-[0.875rem] top-[0.875rem] z-10 inline-flex -rotate-3 items-center gap-[0.3rem] rounded-full border-2 border-[#163826] bg-[#C4FF00] px-[0.75rem] py-[0.25rem] text-[0.6875rem] font-black uppercase tracking-[0.08em] text-[#143623] shadow-md">
                          <Star className="h-3 w-3 fill-[#143623] text-[#143623]" />
                          {activeItem.badge}
                        </span>
                      )
                    )}
                  </div>

                  <div className="px-[1rem] pb-[0.75rem] pt-[0.875rem]">
                    <div
                      className={`flex items-center justify-between gap-[0.75rem] ${
                        activeItem.available ? "" : "opacity-60"
                      }`}
                    >
                      <div className="flex min-h-[2.75rem] min-w-0 flex-1 items-center">
                        <h3 className="line-clamp-2 font-serif text-[1.125rem] font-semibold leading-snug text-[#1E352B]">
                          {activeItem.name}
                        </h3>
                      </div>
                      <span
                        className={`shrink-0 whitespace-nowrap font-serif font-semibold leading-none tabular-nums text-[#1E352B] ${
                          activeItem.price.includes("/")
                            ? "text-[1.5rem] sm:text-[1.625rem]"
                            : "text-[1.875rem]"
                        }`}
                      >
                        {activeItem.price}
                      </span>
                    </div>

                    {/* Tombol Pesan Langsung (Opsi Panas / Dingin / Sajian) */}
                    <div className="mt-[0.75rem] flex flex-wrap gap-[0.5rem]">
                      {parsePriceOptions(activeItem).map((opt) => (
                        <button
                          key={opt.variant}
                          type="button"
                          disabled={!activeItem.available}
                          onClick={() => addToCart(activeItem, opt)}
                          className={`inline-flex min-h-[46px] flex-1 items-center justify-center gap-[0.375rem] whitespace-nowrap rounded-xl px-[0.875rem] py-[0.625rem] text-[0.8125rem] font-bold transition ${
                            activeItem.available
                              ? "bg-[#163826] text-white hover:bg-[#235238]"
                              : "cursor-not-allowed bg-stone-200 text-stone-500"
                          }`}
                        >
                          {activeItem.available ? (
                            <>
                              <Plus className="h-4 w-4 shrink-0" />
                              <span>
                                {opt.variant === "Serve"
                                  ? t.menu.addBtn
                                  : opt.label[lang]}{" "}
                                · {formatRupiah(opt.amount)}
                              </span>
                            </>
                          ) : (
                            <span>
                              {opt.variant === "Serve"
                                ? t.menu.soldOut
                                : `${opt.label[lang]} · ${t.menu.soldOut}`}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mt-auto flex items-center justify-between border-t border-[#1E352B]/10 px-[1rem] py-[0.625rem] text-[0.75rem] text-[#5A6C62]">
                    <span>{tempLabel(activeItem.temperature)}</span>
                    <div className="flex items-center gap-[0.375rem]">
                      <button
                        onClick={() => stepItem(-1)}
                        aria-label="Sebelumnya"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#1E352B]/20 text-[#1E352B] transition hover:bg-[#EBF0E6]"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="min-w-[3rem] text-center text-[0.75rem] font-medium">
                        {activeItemIdx + 1} / {categoryItems.length}
                      </span>
                      <button
                        onClick={() => stepItem(1)}
                        aria-label="Berikutnya"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#1E352B]/20 text-[#1E352B] transition hover:bg-[#EBF0E6]"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:relative lg:col-span-5">
              <div className="flex max-h-[28rem] flex-col overflow-hidden rounded-3xl border border-[#1E352B]/10 bg-white lg:absolute lg:inset-0 lg:max-h-none">
                <div className="flex shrink-0 items-center justify-between border-b border-[#1E352B]/10 bg-[#F9F8F4] px-[1.25rem] py-[0.875rem]">
                  <span className="text-[0.75rem] font-bold uppercase tracking-[0.14em] text-[#1E352B]">
                    {activeCategory}
                  </span>
                  <span className="text-[0.75rem] font-medium text-[#5E6F66]">
                    {categoryItems.length} {t.menu.itemsUnit}
                  </span>
                </div>

                <div
                  data-lenis-prevent=""
                  className="flex-1 space-y-[0.25rem] overflow-y-auto p-[0.625rem]"
                >
                  {categoryItems.map((item, idx) => {
                    const selected = idx === activeItemIdx;
                    const defaultOpt = parsePriceOptions(item)[0];
                    const isSoldOut = !item.available;
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-[0.5rem] rounded-xl px-[0.75rem] py-[0.5rem] transition ${
                          isSoldOut
                            ? selected
                              ? "bg-stone-300 text-stone-700"
                              : "bg-stone-100/80 text-stone-500"
                            : selected
                              ? "bg-[#1E352B] text-[#F6F5F0]"
                              : "text-[#1E352B] hover:bg-[#EBF0E6]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveItemIdx(idx)}
                          className={`flex min-h-[40px] min-w-0 flex-1 items-center justify-between gap-[0.75rem] text-left ${
                            isSoldOut ? "opacity-75" : ""
                          }`}
                        >
                          <span className="flex min-w-0 flex-1 flex-col gap-[0.15rem]">
                            <span
                              className={`text-[0.875rem] font-medium leading-snug ${
                                isSoldOut
                                  ? "line-through decoration-stone-400"
                                  : ""
                              }`}
                            >
                              {item.name}
                            </span>
                            <span className="flex flex-wrap items-center gap-[0.3rem]">
                              {isSoldOut ? (
                                <span className="inline-flex w-fit items-center rounded-full bg-stone-600 px-[0.5rem] py-[0.1rem] text-[0.5625rem] font-black uppercase tracking-[0.07em] text-white">
                                  {t.menu.soldOut}
                                </span>
                              ) : (
                                item.badge && (
                                  <span
                                    className={`inline-flex w-fit items-center gap-[0.25rem] rounded-full px-[0.5rem] py-[0.1rem] text-[0.5625rem] font-black uppercase tracking-[0.07em] ${
                                      selected
                                        ? "bg-[#C4FF00] text-[#143623]"
                                        : "bg-[#163826] text-[#C4FF00]"
                                    }`}
                                  >
                                    <Star className="h-2.5 w-2.5 fill-current" />
                                    {t.menu.bestSeller}
                                  </span>
                                )
                              )}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 whitespace-nowrap font-serif text-[1.0625rem] font-semibold tabular-nums ${
                              isSoldOut
                                ? "text-stone-500"
                                : selected
                                  ? "text-[#F6F5F0]"
                                  : "text-[#1E352B]"
                            }`}
                          >
                            {item.price}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={isSoldOut}
                          onClick={() => {
                            if (isSoldOut) return;
                            setActiveItemIdx(idx);
                            addToCart(item, defaultOpt);
                          }}
                          aria-label={
                            isSoldOut
                              ? `${item.name} ${t.menu.soldOut}`
                              : `${t.menu.addBtn} ${item.name}`
                          }
                          title={
                            isSoldOut
                              ? t.menu.soldOut
                              : `${t.menu.addBtn} (${defaultOpt.label[lang]} · ${formatRupiah(defaultOpt.amount)})`
                          }
                          className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                            isSoldOut
                              ? "cursor-not-allowed bg-stone-200 text-stone-400"
                              : selected
                                ? "bg-[#C4FF00] text-[#143623] hover:bg-[#D2FF33]"
                                : "bg-[#163826]/10 text-[#163826] hover:bg-[#163826] hover:text-white"
                          }`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* LOCATION & CONTACT */}
      <section
        id="location"
        className="scroll-mt-20 border-t border-[#1E352B]/10 bg-[#EEF2EB] py-[5rem]"
      >
        <div className="mx-auto w-[92%] max-w-6xl">
          <div className="flex flex-wrap items-end justify-between gap-[1.5rem]">
            <div>
              <p className="text-[0.75rem] font-semibold tracking-[0.2em] text-[#5A7B52]">
                {t.visit.eyebrow}
              </p>
              <WordRevealTitle
                text={t.visit.title}
                className="mt-[0.5rem] font-serif text-[1.875rem] md:text-[2.25rem]"
              />
              <p className="mt-[0.5rem] text-[0.875rem] text-[#55665D]">
                {t.visit.subtitle}
              </p>
            </div>
            <span className="inline-flex items-center rounded-full border border-[#163826]/20 bg-[#D7E8CD] px-[1rem] py-[0.5rem] text-[0.75rem] font-bold text-[#163826]">
              {branch.services[lang]}
            </span>
          </div>

          <div className="mt-[2.5rem] grid gap-[1.5rem] lg:grid-cols-12">
            <div className="space-y-[1.25rem] lg:col-span-5">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                transition={{ duration: 0.5, ease: EASE_EDITORIAL }}
                whileHover={{ y: -3 }}
                className="rounded-3xl border border-[#163826] bg-[#163826] p-[1.5rem] text-[#F6F5F0] shadow-sm"
              >
                <div className="flex items-center gap-[0.5rem] text-[0.75rem] font-semibold uppercase tracking-widest text-[#BFE1A4]">
                  <MapPin className="h-4 w-4" /> {t.visit.addressTitle}
                </div>
                <p className="mt-[0.75rem] text-[0.875rem] leading-relaxed text-white/95">
                  {branch.address}
                </p>
                {branch.plusCode && (
                  <p className="mt-[0.5rem] text-[0.75rem] text-[#CFE0C8]">
                    Plus Code: {branch.plusCode}
                  </p>
                )}
                <div className="mt-[1.25rem] flex flex-wrap gap-[0.5rem]">
                  <button
                    onClick={handleCopyAddress}
                    className="inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-full border border-white/30 bg-white/10 px-[1rem] py-[0.5rem] text-[0.75rem] font-semibold text-white transition hover:bg-white/20"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#BFE1A4]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copied ? t.visit.copied : t.visit.copyAddress}
                  </button>
                  <a
                    href={branch.mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-[0.375rem] rounded-full bg-[#BFE1A4] px-[1rem] py-[0.5rem] text-[0.75rem] font-bold text-[#143623] transition hover:bg-[#D2EBC0]"
                  >
                    <Navigation className="h-3.5 w-3.5" /> {t.visit.openMaps}
                  </a>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                transition={{
                  duration: 0.5,
                  delay: 0.08,
                  ease: EASE_EDITORIAL,
                }}
                whileHover={{ y: -3 }}
                className="rounded-3xl border border-[#163826]/15 bg-[#CFE4C4] p-[1.5rem] text-[#143623]"
              >
                <div className="flex items-center gap-[0.5rem] text-[0.75rem] font-semibold uppercase tracking-widest text-[#163826]">
                  <Clock className="h-4 w-4" /> {t.visit.hoursTitle}
                </div>
                <ul className="mt-[0.75rem] space-y-[0.375rem] text-[0.875rem] font-medium text-[#1E352B]">
                  {branch.hours[lang].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                <p
                  className={`mt-[0.75rem] inline-flex items-center gap-[0.375rem] rounded-full px-[0.75rem] py-[0.25rem] text-[0.75rem] font-bold ${
                    shopStatus.isOpen
                      ? "bg-[#163826] text-[#C4FF00]"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  {statusText}
                </p>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: "some" }}
                transition={{
                  duration: 0.5,
                  delay: 0.16,
                  ease: EASE_EDITORIAL,
                }}
                whileHover={{ y: -3 }}
                className="rounded-3xl border border-[#163826]/15 bg-[#E5F0DE] p-[1.5rem] text-[#143623]"
              >
                <p className="text-[0.75rem] font-semibold uppercase tracking-widest text-[#285437]">
                  {t.visit.contactTitle}
                </p>
                <div className="mt-[0.875rem] flex flex-wrap gap-[0.625rem]">
                  <a
                    href={WARUNGOMAH_INFO.whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-[0.5rem] rounded-full bg-[#163826] px-[1rem] py-[0.5rem] text-[0.75rem] font-semibold text-white transition hover:bg-[#235238]"
                  >
                    <WhatsAppIcon className="h-4 w-4 shrink-0 text-white" />
                    <span>{WARUNGOMAH_INFO.phoneDisplay}</span>
                  </a>
                  <a
                    href={WARUNGOMAH_INFO.socials.instagramUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-[0.5rem] rounded-full bg-[#163826] px-[1rem] py-[0.5rem] text-[0.75rem] font-semibold text-white transition hover:bg-[#235238]"
                  >
                    <InstagramIcon className="h-4 w-4 shrink-0 text-white" />
                    <span>{WARUNGOMAH_INFO.socials.instagram}</span>
                  </a>
                  <a
                    href={WARUNGOMAH_INFO.socials.tiktokUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-[0.5rem] rounded-full bg-[#163826] px-[1rem] py-[0.5rem] text-[0.75rem] font-semibold text-white transition hover:bg-[#235238]"
                  >
                    <TikTokIcon className="h-4 w-4 shrink-0 text-white" />
                    <span>{WARUNGOMAH_INFO.socials.tiktok}</span>
                  </a>
                  <a
                    href={WARUNGOMAH_INFO.grabFoodUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[40px] items-center gap-[0.5rem] rounded-full border border-[#163826]/25 bg-white px-[1rem] py-[0.5rem] text-[0.75rem] font-bold text-[#163826] transition hover:bg-[#F3F8EE]"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>GrabFood</span>
                  </a>
                </div>
              </motion.div>
            </div>

            <div className="overflow-hidden rounded-3xl border border-[#163826]/15 bg-[#E6ECE1] lg:col-span-7">
              <iframe
                src={branch.mapsEmbedUrl}
                title={`Google Maps ${WARUNGOMAH_INFO.brandName}`}
                className="h-full min-h-[23.75rem] w-full border-0"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-[#1E352B]/10 bg-[#E2EADC] py-[2.5rem]">
        <div className="mx-auto flex w-[92%] max-w-6xl flex-col items-start justify-between gap-[1rem] sm:flex-row sm:items-center">
          <div className="flex items-center gap-[0.75rem]">
            <LogoMark className="h-12 w-12" />
            <div>
              <p className="font-serif text-[1.125rem] font-semibold tracking-[0.12em]">
                {WARUNGOMAH_INFO.legalName}
              </p>
              <p className="mt-[0.125rem] text-[0.75rem] text-[#54655C]">
                {t.footer.tagline}
              </p>
            </div>
          </div>
          <p className="text-[0.75rem] text-[#54655C]">{t.footer.rights}</p>
        </div>
      </footer>

      {/* FLOATING CART BUTTON */}
      {totalItems > 0 && !cartOpen && (
        <button
          type="button"
          onClick={handleOpenCart}
          className="fixed bottom-[1rem] left-[1rem] right-[1rem] z-40 inline-flex min-h-[52px] items-center justify-between gap-[0.625rem] rounded-full border border-white/20 bg-[#163826] px-[1.25rem] py-[0.75rem] text-[0.875rem] font-bold text-white shadow-xl transition hover:bg-[#235238] sm:bottom-[1.25rem] sm:left-auto sm:right-[1.25rem] sm:justify-center sm:hover:scale-[1.03]"
        >
          <span className="inline-flex items-center gap-[0.5rem]">
            <ShoppingBag className="h-4 w-4 text-[#C4FF00]" />
            <span>
              {t.cart.floatingLabel} ({totalItems})
            </span>
          </span>
          <span className="rounded-full bg-[#C4FF00] px-[0.75rem] py-[0.2rem] text-[0.75rem] font-extrabold text-[#143623]">
            {formatRupiah(verifiedOrder.subtotal)}
          </span>
        </button>
      )}

      {/* DRAWER KERANJANG, CHECKOUT & PEMBAYARAN */}
      <AnimatePresence>
        {cartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex justify-end bg-[#0F2418]/60 backdrop-blur-sm"
            onClick={() => setCartOpen(false)}
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ duration: 0.35, ease: EASE_EDITORIAL }}
              onClick={(e) => e.stopPropagation()}
              data-lenis-prevent=""
              className="flex h-full w-full max-w-md flex-col bg-[#F6F5F0] text-[#1E352B] shadow-2xl"
            >
              {/* Header Drawer */}
              <div className="flex shrink-0 items-center justify-between border-b border-[#1E352B]/10 bg-white px-[1.25rem] py-[1rem]">
                <div className="flex items-center gap-[0.625rem]">
                  <LogoMark className="h-9 w-9" />
                  <h2 className="font-serif text-[1.125rem] font-bold text-[#143623]">
                    {checkoutStep === "cart" ? t.cart.title : t.cart.payTitle}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  aria-label="Tutup"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#1E352B]/15 text-[#1E352B] transition hover:bg-[#EBF0E6]"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Body Drawer */}
              <div
                data-lenis-prevent=""
                className="flex-1 overflow-y-auto px-[1.25rem] py-[1rem]"
              >
                {/* Peringatan menu yang keburu habis dari keranjang lama */}
                {soldOutInCartEntries.length > 0 && (
                  <div className="mb-[1rem] rounded-2xl border border-stone-300 bg-stone-100 p-[0.875rem] text-[0.75rem] text-stone-700">
                    <p className="font-bold">{t.cart.soldOutRemovedNote}</p>
                    <p className="mt-[0.25rem]">
                      {soldOutInCartEntries
                        .map((e) => menuById.get(e.itemId)?.name ?? e.itemId)
                        .join(", ")}
                    </p>
                    <button
                      type="button"
                      onClick={removeSoldOutItems}
                      className="mt-[0.5rem] inline-flex min-h-[36px] items-center rounded-lg bg-stone-700 px-[0.75rem] py-[0.25rem] text-[0.75rem] font-bold text-white"
                    >
                      {t.cart.removeSoldOutBtn}
                    </button>
                  </div>
                )}

                {verifiedOrder.items.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center py-[3rem] text-center">
                    <span className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#EBF0E6] text-[#285437]">
                      <ShoppingBag className="h-6 w-6" />
                    </span>
                    <p className="mt-[1rem] max-w-xs text-[0.875rem] text-[#54655C]">
                      {t.cart.empty}
                    </p>
                    <a
                      href="#menu"
                      onClick={(e) => {
                        setCartOpen(false);
                        handleNavClick(e, "#menu");
                      }}
                      className="mt-[1.25rem] inline-flex min-h-[48px] items-center gap-[0.375rem] rounded-xl bg-[#163826] px-[1.5rem] py-[0.75rem] text-[0.875rem] font-bold text-white"
                    >
                      {t.cart.browseBtn}
                    </a>
                  </div>
                ) : checkoutStep === "cart" ? (
                  <div className="space-y-[1.25rem]">
                    {/* Banner Status Jam Operasional di dalam Drawer */}
                    <div
                      role="status"
                      className={`flex items-center gap-[0.5rem] rounded-xl border px-[0.875rem] py-[0.625rem] text-[0.8125rem] font-bold ${
                        shopStatus.isOpen
                          ? "border-[#163826]/15 bg-[#EBF0E6] text-[#163826]"
                          : "border-amber-300 bg-amber-50 text-amber-900"
                      }`}
                    >
                      <Clock className="h-4 w-4 shrink-0" />
                      <span>{statusText}</span>
                    </div>

                    {/* Daftar Item (harga selalu dihitung ulang dari MENU_ITEMS) */}
                    <div className="space-y-[0.625rem]">
                      {verifiedOrder.items.map((entry) => (
                        <div
                          key={entry.key}
                          className="flex items-center justify-between gap-[0.75rem] rounded-2xl border border-[#1E352B]/10 bg-white p-[0.875rem]"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[0.875rem] font-bold text-[#143623]">
                              {entry.name}
                            </p>
                            <p className="mt-[0.125rem] text-[0.75rem] text-[#5A6C62]">
                              {entry.variant === "Serve"
                                ? entry.category
                                : variantLabel(entry.variant, lang)}{" "}
                              · {formatRupiah(entry.unitPrice)}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-[0.375rem]">
                            <button
                              type="button"
                              onClick={() =>
                                updateCartQty(entry.itemId, entry.variant, -1)
                              }
                              aria-label="Kurangi"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#1E352B]/20 hover:bg-[#EBF0E6]"
                            >
                              <Minus className="h-4 w-4" />
                            </button>
                            <span className="min-w-[1.5rem] text-center text-[0.875rem] font-bold tabular-nums">
                              {entry.qty}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateCartQty(entry.itemId, entry.variant, 1)
                              }
                              disabled={entry.qty >= MAX_QTY_PER_ITEM}
                              aria-label="Tambah"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#1E352B]/20 hover:bg-[#EBF0E6] disabled:opacity-40"
                            >
                              <Plus className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                removeFromCart(entry.itemId, entry.variant)
                              }
                              aria-label="Hapus"
                              className="ml-[0.125rem] inline-flex h-9 w-9 items-center justify-center rounded-full text-red-700/80 hover:bg-red-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Pilihan Pesanan: Makan di tempat / Ambil sendiri */}
                    <div>
                      <p className="mb-[0.5rem] text-[0.75rem] font-bold uppercase tracking-wider text-[#285437]">
                        {t.cart.orderType}
                      </p>
                      <div className="grid grid-cols-2 gap-[0.5rem]">
                        <button
                          type="button"
                          onClick={() => setOrderType("dine-in")}
                          className={`min-h-[48px] rounded-xl border px-[0.75rem] py-[0.625rem] text-[0.875rem] font-bold transition ${
                            orderType === "dine-in"
                              ? "border-[#163826] bg-[#163826] text-white"
                              : "border-[#1E352B]/15 bg-white text-[#1E352B]"
                          }`}
                        >
                          {t.cart.dineIn}
                        </button>
                        <button
                          type="button"
                          onClick={() => setOrderType("takeaway")}
                          className={`min-h-[48px] rounded-xl border px-[0.75rem] py-[0.625rem] text-[0.875rem] font-bold transition ${
                            orderType === "takeaway"
                              ? "border-[#163826] bg-[#163826] text-white"
                              : "border-[#1E352B]/15 bg-white text-[#1E352B]"
                          }`}
                        >
                          {t.cart.takeaway}
                        </button>
                      </div>
                    </div>

                    {/* Form Data Pemesan */}
                    <div className="space-y-[0.75rem]">
                      {/* Honeypot tersembunyi untuk bot otomatis */}
                      <div className="hidden" aria-hidden="true">
                        <label htmlFor="wo-website-check">Website</label>
                        <input
                          id="wo-website-check"
                          type="text"
                          tabIndex={-1}
                          autoComplete="off"
                          value={honeypot}
                          onChange={(e) => setHoneypot(e.target.value)}
                        />
                      </div>

                      <div>
                        <label className="mb-[0.25rem] block text-[0.8125rem] font-semibold text-[#1E352B]">
                          {t.cart.nameLabel} *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={50}
                          autoComplete="name"
                          value={customerName}
                          onChange={(e) => {
                            setCustomerName(e.target.value);
                            if (orderError) setOrderError("");
                          }}
                          placeholder={t.cart.namePlaceholder}
                          className="min-h-[46px] w-full rounded-xl border border-[#1E352B]/20 bg-white px-[0.875rem] py-[0.625rem] text-[0.875rem] outline-none focus:border-[#163826]"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-[0.75rem] sm:grid-cols-2">
                        <div
                          className={
                            orderType === "takeaway" ? "sm:col-span-2" : ""
                          }
                        >
                          <label className="mb-[0.25rem] block text-[0.8125rem] font-semibold text-[#1E352B]">
                            {t.cart.phoneLabel} *
                          </label>
                          <input
                            type="tel"
                            required
                            inputMode="tel"
                            autoComplete="tel"
                            maxLength={18}
                            value={customerPhone}
                            onChange={(e) => {
                              setCustomerPhone(e.target.value);
                              if (orderError) setOrderError("");
                            }}
                            placeholder={t.cart.phonePlaceholder}
                            className="min-h-[46px] w-full rounded-xl border border-[#1E352B]/20 bg-white px-[0.875rem] py-[0.625rem] text-[0.875rem] outline-none focus:border-[#163826]"
                          />
                        </div>

                        {orderType === "dine-in" && (
                          <div>
                            <label className="mb-[0.25rem] block text-[0.8125rem] font-semibold text-[#1E352B]">
                              {t.cart.tableLabel} (1–{totalMeja})
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={tableNo}
                              onBlur={() => setTableTouched(true)}
                              onChange={(e) => {
                                setTableNo(e.target.value);
                                if (orderError) setOrderError("");
                              }}
                              placeholder={t.cart.tablePlaceholder}
                              className={`min-h-[46px] w-full rounded-xl border bg-white px-[0.875rem] py-[0.625rem] text-[0.875rem] outline-none ${
                                (tableNo.trim().length > 0 || tableTouched) &&
                                validateTableNumber(tableNo, totalMeja) === null
                                  ? "border-red-500"
                                  : "border-[#1E352B]/20 focus:border-[#163826]"
                              }`}
                            />
                            {(tableNo.trim().length > 0 || tableTouched) &&
                              validateTableNumber(tableNo, totalMeja) ===
                                null && (
                                <p className="mt-[0.25rem] text-[0.75rem] font-bold text-red-700">
                                  Nomor meja tidak valid
                                </p>
                              )}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="mb-[0.25rem] block text-[0.8125rem] font-semibold text-[#1E352B]">
                          {t.cart.notesLabel}
                        </label>
                        <textarea
                          rows={2}
                          maxLength={200}
                          value={orderNotes}
                          onChange={(e) => setOrderNotes(e.target.value)}
                          placeholder={t.cart.notesPlaceholder}
                          className="w-full rounded-xl border border-[#1E352B]/20 bg-white px-[0.875rem] py-[0.625rem] text-[0.875rem] outline-none focus:border-[#163826]"
                        />
                      </div>
                    </div>

                    {/* Pilihan Metode Pembayaran */}
                    <div>
                      <p className="mb-[0.5rem] text-[0.75rem] font-bold uppercase tracking-wider text-[#285437]">
                        {t.cart.paymentMethodLabel}
                      </p>
                      <div className="grid grid-cols-3 gap-[0.5rem]">
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("qris")}
                          className={`flex min-h-[60px] flex-col items-center justify-center gap-[0.25rem] rounded-xl border p-[0.625rem] text-[0.8125rem] font-bold transition ${
                            paymentMethod === "qris"
                              ? "border-[#163826] bg-[#163826] text-white"
                              : "border-[#1E352B]/15 bg-white text-[#1E352B] hover:bg-[#EBF0E6]"
                          }`}
                        >
                          <QrCode className="h-4 w-4" />
                          <span>QRIS</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("dana")}
                          className={`flex min-h-[60px] flex-col items-center justify-center gap-[0.25rem] rounded-xl border p-[0.625rem] text-[0.8125rem] font-bold transition ${
                            paymentMethod === "dana"
                              ? "border-[#163826] bg-[#163826] text-white"
                              : "border-[#1E352B]/15 bg-white text-[#1E352B] hover:bg-[#EBF0E6]"
                          }`}
                        >
                          <Wallet className="h-4 w-4" />
                          <span>DANA</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaymentMethod("seabank")}
                          className={`flex min-h-[60px] flex-col items-center justify-center gap-[0.25rem] rounded-xl border p-[0.625rem] text-[0.8125rem] font-bold transition ${
                            paymentMethod === "seabank"
                              ? "border-[#163826] bg-[#163826] text-white"
                              : "border-[#1E352B]/15 bg-white text-[#1E352B] hover:bg-[#EBF0E6]"
                          }`}
                        >
                          <CreditCard className="h-4 w-4" />
                          <span>SeaBank</span>
                        </button>
                      </div>
                    </div>

                    {/* Checkbox Konfirmasi Anti-Order Palsu */}
                    <label className="flex cursor-pointer items-start gap-[0.625rem] rounded-xl border border-[#1E352B]/15 bg-white p-[0.875rem] text-[0.8125rem] leading-snug text-[#1E352B]">
                      <input
                        type="checkbox"
                        checked={orderConfirmed}
                        onChange={(e) => {
                          setOrderConfirmed(e.target.checked);
                          if (orderError) setOrderError("");
                        }}
                        className="mt-[0.125rem] h-5 w-5 shrink-0 accent-[#163826]"
                      />
                      <span>{t.cart.confirmCheckLabel}</span>
                    </label>

                    {/* Catatan Privasi & Anti-Manipulasi Harga */}
                    <p className="flex items-start gap-[0.5rem] rounded-xl bg-[#EBF0E6] px-[0.75rem] py-[0.625rem] text-[0.6875rem] leading-relaxed text-[#284738]">
                      <ShieldCheck className="mt-[0.0625rem] h-3.5 w-3.5 shrink-0 text-[#285437]" />
                      <span>{t.cart.privacyNote}</span>
                    </p>
                  </div>
                ) : (
                  /* STEP 2: ORDER ID, KODE UNIK, TIMER 15 MENIT, DETAIL PEMBAYARAN & KIRIM BUKTI */
                  <div className="space-y-[1rem]">
                    {/* Kartu Order ID + Total + Kode Unik + Timer */}
                    <div className="rounded-2xl border border-[#163826]/15 bg-[#163826] p-[1rem] text-white">
                      <div className="flex items-center justify-between gap-[0.5rem] text-[0.75rem] text-[#BFE1A4]">
                        <span>{t.cart.orderIdLabel}</span>
                        <span className="font-mono text-[0.875rem] font-bold text-white">
                          {orderCode}
                        </span>
                      </div>

                      {/* Timer 15 Menit */}
                      <div
                        className={`mt-[0.75rem] flex items-center justify-between rounded-xl px-[0.75rem] py-[0.5rem] text-[0.75rem] font-bold ${
                          isPaymentExpired
                            ? "bg-red-600 text-white"
                            : "bg-white/10 text-[#C4FF00]"
                        }`}
                      >
                        <span className="inline-flex items-center gap-[0.375rem]">
                          <Clock className="h-3.5 w-3.5 shrink-0" />
                          <span>{t.cart.timerLabel}</span>
                        </span>
                        <span className="font-mono text-[1rem] tabular-nums">
                          {formatTimer(remainingSeconds)}
                        </span>
                      </div>

                      <div className="mt-[0.875rem] space-y-[0.25rem] border-t border-white/15 pt-[0.75rem] text-[0.75rem] text-white/85">
                        <div className="flex justify-between">
                          <span>{t.cart.subtotalLabel}</span>
                          <span className="tabular-nums">
                            {formatRupiah(verifiedOrder.subtotal)}
                          </span>
                        </div>
                        <div className="flex justify-between text-[#BFE1A4]">
                          <span>{t.cart.uniqueCodeLabel}</span>
                          <span className="font-mono font-bold tabular-nums">
                            +{formatRupiah(verifiedOrder.uniqueCode)}
                          </span>
                        </div>
                      </div>

                      <p className="mt-[0.625rem] text-[0.6875rem] uppercase tracking-wider text-white/75">
                        {t.cart.totalLabel}
                      </p>
                      <p className="font-serif text-[2.125rem] font-bold leading-tight tabular-nums text-[#C4FF00]">
                        {formatRupiah(verifiedOrder.grandTotal)}
                      </p>
                      <p className="mt-[0.25rem] text-[0.8125rem] font-bold text-white">
                        {t.cart.payExactNote}
                      </p>
                    </div>

                    {/* Pesan ketika timer pembayaran habis */}
                    {isPaymentExpired && (
                      <div
                        role="alert"
                        className="rounded-2xl border border-red-300 bg-red-50 p-[1rem] text-center text-[0.875rem] font-bold text-red-800"
                      >
                        <p>{t.cart.expiredMsg}</p>
                        <button
                          type="button"
                          onClick={handleReorderReset}
                          className="mt-[0.75rem] inline-flex min-h-[44px] items-center justify-center rounded-xl bg-red-700 px-[1.25rem] py-[0.5rem] text-[0.8125rem] font-bold text-white hover:bg-red-800"
                        >
                          {t.cart.reorderBtn}
                        </button>
                      </div>
                    )}

                    {/* Ganti metode bayar langsung dari halaman pembayaran */}
                    <div className="grid grid-cols-3 gap-[0.5rem]">
                      {(["qris", "dana", "seabank"] as PaymentMethod[]).map(
                        (method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`flex min-h-[44px] items-center justify-center gap-[0.375rem] rounded-xl border text-[0.75rem] font-bold transition ${
                              paymentMethod === method
                                ? "border-[#163826] bg-[#163826] text-white"
                                : "border-[#1E352B]/15 bg-white text-[#1E352B] hover:bg-[#EBF0E6]"
                            }`}
                          >
                            {method === "qris" && (
                              <QrCode className="h-3.5 w-3.5" />
                            )}
                            {method === "dana" && (
                              <Wallet className="h-3.5 w-3.5" />
                            )}
                            {method === "seabank" && (
                              <CreditCard className="h-3.5 w-3.5" />
                            )}
                            <span>{paymentMethodLabel(method)}</span>
                          </button>
                        ),
                      )}
                    </div>

                    {/* Panel Instruksi Sesuai Metode */}
                    {paymentMethod === "qris" && (
                      <div className="space-y-[0.75rem] rounded-2xl border border-[#1E352B]/10 bg-white p-[1rem]">
                        <div className="flex items-center justify-between">
                          <span className="text-[0.8125rem] font-bold text-[#143623]">
                            QRIS · {SHOP_CONFIG.payment.qrisMerchantName}
                          </span>
                          <span className="font-mono text-[0.8125rem] font-extrabold text-[#163826]">
                            {formatRupiah(verifiedOrder.grandTotal)}
                          </span>
                        </div>
                        <QrisImage
                          missingTitle={t.cart.qrisMissingTitle}
                          missingBody={t.cart.qrisMissingBody}
                        />
                        <p className="text-center text-[0.8125rem] font-bold text-[#163826]">
                          {t.cart.payExactNote}
                        </p>
                        <p className="text-[0.75rem] leading-relaxed text-[#54655C]">
                          {t.cart.qrisGuide}
                        </p>
                      </div>
                    )}

                    {paymentMethod === "dana" && (
                      <div className="space-y-[0.75rem] rounded-2xl border border-[#1E352B]/10 bg-white p-[1rem]">
                        <div className="flex items-center gap-[0.5rem]">
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#118EEA]/15 text-[#118EEA]">
                            <Wallet className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="text-[0.875rem] font-bold text-[#143623]">
                              Transfer DANA
                            </p>
                            <p className="text-[0.75rem] text-[#5A6C62]">
                              {t.cart.accountHolder}:{" "}
                              <strong className="text-[#143623]">
                                {SHOP_CONFIG.payment.dana.holderName}
                              </strong>
                            </p>
                          </div>
                        </div>

                        {isConfiguredValue(SHOP_CONFIG.payment.dana.number) ? (
                          <div className="space-y-[0.5rem]">
                            <div className="flex flex-wrap items-center justify-between gap-[0.75rem] rounded-xl bg-[#F4F8F1] px-[0.875rem] py-[0.75rem]">
                              <span className="font-mono text-[1rem] font-bold text-[#143623]">
                                {SHOP_CONFIG.payment.dana.number}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyPaymentNumber(
                                    "dana",
                                    SHOP_CONFIG.payment.dana.number,
                                  )
                                }
                                className="inline-flex min-h-[44px] items-center gap-[0.375rem] rounded-lg bg-[#163826] px-[1rem] py-[0.5rem] text-[0.75rem] font-bold text-white"
                              >
                                {copiedPayKey === "dana" ? (
                                  <Check className="h-4 w-4 text-[#C4FF00]" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                                {copiedPayKey === "dana"
                                  ? t.cart.copied
                                  : t.cart.copyNumber}
                              </button>
                            </div>
                            <p className="text-[0.75rem] font-bold text-[#163826]">
                              {t.cart.totalLabel}:{" "}
                              {formatRupiah(verifiedOrder.grandTotal)} ·{" "}
                              {t.cart.payExactNote}
                            </p>
                          </div>
                        ) : (
                          <p className="rounded-xl border border-dashed border-[#163826]/25 bg-[#F6F9F2] p-[0.75rem] text-[0.75rem] text-[#54655C]">
                            {t.cart.danaMissingBody}
                          </p>
                        )}
                      </div>
                    )}

                    {paymentMethod === "seabank" && (
                      <div className="space-y-[0.75rem] rounded-2xl border border-[#1E352B]/10 bg-white p-[1rem]">
                        <div className="flex items-center gap-[0.5rem]">
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#F97316]/15 text-[#EA580C]">
                            <CreditCard className="h-4 w-4" />
                          </span>
                          <div>
                            <p className="text-[0.875rem] font-bold text-[#143623]">
                              Transfer SeaBank
                            </p>
                            <p className="text-[0.75rem] text-[#5A6C62]">
                              {t.cart.accountHolder}:{" "}
                              <strong className="text-[#143623]">
                                {SHOP_CONFIG.payment.seabank.holderName}
                              </strong>
                            </p>
                          </div>
                        </div>

                        {isConfiguredValue(
                          SHOP_CONFIG.payment.seabank.accountNumber,
                        ) ? (
                          <div className="space-y-[0.5rem]">
                            <div className="flex flex-wrap items-center justify-between gap-[0.75rem] rounded-xl bg-[#F4F8F1] px-[0.875rem] py-[0.75rem]">
                              <span className="font-mono text-[1rem] font-bold text-[#143623]">
                                {SHOP_CONFIG.payment.seabank.accountNumber}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleCopyPaymentNumber(
                                    "seabank",
                                    SHOP_CONFIG.payment.seabank.accountNumber,
                                  )
                                }
                                className="inline-flex min-h-[44px] items-center gap-[0.375rem] rounded-lg bg-[#163826] px-[1rem] py-[0.5rem] text-[0.75rem] font-bold text-white"
                              >
                                {copiedPayKey === "seabank" ? (
                                  <Check className="h-4 w-4 text-[#C4FF00]" />
                                ) : (
                                  <Copy className="h-4 w-4" />
                                )}
                                {copiedPayKey === "seabank"
                                  ? t.cart.copied
                                  : t.cart.copyNumber}
                              </button>
                            </div>
                            <p className="text-[0.75rem] font-bold text-[#163826]">
                              {t.cart.totalLabel}:{" "}
                              {formatRupiah(verifiedOrder.grandTotal)} ·{" "}
                              {t.cart.payExactNote}
                            </p>
                          </div>
                        ) : (
                          <p className="rounded-xl border border-dashed border-[#163826]/25 bg-[#F6F9F2] p-[0.75rem] text-[0.75rem] text-[#54655C]">
                            {t.cart.seabankMissingBody}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Pengingat lampirkan bukti di WhatsApp */}
                    <div className="rounded-xl border border-[#163826]/20 bg-[#EBF0E6] px-[0.875rem] py-[0.75rem] text-[0.8125rem] font-bold text-[#163826]">
                      {t.cart.waReminder}
                    </div>

                    {/* Ringkasan Pesanan */}
                    <div className="rounded-2xl border border-[#1E352B]/10 bg-white p-[1rem] text-[0.75rem]">
                      <p className="font-bold text-[#143623]">
                        {sanitizeText(customerName, 50)} ·{" "}
                        {orderType === "dine-in"
                          ? `${t.cart.dineIn}${sanitizeText(tableNo, 12) ? `, Meja ${sanitizeText(tableNo, 12)}` : ""}`
                          : t.cart.takeaway}
                      </p>
                      {normalizedDisplayPhone && (
                        <p className="mt-[0.125rem] font-mono text-[0.6875rem] text-[#5A6C62]">
                          WA: {formatWaLocalDisplay(normalizedDisplayPhone)}
                        </p>
                      )}
                      <ul className="mt-[0.5rem] space-y-[0.25rem] text-[#54655C]">
                        {verifiedOrder.items.map((entry) => (
                          <li
                            key={entry.key}
                            className="flex justify-between gap-[0.5rem]"
                          >
                            <span>
                              {entry.name} x{entry.qty}
                              {entry.variant === "Serve"
                                ? ""
                                : ` (${variantLabel(entry.variant, lang)})`}
                            </span>
                            <span className="font-semibold tabular-nums text-[#143623]">
                              {formatRupiah(entry.unitPrice * entry.qty)}
                            </span>
                          </li>
                        ))}
                        <li className="flex justify-between gap-[0.5rem] border-t border-[#1E352B]/10 pt-[0.25rem] font-bold text-[#163826]">
                          <span>{t.cart.uniqueCodeLabel}</span>
                          <span className="tabular-nums">
                            +{formatRupiah(verifiedOrder.uniqueCode)}
                          </span>
                        </li>
                      </ul>
                    </div>

                    <p className="text-[0.75rem] leading-relaxed text-[#54655C]">
                      {t.cart.manualNote}
                    </p>
                  </div>
                )}
              </div>

              {/* Footer Drawer */}
              {verifiedOrder.items.length > 0 && (
                <div className="shrink-0 border-t border-[#1E352B]/10 bg-white p-[1.25rem]">
                  {checkoutStep === "cart" ? (
                    <>
                      {orderError && (
                        <p
                          role="alert"
                          className="mb-[0.75rem] rounded-xl bg-red-50 px-[0.875rem] py-[0.5rem] text-[0.75rem] font-semibold text-red-700"
                        >
                          {orderError}
                        </p>
                      )}
                      <div className="mb-[0.75rem] flex items-center justify-between">
                        <span className="text-[0.8125rem] font-semibold text-[#54655C]">
                          {t.cart.totalLabel} ({totalItems})
                        </span>
                        <span className="font-serif text-[1.5rem] font-bold tabular-nums text-[#143623]">
                          {formatRupiah(verifiedOrder.subtotal)}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={isCheckoutButtonDisabled || submittingOrder}
                        onClick={handleProceedPayment}
                        className="inline-flex min-h-[52px] w-full items-center justify-center gap-[0.5rem] rounded-xl bg-[#163826] px-[1.25rem] py-[0.875rem] text-[0.9375rem] font-extrabold text-white transition hover:bg-[#235238] disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600"
                      >
                        <span>
                          {shopStatus.isOpen
                            ? submittingOrder
                              ? "Menyimpan..."
                              : t.cart.continueBtn
                            : t.cart.closedCheckoutBtn.replace(
                                "{time}",
                                shopStatus.openLabel,
                              )}
                        </span>
                        {shopStatus.isOpen && (
                          <ArrowRight className="h-4 w-4" />
                        )}
                      </button>
                    </>
                  ) : (
                    <div className="space-y-[0.5rem]">
                      {isPaymentExpired ? (
                        <button
                          type="button"
                          disabled
                          className="inline-flex min-h-[52px] w-full cursor-not-allowed items-center justify-center gap-[0.5rem] rounded-xl bg-stone-300 px-[1.25rem] py-[0.875rem] text-[0.875rem] font-extrabold text-stone-600"
                        >
                          <WhatsAppIcon className="h-4 w-4 shrink-0" />
                          <span>{t.cart.confirmWaBtn}</span>
                        </button>
                      ) : (
                        <a
                          href={buildWhatsAppOrderUrl()}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={handleConfirmWaClick}
                          aria-disabled={waCooldown > 0}
                          className={`inline-flex min-h-[52px] w-full items-center justify-center gap-[0.5rem] rounded-xl px-[1.25rem] py-[0.875rem] text-[0.875rem] font-extrabold text-white transition ${
                            waCooldown > 0
                              ? "cursor-not-allowed bg-[#163826]/60"
                              : "bg-[#163826] hover:bg-[#235238]"
                          }`}
                        >
                          <WhatsAppIcon className="h-4 w-4 shrink-0" />
                          <span>
                            {waCooldown > 0
                              ? t.cart.cooldownBtn.replace(
                                  "{s}",
                                  String(waCooldown),
                                )
                              : t.cart.confirmWaBtn}
                          </span>
                        </a>
                      )}
                      <div className="grid grid-cols-2 gap-[0.5rem]">
                        <button
                          type="button"
                          onClick={() =>
                            isPaymentExpired
                              ? handleReorderReset()
                              : setCheckoutStep("cart")
                          }
                          className="min-h-[44px] rounded-xl border border-[#1E352B]/20 px-[0.75rem] py-[0.625rem] text-[0.75rem] font-bold text-[#1E352B] hover:bg-[#EBF0E6]"
                        >
                          {isPaymentExpired
                            ? t.cart.reorderBtn
                            : t.cart.backEditBtn}
                        </button>
                        <button
                          type="button"
                          onClick={handleFinishOrder}
                          className="min-h-[44px] rounded-xl border border-[#1E352B]/20 px-[0.75rem] py-[0.625rem] text-[0.75rem] font-bold text-[#1E352B] hover:bg-[#EBF0E6]"
                        >
                          {t.cart.doneClearBtn}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      {/* POPUP TERIMA KASIH */}
      <AnimatePresence>
        {paidPopupOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0F2418]/70 p-[1rem] backdrop-blur-sm"
            onClick={() => setPaidPopupOrder(null)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.92, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white p-[1.5rem] text-center shadow-2xl"
            >
              <span className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#EBF0E6] text-[#163826]">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <h3 className="mt-[0.875rem] font-serif text-[1.375rem] font-bold text-[#143623]">
                Terima kasih, pesanan sedang kami cek!
              </h3>
              <p className="mt-[0.5rem] text-[0.875rem] text-[#54655C]">
                Order ID{" "}
                <strong className="font-mono text-[#163826]">
                  {paidPopupOrder.order_code}
                </strong>{" "}
                telah tercatat. Pesanan segera diproses setelah pembayaran
                diverifikasi kasir.
              </p>
              <button
                type="button"
                onClick={() => setPaidPopupOrder(null)}
                className="mt-[1.25rem] inline-flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#163826] px-[1.25rem] py-[0.75rem] text-[0.875rem] font-bold text-white hover:bg-[#235238]"
              >
                Tutup
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function App() {
  if (
    typeof window !== "undefined" &&
    window.location.pathname.startsWith("/admin")
  ) {
    return <AdminPage />;
  }
  return <CustomerApp />;
}
