import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type MenuCategory =
  | "Heavy Meals"
  | "Coffee"
  | "Non Coffee"
  | "Mie"
  | "Snack";
export type VariantKey = "Hot" | "Iced" | "Serve";
export type OrderType = "dine-in" | "takeaway";
export type PaymentMethod = "qris" | "dana" | "seabank";
export type OrderStatus =
  | "Menunggu Konfirmasi"
  | "Diproses"
  | "Selesai"
  | "Dibatalkan";

export interface MenuRow {
  id: string;
  name: string;
  price_raw: string;
  price_hot: number | null;
  price_iced: number | null;
  price_serve: number | null;
  category: MenuCategory;
  available: boolean;
  badge: string | null;
  temperature: "Iced" | "Hot" | "Hot / Iced" | "Serve";
  description_id: string;
  description_en: string;
  sort_order: number;
}

export interface ServerOrderItem {
  item_id: string;
  name: string;
  category: MenuCategory;
  variant: VariantKey;
  unit_price: number;
  qty: number;
  line_total: number;
}

export interface ServerOrder {
  id: string;
  order_code: string;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  order_type: OrderType;
  table_no: number | null;
  items: ServerOrderItem[];
  subtotal: number;
  unique_code: number;
  total_amount: number;
  payment_method: PaymentMethod;
  notes: string;
  status: OrderStatus;
}

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? "").trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false },
    })
  : null;

/** Format harga Rupiah tanpa spasi setelah Rp, contoh: Rp47.123 */
export const formatRupiah = (amount: number) =>
  `Rp${Math.round(amount).toLocaleString("id-ID")}`;

export const paymentMethodLabel = (method: PaymentMethod) => {
  if (method === "qris") return "QRIS";
  if (method === "dana") return "DANA";
  return "SeaBank";
};

export const formatWaLocal = (phone62: string) =>
  phone62.startsWith("62") ? `0${phone62.slice(2)}` : phone62;
