# My-Hotel — Setup & Deployment Guide

## Overview
My-Hotel is a full-featured PWA for hotel and restaurant management. Built with Vanilla JS + Tailwind CSS + Supabase.

**Roles:** Owner · Waiter · Cook  
**Features:** Floor plan, order management, real-time Kanban, reports, PWA offline support

---

## 1. Supabase Setup

### Create Project
1. Go to [supabase.com](https://supabase.com) → New Project
2. Copy your **Project URL** and **anon public key** from *Settings → API*

### Run the Database Schema

Paste the following in the **SQL Editor** and run it:

```sql
-- Profiles (extends auth.users)
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  unique_user_id TEXT NOT NULL UNIQUE,
  avatar_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Hotels
CREATE TABLE public.hotels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  owner_id UUID NOT NULL REFERENCES public.profiles(id),
  unique_hotel_id TEXT NOT NULL UNIQUE,
  address TEXT,
  logo_url TEXT,
  currency TEXT DEFAULT 'INR',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Team Members
CREATE TABLE public.team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES public.hotels(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','waiter','cook')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  invited_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, user_id)
);

-- Menu Items
CREATE TABLE public.menu_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES public.hotels(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(10,2) NOT NULL,
  category TEXT NOT NULL,
  image_url TEXT,
  is_available BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tables
CREATE TABLE public.tables (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES public.hotels(id) ON DELETE CASCADE,
  table_number TEXT NOT NULL,
  capacity INTEGER DEFAULT 4,
  status TEXT DEFAULT 'free' CHECK (status IN ('free','occupied','reserved')),
  position_x INTEGER DEFAULT 0,
  position_y INTEGER DEFAULT 0,
  shape TEXT DEFAULT 'circle' CHECK (shape IN ('circle','hexagon','rectangle')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(hotel_id, table_number)
);

-- Orders
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID NOT NULL REFERENCES public.hotels(id) ON DELETE CASCADE,
  table_id UUID NOT NULL REFERENCES public.tables(id),
  waiter_id UUID NOT NULL REFERENCES public.profiles(id),
  customer_name TEXT,
  customer_phone TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending','confirmed','preparing','ready','served','cancelled')),
  notes TEXT,
  subtotal NUMERIC(10,2) DEFAULT 0,
  tax NUMERIC(10,2) DEFAULT 0,
  total NUMERIC(10,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Order Items
CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  menu_item_id UUID NOT NULL REFERENCES public.menu_items(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price NUMERIC(10,2) NOT NULL,
  item_total NUMERIC(10,2) NOT NULL,
  special_instructions TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Auto-update updated_at on orders
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at = NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;
CREATE TRIGGER orders_updated_at BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION update_updated_at();
```

### Enable Row Level Security + Policies

```sql
-- Enable RLS
ALTER TABLE public.profiles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hotels       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tables       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items  ENABLE ROW LEVEL SECURITY;

-- Profiles: own profile only
CREATE POLICY "profiles_own" ON public.profiles FOR ALL USING (auth.uid() = id);

-- Hotels: owner full access, team members read
CREATE POLICY "hotels_owner"  ON public.hotels FOR ALL USING (owner_id = auth.uid());
CREATE POLICY "hotels_member" ON public.hotels FOR SELECT USING (
  id IN (SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND status = 'approved')
);

-- Team Members
CREATE POLICY "team_owner"  ON public.team_members FOR ALL
  USING (hotel_id IN (SELECT id FROM public.hotels WHERE owner_id = auth.uid()));
CREATE POLICY "team_self"   ON public.team_members FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "team_insert" ON public.team_members FOR INSERT WITH CHECK (user_id = auth.uid());

-- Menu Items
CREATE POLICY "menu_owner"  ON public.menu_items FOR ALL
  USING (hotel_id IN (SELECT id FROM public.hotels WHERE owner_id = auth.uid()));
CREATE POLICY "menu_member" ON public.menu_items FOR SELECT USING (
  hotel_id IN (SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND status = 'approved')
);

-- Tables
CREATE POLICY "tables_owner"  ON public.tables FOR ALL
  USING (hotel_id IN (SELECT id FROM public.hotels WHERE owner_id = auth.uid()));
CREATE POLICY "tables_member" ON public.tables FOR SELECT USING (
  hotel_id IN (SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND status = 'approved')
);
CREATE POLICY "tables_waiter_update" ON public.tables FOR UPDATE USING (
  hotel_id IN (SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND role = 'waiter' AND status = 'approved')
);

-- Orders
CREATE POLICY "orders_owner"  ON public.orders FOR ALL
  USING (hotel_id IN (SELECT id FROM public.hotels WHERE owner_id = auth.uid()));
CREATE POLICY "orders_waiter" ON public.orders FOR ALL USING (
  hotel_id IN (SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND role = 'waiter' AND status = 'approved')
);
CREATE POLICY "orders_cook_read" ON public.orders FOR SELECT USING (
  hotel_id IN (SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND role = 'cook' AND status = 'approved')
);
CREATE POLICY "orders_cook_update" ON public.orders FOR UPDATE USING (
  hotel_id IN (SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND role = 'cook' AND status = 'approved')
);

-- Order Items
CREATE POLICY "order_items_member" ON public.order_items FOR ALL USING (
  order_id IN (SELECT id FROM public.orders WHERE hotel_id IN (
    SELECT hotel_id FROM public.team_members WHERE user_id = auth.uid() AND status = 'approved'
  ))
);
```

### Enable Realtime
In Supabase Dashboard → *Database → Replication*, enable realtime for tables: `orders`, `tables`, `team_members`.

### Create Storage Bucket
*Storage → New Bucket* → name: `hotel-assets` → Public bucket: ✓

---

## 2. Configure the App

Create `/js/config.js`:
```js
window.SUPABASE_URL      = 'https://YOUR_PROJECT.supabase.co';
window.SUPABASE_ANON_KEY = 'YOUR_ANON_KEY';
window.VAPID_PUBLIC_KEY  = 'YOUR_VAPID_PUBLIC_KEY'; // optional
```

Add this script tag to `index.html` **before** the `app.js` module:
```html
<script src="/js/config.js"></script>
```

#### Generate VAPID Keys (optional, for Web Push):
```bash
npx web-push generate-vapid-keys
```

---

## 3. Run Locally

```bash
# Install a simple static server
npx serve .
# OR
python3 -m http.server 3000
```
Open `http://localhost:3000`

---

## 4. Deploy to Vercel

```bash
1. Push this folder to GitHub
2. Import the repo at vercel.com
3. Add Environment Variables:
   SUPABASE_URL       = https://your-project.supabase.co
   SUPABASE_ANON_KEY  = your-anon-key
   VAPID_PUBLIC_KEY   = your-vapid-public-key
4. Build command: (none — static site)
5. Output directory: ./
6. Deploy!
```

`vercel.json` is already included to handle SPA routing.

---

## 5. Deploy to Netlify

```bash
1. Push to GitHub
2. Import at netlify.com → Build settings: N/A (static)
3. Add env variables in Site Settings → Environment Variables
4. Deploy.
```

A `_redirects` file is NOT needed since `vercel.json` handles it, but for Netlify add:
```
/* /index.html 200
```

---

## 6. Usage Guide

### Owner
1. Sign up → your unique **User ID** is shown (share with staff)
2. On first login → **Create Hotel** → note your **Hotel ID** (6 chars)
3. Go to **Team** tab → paste a staff member's User ID to add them directly, or approve pending requests
4. Add **Menu Items**, set up **Tables** in the Floor Plan tab
5. View live orders in **Orders**, revenue in **Reports**

### Waiter / Cook
1. Sign up → copy your **User ID**
2. Login → enter the hotel's **Hotel ID** and choose your role → send join request
3. Wait for owner to approve (or be added directly)
4. Waiter: click tables to create orders
5. Cook: view the Kanban queue, move orders through cooking stages

---

## File Structure

```
/My_hotel/
├── index.html            ← SPA shell + all CSS
├── manifest.json         ← PWA manifest
├── service-worker.js     ← Offline + push
├── vercel.json           ← SPA rewrite rules
├── .env.example          ← Env variable template
├── css/
│   └── print.css         ← 80mm receipt print styles
├── js/
│   ├── app.js            ← Router + auth state + utilities
│   ├── supabase.js       ← Supabase client
│   ├── auth.js           ← Login/signup/join flows
│   ├── owner.js          ← Owner dashboard (8 tabs)
│   ├── waiter.js         ← Waiter dashboard + order flow
│   ├── cook.js           ← Cook Kanban queue
│   ├── realtime.js       ← Supabase Realtime channels
│   ├── print.js          ← Receipt builder
│   └── pwa.js            ← Install prompt + push + offline sync
└── README.md
```
