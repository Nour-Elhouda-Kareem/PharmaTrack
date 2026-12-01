
CREATE TYPE public.app_role AS ENUM ('manager', 'pharmacist');
CREATE TYPE public.movement_type AS ENUM ('purchase_received', 'sale', 'adjustment', 'removal');
CREATE TYPE public.purchase_status AS ENUM ('pending', 'received');
CREATE TYPE public.payment_method AS ENUM ('cash', 'card');

-- ---------- Staff ----------
CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  UNIQUE (user_id, role)
);
GRANT SELECT, INSERT, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;
REVOKE EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_staff()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid())
$$;
REVOKE EXECUTE ON FUNCTION public.is_staff() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_staff() TO authenticated, service_role;

CREATE POLICY "Own profile or manager can read" ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Own profile can update" ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));

CREATE POLICY "Own roles or manager can read" ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR (SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers can add roles" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'manager')));
CREATE POLICY "Managers can remove other people's roles" ON public.user_roles FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'manager')) AND user_id <> (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''), COALESCE(NEW.email, ''))
  ON CONFLICT (id) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.user_roles) THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'manager');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM public, anon, authenticated;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ---------- Medicines ----------
CREATE SEQUENCE public.medicine_code_seq START 1;
CREATE TABLE public.medicines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE DEFAULT ('MED-' || lpad(nextval('public.medicine_code_seq')::text, 4, '0')),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  generic_name text NOT NULL DEFAULT '',
  barcode text UNIQUE,
  category text NOT NULL DEFAULT 'General',
  manufacturer text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  selling_price numeric(12,2) NOT NULL CHECK (selling_price > 0),
  purchase_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  min_stock integer NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  unit text NOT NULL DEFAULT 'Box',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX medicines_name_idx ON public.medicines (name);
CREATE INDEX medicines_category_idx ON public.medicines (category);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.medicines TO authenticated;
GRANT ALL ON public.medicines TO service_role;
ALTER TABLE public.medicines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read medicines" ON public.medicines FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff can add medicines" ON public.medicines FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff can edit medicines" ON public.medicines FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff can delete medicines" ON public.medicines FOR DELETE TO authenticated USING ((SELECT public.is_staff()));

-- ---------- Suppliers ----------
CREATE TABLE public.suppliers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  contact_person text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.suppliers TO authenticated;
GRANT ALL ON public.suppliers TO service_role;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read suppliers" ON public.suppliers FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff can add suppliers" ON public.suppliers FOR INSERT TO authenticated WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff can edit suppliers" ON public.suppliers FOR UPDATE TO authenticated USING ((SELECT public.is_staff())) WITH CHECK ((SELECT public.is_staff()));
CREATE POLICY "Staff can delete suppliers" ON public.suppliers FOR DELETE TO authenticated USING ((SELECT public.is_staff()));

-- ---------- Purchases ----------
CREATE SEQUENCE public.purchase_number_seq START 1;
CREATE TABLE public.purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE DEFAULT ('PO-' || lpad(nextval('public.purchase_number_seq')::text, 5, '0')),
  supplier_id uuid NOT NULL REFERENCES public.suppliers(id) ON DELETE RESTRICT,
  status public.purchase_status NOT NULL DEFAULT 'pending',
  total numeric(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  notes text NOT NULL DEFAULT '',
  created_by uuid,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  received_at timestamptz
);
CREATE INDEX purchases_supplier_id_idx ON public.purchases (supplier_id, created_at DESC);
GRANT SELECT, DELETE ON public.purchases TO authenticated;
GRANT ALL ON public.purchases TO service_role;
ALTER TABLE public.purchases ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read purchases" ON public.purchases FOR SELECT TO authenticated USING ((SELECT public.is_staff()));
CREATE POLICY "Staff can delete pending purchases" ON public.purchases FOR DELETE TO authenticated USING ((SELECT public.is_staff()) AND status = 'pending');

CREATE TABLE public.purchase_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid NOT NULL REFERENCES public.purchases(id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  purchase_price numeric(12,2) NOT NULL CHECK (purchase_price >= 0),
  batch_number text NOT NULL CHECK (length(btrim(batch_number)) > 0),
  expiry_date date NOT NULL
);
CREATE INDEX purchase_items_purchase_id_idx ON public.purchase_items (purchase_id);
CREATE INDEX purchase_items_medicine_id_idx ON public.purchase_items (medicine_id);
GRANT SELECT ON public.purchase_items TO authenticated;
GRANT ALL ON public.purchase_items TO service_role;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read purchase items" ON public.purchase_items FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

-- ---------- Batches ----------
CREATE TABLE public.medicine_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id uuid NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  batch_number text NOT NULL,
  quantity integer NOT NULL CHECK (quantity >= 0),
  purchase_price numeric(12,2) NOT NULL DEFAULT 0 CHECK (purchase_price >= 0),
  expiry_date date NOT NULL,
  purchase_id uuid REFERENCES public.purchases(id) ON DELETE SET NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX medicine_batches_medicine_idx ON public.medicine_batches (medicine_id, expiry_date);
CREATE INDEX medicine_batches_expiry_idx ON public.medicine_batches (expiry_date);
CREATE INDEX medicine_batches_purchase_idx ON public.medicine_batches (purchase_id);
GRANT SELECT ON public.medicine_batches TO authenticated;
GRANT ALL ON public.medicine_batches TO service_role;
ALTER TABLE public.medicine_batches ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read batches" ON public.medicine_batches FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

-- ---------- Sales ----------
CREATE SEQUENCE public.receipt_number_seq START 1;
CREATE TABLE public.sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE DEFAULT ('RCP-' || lpad(nextval('public.receipt_number_seq')::text, 6, '0')),
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  discount numeric(14,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total numeric(14,2) NOT NULL DEFAULT 0 CHECK (total >= 0),
  payment_method public.payment_method NOT NULL,
  cashier_id uuid,
  cashier_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sales_created_at_idx ON public.sales (created_at DESC);
GRANT SELECT ON public.sales TO authenticated;
GRANT ALL ON public.sales TO service_role;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read sales" ON public.sales FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

CREATE TABLE public.sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  medicine_id uuid NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  batch_id uuid NOT NULL REFERENCES public.medicine_batches(id) ON DELETE RESTRICT,
  medicine_name text NOT NULL,
  batch_number text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  line_total numeric(14,2) NOT NULL CHECK (line_total >= 0)
);
CREATE INDEX sale_items_sale_id_idx ON public.sale_items (sale_id);
CREATE INDEX sale_items_medicine_id_idx ON public.sale_items (medicine_id);
CREATE INDEX sale_items_batch_id_idx ON public.sale_items (batch_id);
GRANT SELECT ON public.sale_items TO authenticated;
GRANT ALL ON public.sale_items TO service_role;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read sale items" ON public.sale_items FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

-- ---------- Stock movements ----------
CREATE TABLE public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  medicine_id uuid NOT NULL REFERENCES public.medicines(id) ON DELETE RESTRICT,
  batch_id uuid REFERENCES public.medicine_batches(id) ON DELETE SET NULL,
  batch_number text NOT NULL DEFAULT '',
  type public.movement_type NOT NULL,
  quantity integer NOT NULL CHECK (quantity <> 0),
  note text NOT NULL DEFAULT '',
  reference text NOT NULL DEFAULT '',
  created_by uuid,
  created_by_name text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_medicine_idx ON public.stock_movements (medicine_id, created_at DESC);
CREATE INDEX stock_movements_batch_idx ON public.stock_movements (batch_id);
CREATE INDEX stock_movements_created_idx ON public.stock_movements (created_at DESC);
GRANT SELECT ON public.stock_movements TO authenticated;
GRANT ALL ON public.stock_movements TO service_role;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff can read stock movements" ON public.stock_movements FOR SELECT TO authenticated USING ((SELECT public.is_staff()));

-- ---------- Stock view ----------
CREATE VIEW public.medicine_stock WITH (security_invoker = true) AS
SELECT m.id, m.code, m.name, m.generic_name, m.barcode, m.category, m.manufacturer, m.description,
       m.selling_price, m.purchase_price, m.min_stock, m.unit, m.created_at,
       COALESCE(SUM(b.quantity), 0)::integer AS total_quantity,
       COALESCE(SUM(b.quantity) FILTER (WHERE b.expiry_date >= CURRENT_DATE), 0)::integer AS sellable_quantity,
       MIN(b.expiry_date) FILTER (WHERE b.quantity > 0) AS nearest_expiry
FROM public.medicines m
LEFT JOIN public.medicine_batches b ON b.medicine_id = m.id
GROUP BY m.id;
GRANT SELECT ON public.medicine_stock TO authenticated;
GRANT ALL ON public.medicine_stock TO service_role;

-- ---------- Business actions ----------
CREATE OR REPLACE FUNCTION public.current_staff_name()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT COALESCE(NULLIF(full_name, ''), email, '') FROM public.profiles WHERE id = auth.uid()
$$;
REVOKE EXECUTE ON FUNCTION public.current_staff_name() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.current_staff_name() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.complete_sale(p_items jsonb, p_discount numeric, p_payment_method public.payment_method)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_sale_id uuid;
  v_receipt text;
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2) := round(COALESCE(p_discount, 0), 2);
  v_item record;
  v_med record;
  v_batch record;
  v_remaining integer;
  v_take integer;
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You are not allowed to record sales.';
  END IF;
  IF v_discount < 0 THEN
    RAISE EXCEPTION 'Discount cannot be negative.';
  END IF;
  IF v_discount > 0 AND NOT public.has_role(v_uid, 'manager') THEN
    RAISE EXCEPTION 'Only managers can apply discounts.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'The cart is empty.';
  END IF;

  v_name := COALESCE(public.current_staff_name(), '');
  INSERT INTO public.sales (payment_method, cashier_id, cashier_name)
  VALUES (p_payment_method, v_uid, v_name)
  RETURNING id, receipt_number INTO v_sale_id, v_receipt;

  FOR v_item IN
    SELECT (x ->> 'medicine_id')::uuid AS medicine_id, SUM((x ->> 'quantity')::integer)::integer AS quantity
    FROM jsonb_array_elements(p_items) AS x
    GROUP BY 1 ORDER BY 1
  LOOP
    IF v_item.quantity IS NULL OR v_item.quantity <= 0 THEN
      RAISE EXCEPTION 'Quantities must be greater than zero.';
    END IF;
    SELECT id, name, selling_price INTO v_med FROM public.medicines WHERE id = v_item.medicine_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A medicine in the cart no longer exists.';
    END IF;

    v_remaining := v_item.quantity;
    -- FEFO: earliest expiry first, expired batches are never sold.
    FOR v_batch IN
      SELECT id, batch_number, quantity FROM public.medicine_batches
      WHERE medicine_id = v_item.medicine_id AND quantity > 0 AND expiry_date >= CURRENT_DATE
      ORDER BY expiry_date, received_at, id
      FOR UPDATE
    LOOP
      EXIT WHEN v_remaining = 0;
      v_take := LEAST(v_remaining, v_batch.quantity);
      UPDATE public.medicine_batches SET quantity = quantity - v_take WHERE id = v_batch.id;
      INSERT INTO public.sale_items (sale_id, medicine_id, batch_id, medicine_name, batch_number, quantity, unit_price, line_total)
      VALUES (v_sale_id, v_med.id, v_batch.id, v_med.name, v_batch.batch_number, v_take, v_med.selling_price, v_med.selling_price * v_take);
      INSERT INTO public.stock_movements (medicine_id, batch_id, batch_number, type, quantity, note, reference, created_by, created_by_name)
      VALUES (v_med.id, v_batch.id, v_batch.batch_number, 'sale', -v_take, 'Sale', v_receipt, v_uid, v_name);
      v_remaining := v_remaining - v_take;
    END LOOP;

    IF v_remaining > 0 THEN
      RAISE EXCEPTION 'Not enough stock for %: only % available.', v_med.name, v_item.quantity - v_remaining;
    END IF;
    v_subtotal := v_subtotal + v_med.selling_price * v_item.quantity;
  END LOOP;

  IF v_discount > v_subtotal THEN
    RAISE EXCEPTION 'Discount cannot be more than the subtotal.';
  END IF;
  UPDATE public.sales SET subtotal = v_subtotal, discount = v_discount, total = v_subtotal - v_discount WHERE id = v_sale_id;
  RETURN v_sale_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.complete_sale(jsonb, numeric, public.payment_method) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.complete_sale(jsonb, numeric, public.payment_method) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_purchase(p_supplier_id uuid, p_notes text, p_items jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_id uuid;
  v_total numeric(14,2);
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You are not allowed to create purchases.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Add at least one medicine to the purchase.';
  END IF;
  INSERT INTO public.purchases (supplier_id, notes, created_by, created_by_name)
  VALUES (p_supplier_id, COALESCE(p_notes, ''), v_uid, COALESCE(public.current_staff_name(), ''))
  RETURNING id INTO v_id;
  INSERT INTO public.purchase_items (purchase_id, medicine_id, quantity, purchase_price, batch_number, expiry_date)
  SELECT v_id, (x ->> 'medicine_id')::uuid, (x ->> 'quantity')::integer, (x ->> 'purchase_price')::numeric,
         btrim(x ->> 'batch_number'), (x ->> 'expiry_date')::date
  FROM jsonb_array_elements(p_items) AS x;
  SELECT COALESCE(SUM(quantity * purchase_price), 0) INTO v_total FROM public.purchase_items WHERE purchase_id = v_id;
  UPDATE public.purchases SET total = v_total WHERE id = v_id;
  RETURN v_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_purchase(uuid, text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_purchase(uuid, text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.receive_purchase(p_purchase_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_name text;
  v_purchase record;
  v_item record;
  v_batch_id uuid;
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You are not allowed to receive purchases.';
  END IF;
  SELECT id, number, status INTO v_purchase FROM public.purchases WHERE id = p_purchase_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase not found.';
  END IF;
  IF v_purchase.status <> 'pending' THEN
    RAISE EXCEPTION 'This purchase has already been received.';
  END IF;
  v_name := COALESCE(public.current_staff_name(), '');
  FOR v_item IN SELECT * FROM public.purchase_items WHERE purchase_id = p_purchase_id LOOP
    INSERT INTO public.medicine_batches (medicine_id, batch_number, quantity, purchase_price, expiry_date, purchase_id)
    VALUES (v_item.medicine_id, v_item.batch_number, v_item.quantity, v_item.purchase_price, v_item.expiry_date, p_purchase_id)
    RETURNING id INTO v_batch_id;
    INSERT INTO public.stock_movements (medicine_id, batch_id, batch_number, type, quantity, note, reference, created_by, created_by_name)
    VALUES (v_item.medicine_id, v_batch_id, v_item.batch_number, 'purchase_received', v_item.quantity, 'Purchase received', v_purchase.number, v_uid, v_name);
  END LOOP;
  UPDATE public.purchases SET status = 'received', received_at = now() WHERE id = p_purchase_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.receive_purchase(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.receive_purchase(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.adjust_stock(p_batch_id uuid, p_change integer, p_type public.movement_type, p_note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_batch record;
BEGIN
  IF v_uid IS NULL OR NOT public.is_staff() THEN
    RAISE EXCEPTION 'You are not allowed to adjust stock.';
  END IF;
  IF p_type NOT IN ('adjustment', 'removal') THEN
    RAISE EXCEPTION 'Invalid adjustment type.';
  END IF;
  IF p_change IS NULL OR p_change = 0 THEN
    RAISE EXCEPTION 'Enter a quantity other than zero.';
  END IF;
  IF p_type = 'removal' AND p_change > 0 THEN
    RAISE EXCEPTION 'A removal must reduce stock.';
  END IF;
  IF length(btrim(COALESCE(p_note, ''))) = 0 THEN
    RAISE EXCEPTION 'A reason is required.';
  END IF;
  SELECT id, medicine_id, batch_number, quantity INTO v_batch FROM public.medicine_batches WHERE id = p_batch_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch not found.';
  END IF;
  IF v_batch.quantity + p_change < 0 THEN
    RAISE EXCEPTION 'Stock cannot go below zero: this batch only has %.', v_batch.quantity;
  END IF;
  UPDATE public.medicine_batches SET quantity = quantity + p_change WHERE id = p_batch_id;
  INSERT INTO public.stock_movements (medicine_id, batch_id, batch_number, type, quantity, note, reference, created_by, created_by_name)
  VALUES (v_batch.medicine_id, v_batch.id, v_batch.batch_number, p_type, p_change, btrim(p_note), '', v_uid, COALESCE(public.current_staff_name(), ''));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.adjust_stock(uuid, integer, public.movement_type, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.adjust_stock(uuid, integer, public.movement_type, text) TO authenticated, service_role;

-- ---------- Sample data ----------
INSERT INTO public.medicines (id, name, generic_name, barcode, category, manufacturer, description, selling_price, purchase_price, min_stock, unit) VALUES
  ('10000000-0000-0000-0000-000000000001', 'Panadol 500mg', 'Paracetamol', '6291000000011', 'Pain Relief', 'GSK', 'Tablets for pain and fever, 24 per box.', 3.50, 2.10, 50, 'Box'),
  ('10000000-0000-0000-0000-000000000002', 'Brufen 400mg', 'Ibuprofen', '6291000000028', 'Pain Relief', 'Abbott', 'Anti-inflammatory tablets, 30 per box.', 5.25, 3.40, 40, 'Box'),
  ('10000000-0000-0000-0000-000000000003', 'Amoxil 500mg', 'Amoxicillin', '6291000000035', 'Antibiotics', 'GSK', 'Capsules, 21 per box.', 8.90, 5.60, 30, 'Box'),
  ('10000000-0000-0000-0000-000000000004', 'Zithromax 250mg', 'Azithromycin', '6291000000042', 'Antibiotics', 'Pfizer', 'Capsules, 6 per box.', 14.75, 9.80, 20, 'Box'),
  ('10000000-0000-0000-0000-000000000005', 'Zyrtec 10mg', 'Cetirizine', '6291000000059', 'Allergy', 'UCB', 'Antihistamine tablets, 20 per box.', 6.40, 4.00, 25, 'Box'),
  ('10000000-0000-0000-0000-000000000006', 'Claritin 10mg', 'Loratadine', '6291000000066', 'Allergy', 'Bayer', 'Non-drowsy antihistamine, 10 per box.', 7.10, 4.50, 25, 'Box'),
  ('10000000-0000-0000-0000-000000000007', 'Losec 20mg', 'Omeprazole', '6291000000073', 'Digestive', 'AstraZeneca', 'Capsules for acid reflux, 14 per box.', 9.60, 6.20, 30, 'Box'),
  ('10000000-0000-0000-0000-000000000008', 'Glucophage 850mg', 'Metformin', '6291000000080', 'Diabetes', 'Merck', 'Tablets, 30 per box.', 4.80, 2.90, 40, 'Box'),
  ('10000000-0000-0000-0000-000000000009', 'Norvasc 5mg', 'Amlodipine', '6291000000097', 'Cardiovascular', 'Pfizer', 'Blood pressure tablets, 30 per box.', 11.20, 7.30, 20, 'Box'),
  ('10000000-0000-0000-0000-000000000010', 'Lipitor 20mg', 'Atorvastatin', '6291000000103', 'Cardiovascular', 'Pfizer', 'Cholesterol tablets, 30 per box.', 16.50, 11.00, 20, 'Box'),
  ('10000000-0000-0000-0000-000000000011', 'Redoxon 1000mg', 'Vitamin C', '6291000000110', 'Vitamins', 'Bayer', 'Effervescent tablets, 15 per tube.', 7.90, 5.00, 30, 'Tube'),
  ('10000000-0000-0000-0000-000000000012', 'Vitamin D3 5000 IU', 'Cholecalciferol', '6291000000127', 'Vitamins', 'Solgar', 'Softgels, 60 per bottle.', 12.40, 8.10, 15, 'Bottle'),
  ('10000000-0000-0000-0000-000000000013', 'Ventolin Inhaler', 'Salbutamol', '6291000000134', 'Respiratory', 'GSK', '100mcg inhaler, 200 doses.', 9.30, 6.00, 15, 'Piece'),
  ('10000000-0000-0000-0000-000000000014', 'Benylin Cough Syrup', 'Dextromethorphan', '6291000000141', 'Respiratory', 'Johnson & Johnson', '100ml bottle.', 6.75, 4.20, 20, 'Bottle');

INSERT INTO public.suppliers (id, name, contact_person, phone, email, address, notes) VALUES
  ('20000000-0000-0000-0000-000000000001', 'MedSupply Distribution', 'Omar Haddad', '+1 555 0101', 'orders@medsupply.example', '12 Industrial Road, Warehouse 4', 'Delivers twice a week.'),
  ('20000000-0000-0000-0000-000000000002', 'HealthBridge Pharma', 'Layla Mansour', '+1 555 0134', 'sales@healthbridge.example', '88 Commerce Avenue', 'Main antibiotics supplier.'),
  ('20000000-0000-0000-0000-000000000003', 'CarePlus Wholesale', 'Yusuf Karim', '+1 555 0177', 'info@careplus.example', '5 Market Street', '');

INSERT INTO public.medicine_batches (medicine_id, batch_number, quantity, purchase_price, expiry_date) VALUES
  ('10000000-0000-0000-0000-000000000001', 'PN-2401', 40, 2.10, CURRENT_DATE + 45),
  ('10000000-0000-0000-0000-000000000001', 'PN-2507', 160, 2.10, CURRENT_DATE + 520),
  ('10000000-0000-0000-0000-000000000002', 'BR-1180', 95, 3.40, CURRENT_DATE + 310),
  ('10000000-0000-0000-0000-000000000003', 'AM-3302', 12, 5.60, CURRENT_DATE - 20),
  ('10000000-0000-0000-0000-000000000003', 'AM-3410', 60, 5.60, CURRENT_DATE + 240),
  ('10000000-0000-0000-0000-000000000004', 'ZT-0915', 14, 9.80, CURRENT_DATE + 400),
  ('10000000-0000-0000-0000-000000000005', 'ZY-7721', 55, 4.00, CURRENT_DATE + 75),
  ('10000000-0000-0000-0000-000000000006', 'CL-4410', 48, 4.50, CURRENT_DATE + 365),
  ('10000000-0000-0000-0000-000000000007', 'LS-2088', 8, 6.20, CURRENT_DATE - 5),
  ('10000000-0000-0000-0000-000000000007', 'LS-2190', 70, 6.20, CURRENT_DATE + 450),
  ('10000000-0000-0000-0000-000000000008', 'GL-6001', 120, 2.90, CURRENT_DATE + 600),
  ('10000000-0000-0000-0000-000000000009', 'NV-5150', 9, 7.30, CURRENT_DATE + 180),
  ('10000000-0000-0000-0000-000000000010', 'LP-8834', 35, 11.00, CURRENT_DATE + 28),
  ('10000000-0000-0000-0000-000000000010', 'LP-8990', 40, 11.00, CURRENT_DATE + 500),
  ('10000000-0000-0000-0000-000000000011', 'RD-1207', 64, 5.00, CURRENT_DATE + 290),
  ('10000000-0000-0000-0000-000000000013', 'VT-3345', 22, 6.00, CURRENT_DATE + 150),
  ('10000000-0000-0000-0000-000000000014', 'BN-9902', 18, 4.20, CURRENT_DATE + 60);

INSERT INTO public.stock_movements (medicine_id, batch_id, batch_number, type, quantity, note, reference, created_by_name)
SELECT medicine_id, id, batch_number, 'purchase_received', quantity, 'Opening stock', 'OPENING', 'System'
FROM public.medicine_batches;

INSERT INTO public.purchases (id, supplier_id, status, total, notes, created_by_name) VALUES
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 'pending', 843.00, 'Monthly restock.', 'System');
INSERT INTO public.purchase_items (purchase_id, medicine_id, quantity, purchase_price, batch_number, expiry_date) VALUES
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000012', 40, 8.10, 'VD-1001', CURRENT_DATE + 700),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', 30, 9.80, 'ZT-1022', CURRENT_DATE + 540),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000009', 30, 7.50, 'NV-5301', CURRENT_DATE + 620);
