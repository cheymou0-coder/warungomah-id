-- =====================================================================
-- SKEMA DATABASE WARUNGOMAH.ID (SUPABASE / POSTGRESQL)
-- Cara pakai: Buka Supabase -> SQL Editor -> New Query -> Paste semua -> Run
-- Aman dijalankan ulang (tidak menimpa status menu yang sudah diubah admin).
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. PENGATURAN TOKO (JUMLAH MEJA & PASSWORD ADMIN TER-HASH)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  total_meja integer NOT NULL DEFAULT 20 CHECK (total_meja BETWEEN 1 AND 200),
  admin_password_hash text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- GANTI PASSWORD DEFAULT DI SINI SEBELUM DIJALANKAN (default: warungomah2027)
INSERT INTO public.app_settings (id, total_meja, admin_password_hash)
VALUES (1, 20, crypt('warungomah2027', gen_salt('bf')))
ON CONFLICT (id) DO NOTHING;

-- 2. TABEL MENU (HARGA ASLI & STATUS TERSEDIA/HABIS DI BACKEND)
CREATE TABLE IF NOT EXISTS public.menus (
  id text PRIMARY KEY,
  name text NOT NULL,
  price_raw text NOT NULL,
  price_hot integer,
  price_iced integer,
  price_serve integer,
  category text NOT NULL CHECK (category IN ('Heavy Meals', 'Coffee', 'Non Coffee', 'Mie', 'Snack')),
  available boolean NOT NULL DEFAULT true,
  badge text,
  temperature text NOT NULL CHECK (temperature IN ('Iced', 'Hot', 'Hot / Iced', 'Serve')),
  description_id text NOT NULL,
  description_en text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. TABEL PESANAN (RIWAYAT ORDER & PEMASUKAN)
CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_code text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  customer_name text NOT NULL,
  customer_phone text NOT NULL,
  order_type text NOT NULL CHECK (order_type IN ('dine-in', 'takeaway')),
  table_no integer,
  items jsonb NOT NULL,
  subtotal integer NOT NULL,
  unique_code integer NOT NULL CHECK (unique_code BETWEEN 1 AND 999),
  total_amount integer NOT NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('qris', 'dana', 'seabank')),
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'Menunggu Konfirmasi'
    CHECK (status IN ('Menunggu Konfirmasi', 'Diproses', 'Selesai', 'Dibatalkan')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);

-- 4. KEAMANAN RLS (Row Level Security)
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menus ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;

-- Publik hanya boleh MEMBACA daftar menu (tidak bisa ubah harga/stok langsung)
REVOKE ALL ON public.app_settings FROM anon, authenticated;
REVOKE ALL ON public.orders FROM anon, authenticated;
REVOKE ALL ON public.menus FROM anon, authenticated;
GRANT SELECT ON public.menus TO anon, authenticated;

DROP POLICY IF EXISTS "Public can read menus" ON public.menus;
CREATE POLICY "Public can read menus"
  ON public.menus
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Aktifkan Realtime untuk tabel menus agar perubahan Habis/Tersedia langsung tampil di website customer
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.menus;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 5. SEED 42 MENU ASLI WARUNGOMAH.ID (harga dalam Rupiah penuh)
INSERT INTO public.menus (
  id, name, price_raw, price_hot, price_iced, price_serve,
  category, available, badge, temperature, description_id, description_en, sort_order
) VALUES
  -- HEAVY MEALS (15)
  ('nasi-goreng-kampoeng', 'Nasi Goreng Kampoeng', '16', NULL, NULL, 16000, 'Heavy Meals', true, NULL, 'Serve', 'Nasi goreng bumbu kampoeng gurih disajikan hangat.', 'Savory village-style fried rice served warm.', 1),
  ('nasi-goreng-komplit', 'Nasi Goreng Komplit', '17', NULL, NULL, 17000, 'Heavy Meals', true, NULL, 'Serve', 'Nasi goreng porsi komplit dengan isian lengkap yang mengenyangkan.', 'Hearty complete fried rice with full toppings.', 2),
  ('nasi-goreng-rempah-bakso', 'Nasi Goreng Rempah + Bakso', '12', NULL, NULL, 12000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Nasi goreng bumbu rempah hangat dengan topping bakso.', 'Spiced fried rice topped with savory meatballs.', 3),
  ('nasi-goreng-rempah-ayam', 'Nasi Goreng Rempah + Ayam', '12', NULL, NULL, 12000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Nasi goreng bumbu rempah harum dengan topping ayam.', 'Spiced fried rice served with chicken topping.', 4),
  ('nasi-goreng-rempah-sosis', 'Nasi Goreng Rempah + Sosis', '10', NULL, NULL, 10000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Nasi goreng bumbu rempah praktis dengan potongan sosis.', 'Spiced fried rice paired with sliced sausage.', 5),
  ('ayam-cabe-ijo-nasi', 'Ayam Cabe Ijo + Nasi', '15', NULL, NULL, 15000, 'Heavy Meals', true, NULL, 'Serve', 'Ayam gurih dengan sambal cabe ijo segar lengkap bersama nasi hangat.', 'Savory chicken with green chili sambal and warm rice.', 6),
  ('ayam-sambal-matah-nasi', 'Ayam Sambal Matah + Nasi', '17', NULL, NULL, 17000, 'Heavy Meals', true, NULL, 'Serve', 'Ayam dengan sambal matah pedas segar disajikan bersama nasi hangat.', 'Chicken topped with fresh Balinese sambal matah and rice.', 7),
  ('ayam-geprek-nasi', 'Ayam Geprek + Nasi', '13', NULL, NULL, 13000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Ayam crispy geprek sambal pedas lengkap dengan nasi hangat.', 'Crispy smashed chicken with spicy chili paste and rice.', 8),
  ('ayam-saus-korean-nasi', 'Ayam Saus Korean + Nasi', '13', NULL, NULL, 13000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Ayam balut saus ala Korea manis pedas lengkap dengan nasi hangat.', 'Sweet and spicy Korean-style glazed chicken with rice.', 9),
  ('ayam-asam-manis-nasi', 'Ayam Asam Manis + Nasi', '17', NULL, NULL, 17000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Ayam bersaus asam manis segar disajikan bersama nasi hangat.', 'Sweet and sour sauced chicken served with warm rice.', 10),
  ('ayam-black-paper-nasi', 'Ayam Black Paper + Nasi', '17', NULL, NULL, 17000, 'Heavy Meals', true, NULL, 'Serve', 'Ayam saus lada hitam gurih hangat lengkap dengan nasi putih.', 'Savory black pepper chicken served with warm rice.', 11),
  ('ayam-bakar-nasi', 'Ayam Bakar + Nasi', '18', NULL, NULL, 18000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Ayam bakar bumbu meresap disajikan hangat bersama nasi.', 'Grilled marinated chicken served with warm rice.', 12),
  ('ayam-kalasan-nasi', 'Ayam Kalasan + Nasi', '16', NULL, NULL, 16000, 'Heavy Meals', true, 'Best Seller', 'Serve', 'Ayam goreng kalasan gurih manis lengkap dengan nasi hangat.', 'Kalasan-style savory sweet fried chicken with rice.', 13),
  ('sop-daging-sapi-nasi', 'Sop Daging Sapi + Nasi', '27', NULL, NULL, 27000, 'Heavy Meals', true, NULL, 'Serve', 'Sop daging sapi kuah gurih hangat disajikan lengkap bersama nasi.', 'Warm savory beef soup served with steamed rice.', 14),
  ('soto-medan-nasi', 'Soto Medan + Nasi', '18', NULL, NULL, 18000, 'Heavy Meals', true, NULL, 'Serve', 'Soto Medan kuah rempah santan gurih lengkap bersama nasi hangat.', 'Rich spiced coconut Medan soto served with warm rice.', 15),
  -- COFFEE (13)
  ('espresso', 'Espresso', '12', 12000, NULL, NULL, 'Coffee', true, NULL, 'Hot', 'Ekstrak kopi murni berkarakter pekat dan aromatik.', 'Rich and aromatic single espresso shot.', 16),
  ('americano', 'Americano', '13/15', 13000, 15000, NULL, 'Coffee', true, NULL, 'Hot / Iced', 'Espresso dengan air panas atau dingin yang ringan dan bersih.', 'Clean espresso diluted hot or over ice.', 17),
  ('cappuccino', 'Cappuccino', '15/17', 15000, 17000, NULL, 'Coffee', true, NULL, 'Hot / Iced', 'Perpaduan seimbang espresso, susu hangat, dan foam lembut.', 'Balanced espresso with steamed milk and soft foam.', 18),
  ('vietnam-drip', 'Vietnam Drip', '16', 16000, 16000, NULL, 'Coffee', true, 'Best Seller', 'Hot / Iced', 'Kopi seduh filter Vietnam klasik dengan rasa tebal dan manis pas.', 'Classic Vietnamese drip coffee with bold sweet balance.', 19),
  ('sanger-classic', 'Sanger Classic', '13/16', 13000, 16000, NULL, 'Coffee', true, 'Best Seller', 'Hot / Iced', 'Kopi sanger klasik mantap pilihan untuk sajian panas maupun dingin.', 'Classic robust sanger coffee served hot or iced.', 20),
  ('kopi-pandan', 'Kopi Pandan', '16/18', 16000, 18000, NULL, 'Coffee', true, 'Best Seller', 'Hot / Iced', 'Kopi susu harum aroma pandan yang lembut dan unik.', 'Smooth milk coffee infused with fragrant pandan notes.', 21),
  ('kopi-gula-aren', 'Kopi Gula Aren', '15/17', 15000, 17000, NULL, 'Coffee', true, 'Best Seller', 'Hot / Iced', 'Kopi susu berpadu manis legit gula aren pilihan.', 'Creamy milk coffee sweetened with palm sugar.', 22),
  ('kopi-hazelnut', 'Kopi Hazelnut', '16/18', 16000, 18000, NULL, 'Coffee', true, 'Best Seller', 'Hot / Iced', 'Kopi susu creamy dengan aroma kacang hazelnut panggang.', 'Creamy milk coffee accented with roasted hazelnut.', 23),
  ('kopi-caramel', 'Kopi Caramel', '16/18', 16000, 18000, NULL, 'Coffee', true, 'Best Seller', 'Hot / Iced', 'Kopi susu lembut dengan sentuhan karamel manis gurih.', 'Smooth milk coffee finished with rich caramel.', 24),
  ('kopi-susu', 'Kopi Susu', '16/18', 16000, 18000, NULL, 'Coffee', true, 'Best Seller', 'Hot / Iced', 'Kopi susu andalan yang seimbang dan nyaman dinikmati setiap hari.', 'Everyday balanced signature milk coffee.', 25),
  ('kopi-taro', 'Kopi Taro', '16/18', 16000, 18000, NULL, 'Coffee', true, NULL, 'Hot / Iced', 'Kombinasi kopi susu dengan rasa taro manis lembut.', 'Milk coffee blended with sweet velvety taro.', 26),
  ('kopi-matcha', 'Kopi Matcha', '16/18', 16000, 18000, NULL, 'Coffee', true, NULL, 'Hot / Iced', 'Lapisan kopi susu berpadu matcha creamy yang menyegarkan.', 'Milk coffee layered with creamy earthy matcha.', 27),
  ('kopi-redvelvet', 'Kopi Redvelvet', '16/18', 16000, 18000, NULL, 'Coffee', true, NULL, 'Hot / Iced', 'Perpaduan unik kopi susu dan red velvet creamy.', 'Signature milk coffee paired with creamy red velvet.', 28),
  -- NON COFFEE (8)
  ('green-tea', 'Green Tea', '14/16', 14000, 16000, NULL, 'Non Coffee', true, NULL, 'Hot / Iced', 'Minuman teh hijau creamy yang ringan dan menenangkan.', 'Light and calming creamy green tea beverage.', 29),
  ('thai-tea', 'Thai Tea', '14/16', 14000, 16000, NULL, 'Non Coffee', true, NULL, 'Hot / Iced', 'Teh Thailand aromatik berpadu susu manis creamy klasik.', 'Classic aromatic Thai tea blended with sweet milk.', 30),
  ('taro-latte', 'Taro Latte', '13/15', 13000, 15000, NULL, 'Non Coffee', true, 'Best Seller', 'Hot / Iced', 'Taro manis lembut berpadu susu segar yang creamy.', 'Sweet velvety taro blended with fresh creamy milk.', 31),
  ('cokelat-latte', 'Cokelat Latte', '13/15', 13000, 15000, NULL, 'Non Coffee', true, NULL, 'Hot / Iced', 'Cokelat kental lembut berpadu susu hangat atau dingin.', 'Rich smooth chocolate paired with hot or chilled milk.', 32),
  ('matcha-latte', 'Matcha Latte', '13/15', 13000, 15000, NULL, 'Non Coffee', true, 'Best Seller', 'Hot / Iced', 'Matcha creamy lembut berpadu susu putih segar.', 'Creamy matcha balanced with fresh milk.', 33),
  ('redvelvet-latte', 'Redvelvet Latte', '13/15', 13000, 15000, NULL, 'Non Coffee', true, 'Best Seller', 'Hot / Iced', 'Susu creamy bernuansa red velvet manis lembut tanpa kopi.', 'Non-coffee creamy red velvet milk drink.', 34),
  ('lemon-tea', 'Lemon Tea', '13/16', 13000, 16000, NULL, 'Non Coffee', true, NULL, 'Hot / Iced', 'Teh segar berpadu perasan lemon asam manis menyegarkan.', 'Crisp tea brightened with tangy lemon notes.', 35),
  ('tea-lychee', 'Tea Lychee', '15/17', 15000, 17000, NULL, 'Non Coffee', true, NULL, 'Hot / Iced', 'Teh manis wangi dengan kesegaran rasa buah leci.', 'Fragrant sweet tea refreshed with lychee flavor.', 36),
  -- MIE (3)
  ('mie-goreng', 'Mie Goreng', '12', NULL, NULL, 12000, 'Mie', true, NULL, 'Serve', 'Mie goreng hangat bumbu gurih klasik untuk teman nongkrong.', 'Classic savory fried noodles served warm.', 37),
  ('mie-kuah', 'Mie Kuah', '12', NULL, NULL, 12000, 'Mie', true, NULL, 'Serve', 'Mie kuah hangat berbumbu gurih nyaman dinikmati kapan saja.', 'Comforting warm noodle soup with savory broth.', 38),
  ('mie-banglades', 'Mie Banglades', '16', NULL, NULL, 16000, 'Mie', true, NULL, 'Serve', 'Mie rempah gurih khas nyemek pedas aromatik.', 'Aromatic spiced semi-dry noodles with rich seasoning.', 39),
  -- SNACK (3)
  ('kentang-goreng', 'Kentang Goreng', '13', NULL, NULL, 13000, 'Snack', true, NULL, 'Serve', 'Kentang goreng renyah gurih cocok untuk camilan santai.', 'Crispy golden french fries made for snacking.', 40),
  ('jamur-enoki', 'Jamur Enoki', '18', NULL, NULL, 18000, 'Snack', true, NULL, 'Serve', 'Jamur enoki goreng renyah gurih untuk berbagi bersama teman.', 'Crispy fried enoki mushrooms great for sharing.', 41),
  ('pisang-cokelat-keju', 'Pisang Cokelat Keju', '15', NULL, NULL, 15000, 'Snack', true, NULL, 'Serve', 'Pisang goreng hangat dengan topping cokelat manis dan parutan keju.', 'Warm fried banana topped with chocolate and grated cheese.', 42)
ON CONFLICT (id) DO NOTHING;

-- 6. HELPER NORMALISASI NOMOR WHATSAPP INDONESIA
CREATE OR REPLACE FUNCTION public.normalize_wa_id(p_raw text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_digits text;
  v_sub text;
BEGIN
  v_digits := regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g');
  IF v_digits = '' THEN
    RETURN NULL;
  END IF;
  IF left(v_digits, 2) = '08' THEN
    v_digits := '62' || substr(v_digits, 2);
  ELSIF left(v_digits, 1) = '8' THEN
    v_digits := '62' || v_digits;
  ELSIF left(v_digits, 3) <> '628' THEN
    RETURN NULL;
  END IF;
  IF length(v_digits) < 10 OR length(v_digits) > 15 THEN
    RETURN NULL;
  END IF;
  v_sub := substr(v_digits, 4);
  IF v_sub ~ '^([0-9])\1{6,}$' THEN
    RETURN NULL;
  END IF;
  RETURN v_digits;
END;
$$;

-- 7. RPC PUBLIK: AMBIL PENGATURAN JUMLAH MEJA SAJA (TANPA PASSWORD)
CREATE OR REPLACE FUNCTION public.get_public_settings()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_total_meja integer;
BEGIN
  SELECT total_meja INTO v_total_meja FROM public.app_settings WHERE id = 1;
  RETURN jsonb_build_object('total_meja', coalesce(v_total_meja, 20));
END;
$$;

-- 8. RPC PUBLIK: BUAT PESANAN (HARGA & TOTAL 100% DIHITUNG ULANG DI BACKEND!)
-- Perhatikan: fungsi ini SAMA SEKALI TIDAK menerima harga/subtotal/total dari frontend.
CREATE OR REPLACE FUNCTION public.create_order(
  p_customer_name text,
  p_customer_phone text,
  p_order_type text,
  p_table_no text,
  p_items jsonb,
  p_payment_method text,
  p_notes text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_name text;
  v_phone text;
  v_notes text;
  v_table_clean text;
  v_table_num integer;
  v_total_meja integer;
  v_entry jsonb;
  v_item_id text;
  v_variant text;
  v_qty_raw text;
  v_qty integer;
  v_menu public.menus%ROWTYPE;
  v_unit_price integer;
  v_line_total integer;
  v_subtotal integer := 0;
  v_verified_items jsonb := '[]'::jsonb;
  v_ymd text;
  v_unique_code integer;
  v_order_code text;
  v_attempts integer := 0;
  v_order public.orders%ROWTYPE;
BEGIN
  SELECT total_meja INTO v_total_meja FROM public.app_settings WHERE id = 1;
  v_total_meja := coalesce(v_total_meja, 20);

  v_name := left(btrim(regexp_replace(coalesce(p_customer_name, ''), '[\r\n\t]+', ' ', 'g')), 50);
  IF v_name = '' THEN
    RAISE EXCEPTION 'Nama pemesan wajib diisi';
  END IF;

  v_phone := public.normalize_wa_id(p_customer_phone);
  IF v_phone IS NULL THEN
    RAISE EXCEPTION 'Nomor WhatsApp tidak valid';
  END IF;

  IF p_payment_method NOT IN ('qris', 'dana', 'seabank') THEN
    RAISE EXCEPTION 'Metode pembayaran tidak valid';
  END IF;

  -- VALIDASI NOMOR MEJA DI BACKEND
  IF p_order_type = 'dine-in' THEN
    v_table_clean := btrim(coalesce(p_table_no, ''));
    IF v_table_clean = '' OR v_table_clean !~ '^[0-9]+$' OR length(v_table_clean) > 6 THEN
      RAISE EXCEPTION 'Nomor meja tidak valid';
    END IF;
    v_table_num := v_table_clean::integer;
    IF v_table_num < 1 OR v_table_num > v_total_meja THEN
      RAISE EXCEPTION 'Nomor meja tidak valid';
    END IF;
  ELSIF p_order_type = 'takeaway' THEN
    v_table_num := NULL;
  ELSE
    RAISE EXCEPTION 'Tipe pesanan tidak valid';
  END IF;

  v_notes := left(btrim(regexp_replace(coalesce(p_notes, ''), '[\r\n\t]+', ' ', 'g')), 200);

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Keranjang masih kosong';
  END IF;
  IF jsonb_array_length(p_items) > 40 THEN
    RAISE EXCEPTION 'Jumlah baris pesanan melebihi batas';
  END IF;

  -- HITUNG ULANG SETIAP ITEM DARI TABEL public.menus (ABAIKAN HARGA FRONTEND!)
  FOR v_entry IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_id := btrim(coalesce(v_entry->>'item_id', ''));
    v_variant := btrim(coalesce(v_entry->>'variant', ''));
    v_qty_raw := btrim(coalesce(v_entry->>'qty', ''));

    IF v_qty_raw = '' OR v_qty_raw !~ '^[0-9]+$' OR length(v_qty_raw) > 3 THEN
      RAISE EXCEPTION 'Jumlah item tidak valid';
    END IF;
    v_qty := v_qty_raw::integer;
    IF v_qty < 1 OR v_qty > 50 THEN
      RAISE EXCEPTION 'Jumlah item harus antara 1 sampai 50';
    END IF;

    SELECT * INTO v_menu FROM public.menus WHERE id = v_item_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Menu tidak ditemukan';
    END IF;
    IF NOT v_menu.available THEN
      RAISE EXCEPTION 'Menu "%" sedang habis', v_menu.name;
    END IF;

    IF v_variant = 'Hot' THEN
      v_unit_price := v_menu.price_hot;
    ELSIF v_variant = 'Iced' THEN
      v_unit_price := v_menu.price_iced;
    ELSIF v_variant = 'Serve' THEN
      v_unit_price := v_menu.price_serve;
    ELSE
      RAISE EXCEPTION 'Varian menu tidak valid';
    END IF;

    IF v_unit_price IS NULL OR v_unit_price <= 0 THEN
      RAISE EXCEPTION 'Varian tidak tersedia untuk "%"', v_menu.name;
    END IF;

    v_line_total := v_unit_price * v_qty;
    v_subtotal := v_subtotal + v_line_total;

    v_verified_items := v_verified_items || jsonb_build_array(
      jsonb_build_object(
        'item_id', v_menu.id,
        'name', v_menu.name,
        'category', v_menu.category,
        'variant', v_variant,
        'unit_price', v_unit_price,
        'qty', v_qty,
        'line_total', v_line_total
      )
    );
  END LOOP;

  -- BUAT ORDER ID (ORD-YYYYMMDD-XXX) & KODE UNIK 3 DIGIT
  v_ymd := to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYYMMDD');
  LOOP
    v_unique_code := floor(random() * 999 + 1)::integer;
    v_order_code := 'ORD-' || v_ymd || '-' || lpad(v_unique_code::text, 3, '0');
    EXIT WHEN NOT EXISTS (SELECT 1 FROM public.orders WHERE order_code = v_order_code);
    v_attempts := v_attempts + 1;
    IF v_attempts > 1500 THEN
      v_order_code := 'ORD-' || v_ymd || '-' || lpad(v_unique_code::text, 3, '0') || '-' || substr(md5(random()::text), 1, 3);
      EXIT;
    END IF;
  END LOOP;

  INSERT INTO public.orders (
    order_code, customer_name, customer_phone, order_type, table_no,
    items, subtotal, unique_code, total_amount, payment_method, notes, status
  ) VALUES (
    v_order_code, v_name, v_phone, p_order_type, v_table_num,
    v_verified_items, v_subtotal, v_unique_code, v_subtotal + v_unique_code,
    p_payment_method, v_notes, 'Menunggu Konfirmasi'
  )
  RETURNING * INTO v_order;

  RETURN jsonb_build_object(
    'id', v_order.id,
    'order_code', v_order.order_code,
    'created_at', v_order.created_at,
    'customer_name', v_order.customer_name,
    'customer_phone', v_order.customer_phone,
    'order_type', v_order.order_type,
    'table_no', v_order.table_no,
    'items', v_order.items,
    'subtotal', v_order.subtotal,
    'unique_code', v_order.unique_code,
    'total_amount', v_order.total_amount,
    'payment_method', v_order.payment_method,
    'notes', v_order.notes,
    'status', v_order.status
  );
END;
$$;

-- 9. RPC PUBLIK: UPDATE METODE BAYAR SAAT CUSTOMER GANTI QRIS/DANA/SEABANK DI STEP 2
CREATE OR REPLACE FUNCTION public.update_order_payment_method(
  p_order_code text,
  p_customer_phone text,
  p_payment_method text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_phone text;
  v_updated integer;
BEGIN
  IF p_payment_method NOT IN ('qris', 'dana', 'seabank') THEN
    RETURN false;
  END IF;
  v_phone := public.normalize_wa_id(p_customer_phone);
  IF v_phone IS NULL THEN
    RETURN false;
  END IF;
  UPDATE public.orders
  SET payment_method = p_payment_method, updated_at = now()
  WHERE order_code = p_order_code
    AND customer_phone = v_phone
    AND status = 'Menunggu Konfirmasi';
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- 10. HELPER INTERNAL: CEK PASSWORD ADMIN (DI-HASH)
CREATE OR REPLACE FUNCTION public._check_admin_password(p_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_hash text;
BEGIN
  SELECT admin_password_hash INTO v_hash FROM public.app_settings WHERE id = 1;
  IF v_hash IS NULL OR p_password IS NULL OR p_password = '' THEN
    RETURN false;
  END IF;
  RETURN crypt(p_password, v_hash) = v_hash;
END;
$$;
REVOKE ALL ON FUNCTION public._check_admin_password(text) FROM PUBLIC, anon, authenticated;

-- 11. RPC ADMIN: LOGIN
CREATE OR REPLACE FUNCTION public.admin_verify_login(p_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  RETURN public._check_admin_password(p_password);
END;
$$;

-- 12. RPC ADMIN: AMBIL RIWAYAT PESANAN + TOTAL PEMASUKAN HARI INI + TOTAL MEJA
CREATE OR REPLACE FUNCTION public.admin_list_orders(
  p_password text,
  p_today_only boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_today_start timestamptz;
  v_today_end timestamptz;
  v_orders jsonb;
  v_today_revenue bigint;
  v_total_meja integer;
BEGIN
  IF NOT public._check_admin_password(p_password) THEN
    RAISE EXCEPTION 'Password admin salah';
  END IF;

  v_today_start := date_trunc('day', now() AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'Asia/Jakarta';
  v_today_end := v_today_start + interval '1 day';

  SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o.created_at DESC), '[]'::jsonb)
  INTO v_orders
  FROM public.orders o
  WHERE (NOT p_today_only)
     OR (o.created_at >= v_today_start AND o.created_at < v_today_end);

  SELECT coalesce(sum(total_amount), 0)::bigint
  INTO v_today_revenue
  FROM public.orders
  WHERE created_at >= v_today_start
    AND created_at < v_today_end
    AND status IN ('Diproses', 'Selesai');

  SELECT total_meja INTO v_total_meja FROM public.app_settings WHERE id = 1;

  RETURN jsonb_build_object(
    'orders', v_orders,
    'today_revenue', v_today_revenue,
    'total_meja', coalesce(v_total_meja, 20)
  );
END;
$$;

-- 13. RPC ADMIN: UBAH STATUS PESANAN
CREATE OR REPLACE FUNCTION public.admin_update_order_status(
  p_password text,
  p_order_id uuid,
  p_status text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_updated integer;
BEGIN
  IF NOT public._check_admin_password(p_password) THEN
    RAISE EXCEPTION 'Password admin salah';
  END IF;
  IF p_status NOT IN ('Menunggu Konfirmasi', 'Diproses', 'Selesai', 'Dibatalkan') THEN
    RAISE EXCEPTION 'Status tidak valid';
  END IF;
  UPDATE public.orders
  SET status = p_status, updated_at = now()
  WHERE id = p_order_id;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- 14. RPC ADMIN: TANDAI MENU HABIS / TERSEDIA
CREATE OR REPLACE FUNCTION public.admin_toggle_menu_availability(
  p_password text,
  p_menu_id text,
  p_available boolean
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_updated integer;
BEGIN
  IF NOT public._check_admin_password(p_password) THEN
    RAISE EXCEPTION 'Password admin salah';
  END IF;
  UPDATE public.menus
  SET available = p_available, updated_at = now()
  WHERE id = p_menu_id;
  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated > 0;
END;
$$;

-- 15. RPC ADMIN: UBAH JUMLAH MEJA (TOTAL_MEJA)
CREATE OR REPLACE FUNCTION public.admin_update_total_meja(
  p_password text,
  p_total_meja integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT public._check_admin_password(p_password) THEN
    RAISE EXCEPTION 'Password admin salah';
  END IF;
  IF p_total_meja IS NULL OR p_total_meja < 1 OR p_total_meja > 200 THEN
    RAISE EXCEPTION 'Jumlah meja harus antara 1 sampai 200';
  END IF;
  UPDATE public.app_settings
  SET total_meja = p_total_meja, updated_at = now()
  WHERE id = 1;
  RETURN p_total_meja;
END;
$$;

-- IZIN EKSEKUSI RPC UNTUK FRONTEND
GRANT EXECUTE ON FUNCTION public.normalize_wa_id(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_public_settings() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order(text, text, text, text, jsonb, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_order_payment_method(text, text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_verify_login(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_orders(text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_order_status(text, uuid, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_toggle_menu_availability(text, text, boolean) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_total_meja(text, integer) TO anon, authenticated;