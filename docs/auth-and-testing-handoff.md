# Roamies — Auth & RNTL Testing Handoff

Tarih: 2026-12-14  
Mevcut Branch: `feature/auth-email` (henüz commit'lenmedi)

---

## 1. Tamamlanan İşler

### A. RNTL Kurulumu ve Component/Ekran Testleri (`test/rntl-setup`)
- `dev` üzerinden `test/rntl-setup` branch'i açıldı ve commit'lendi (`ab410ef`).
- Eklenen paketler: `@testing-library/react-native`, `test-renderer@1.3` (`react@19.3.0` uyumlu).
- Eklenen testler (12/12 paket, 70/70 test geçti, `npx tsc --noEmit` 0 hata):
  - `mobile/src/components/ui/__tests__/PrimaryButton.test.tsx`
  - `mobile/src/components/ui/__tests__/TextField.test.tsx`
  - `mobile/src/components/trips/lobby/__tests__/PlaceVoteRow.test.tsx`
  - `mobile/src/components/trips/swipe/__tests__/SwipeCard.test.tsx`
  - `mobile/src/components/trips/__tests__/DestinationStep.test.tsx`
  - `mobile/src/app/__tests__/login.test.tsx`

### B. Email/Password Auth & Sign-Out (`feature/auth-email`, B1)
`dev` üzerinden `feature/auth-email` branch'i açıldı ve aşağıdaki değişiklikler yapıldı (uncommitted):
- `mobile/src/lib/auth.ts`: `signInWithEmail`, `signUpWithEmail` (`success` / `confirm_email` ayrımı), `signOut` ve `toFriendlyAuthError`.
- `mobile/src/app/login.tsx`: E-posta format + şifre kontrolü, loading durumu, `InlineBanner` ile hata gösterimi, `signInWithEmail` bağlantısı.
- `mobile/src/app/register.tsx`: E-posta formatı, min. 8 karakter şifre, şifre eşleşme kontrolü, `signUpWithEmail` bağlantısı ve e-posta onayı bilgi banner'ı.
- `mobile/src/app/(tabs)/profile.tsx`: `handleSignOutConfirm` içindeki `TODO` kaldırılıp `await signOut()` + `router.replace('/welcome')` bağlandı.
- `mobile/jest.setup.ts` ve `mobile/src/lib/__tests__/auth.test.ts`: `auth.ts` için 8 yeni Jest birim testi eklendi.
- Doğrulama: `cd mobile; npx jest` -> **7/7 paket, 53/53 test geçti**, `npx tsc --noEmit` -> **0 hata**.

### C. Global Skill Optimizasyonu
- `C:\Users\leyla\.gemini\skills` klasörü `C:\Users\leyla\.gemini\skills-disabled` olarak yeniden adlandırıldı (32 Firecrawl skill'i yeni chat'lerde context yemeyecek).

---

## 2. Uzak Supabase Durumu & Kalan Adım

Proje ID: `jfylurzcdrdpownilzog` (`roamies`)
- `auth.users` içinde mevcut 2 test kullanıcısı var: `user@test.com` ve `user2@test.com`.
- `mobile/.env` içindeki `EXPO_PUBLIC_SUPABASE_URL` değeri `https://jfylurzcdrdpownilzog.supabase.co` olmalı (`/rest/v1/` olmadan).
- Google OAuth şimdilik ertelendi (Google Cloud Console 2SV/MFA ve Supabase Provider ayarları gerektiriyor).
- **Kalan DB adımı:** Uzak Supabase'deki `public.profiles` tablosu eski şemada (`display_name`, `avatar_url`) ve `on_auth_user_created` trigger'ı henüz yok. `supabase_mcp` `apply_migration` aracı zaman aşımına uğradığı için aşağıdaki SQL'i **Supabase Dashboard → SQL Editor** üzerinden çalıştır (veya yeni chat'te `execute_sql` ile uygula):

```sql
alter table public.profiles
  add column if not exists username text unique,
  add column if not exists full_name text not null default '',
  add column if not exists avatar_path text,
  add column if not exists bio text,
  add column if not exists home_city text,
  add column if not exists travel_style text check (travel_style in ('foodie', 'culture', 'relaxed', 'active', 'budget')),
  add column if not exists dietary_preferences text[] default '{}'::text[],
  add column if not exists updated_at timestamptz default now() not null;

create index if not exists idx_profiles_username_lower on public.profiles (lower(username));

drop policy if exists "Users can read their own profile" on public.profiles;
drop policy if exists "Users can edit their own profile" on public.profiles;
drop policy if exists "Public profiles are viewable by authenticated users" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;

create policy "Public profiles are viewable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can insert own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, username)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    coalesce(new.raw_user_meta_data->>'user_name', split_part(new.email, '@', 1) || '_' || substr(new.id::text, 1, 4))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

insert into public.profiles (id, full_name, username)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)),
  coalesce(u.raw_user_meta_data->>'user_name', split_part(u.email, '@', 1) || '_' || substr(u.id::text, 1, 4))
from auth.users u
on conflict (id) do nothing;
```

---

## 3. Yeni Chat'te Sonraki Adımlar

1. Yukarıdaki SQL'i çalıştırıp `Register → Profile → Sign out → Login` akışını test et.
2. `feature/auth-email` branch'indeki değişiklikleri commit'le.
3. `mobile/roamies-next-steps-plan.md` planına göre sıradaki görevlere geç:
   - **A1 (`feature/db-trips-invite-join`):** `join_trip_by_code` RPC
   - **A2 (`feature/trips-real-data`):** `lib/trips.ts` içindeki mock trip verilerini Supabase ile değiştirme
   - **A3 (`feature/join-trip`):** Kod / link / QR ile trip'e katılma
