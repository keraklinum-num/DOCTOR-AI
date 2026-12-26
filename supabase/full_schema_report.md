# `full_schema.sql` birlashtirish hisoboti

## Manba tartibi

`schema.sql`, so'ng `migrations/` ichidagi SQL fayllari nomi bo'yicha o'sish tartibida: `202612170001_admin_security.sql` dan `202612170009_firdavs_ilhomov_doctor_profile.sql` gacha.

## Takror va o'zgarishlar

- Asl `schema.sql` quyidagi keng ochiq policy'larni yaratgan; yig'ma fayl ularni faqat o'chiradi va qayta yaratmaydi: `Users can manage own profile`, `Public read doctors`, `Users can create consultations`, `Users can manage own messages`.
- 001 `Public can read patient profiles`, `Public can register patient profiles`, `Public can update patient profiles`, `Public can delete patient profiles` policy'larini yaratadi; 002 ularni o'chirib, vakolatga asoslangan policy'lar bilan almashtiradi.
- 002 da yaratilgan `doctors_read_self_or_admin`, `consultations_read_authorized`, `consultations_insert_self`, `consultations_update_assigned`, `messages_read_authorized`, `messages_insert_authorized`, `messages_update_assigned` policy'larini 004 `DROP POLICY IF EXISTS` yordamida o'chirib, yangilangan shartlar bilan qayta yaratadi. Yig'ma tartibda bu xato bermaydi; yakuniy qoida 004 dagisidir.
- Yig'ma faylda eski, keng ruxsatli policy'lar va 001 dagi vaqtinchalik policy'lar yaratilmaydi. Qolgan barcha `CREATE POLICY` buyruqlaridan oldin mos `DROP POLICY IF EXISTS` qo'yilgan, shu sabab qayta ishga tushirishda policy nomi takrorlanmaydi.
- `private.can_access_patient(UUID)` va `private.can_access_consultation(UUID)` 002 da yaratiladi, 004 da `CREATE OR REPLACE` bilan yangilanadi.
- `public.prevent_client_profile_role_change()` 001 da yaratiladi, 003 da rozilik maydonlarini ham tekshiradigan tanasi bilan almashtiriladi.
- 002 dagi 9 argumentli `public.register_patient_profile(...)` 003 da `DROP FUNCTION` qilinib, rozilik versiyasi argumenti qo'shilgan 10 argumentli varianti bilan almashtiriladi.
- Supabase `pgcrypto` funksiyalarini `extensions` sxemasida o'rnatishi mumkin. 001 dagi `admin_verify_credentials` funksiyasi `crypt(...)` ishlatadi, lekin asl `search_path` `extensions` ni qamramaydi; shu sabab yig'ma SQL'da uning yo'li `public, extensions, pg_temp` qilib kengaytirildi. Asl migratsiya o'zgartirilmagan.
- `profiles_role_check` constrainti faqat mavjud bo'lmasa qo'shiladi. Admin seed yozuvlari va rol backfill'i himoya triggeri mavjud bo'lmagan yangi bazada bajariladi; trigger mavjud bazada seed yozuvlari o'tkazib yuboriladi va rollar o'zgartirilmaydi. Shunday qilib mavjud himoya triggeri chetlab o'tilmaydi va qayta ishga tushirishda `Profile role and consent assignment are restricted` xatosi takrorlanmaydi.
- Butun yig'ma skript `BEGIN`/`COMMIT` ichida bajariladi; xato bo'lsa, oldingi DDL/DML qadamlar qisman saqlanib qolmasligi kerak.
- `schema.sql` `profiles.password` va `profiles.login` ustunlarini jadval ichida e'lon qiladi va keyin yana `ADD COLUMN IF NOT EXISTS` bilan takror tekshiradi; yangi bazada bu ikkinchi qo'shish no-op.
- RLS yoqish va `IF NOT EXISTS` indeks/jadval buyruqlari bir necha marta keladi; ular takror bajarilishga mo'ljallangan.
- 007 dagi `verified_doctors` view sozlamalari yig'ma faylga kiritildi: view egasi `postgres`, `security_invoker = false`, hamda `anon`/`authenticated` uchun faqat view'ga SELECT ruxsati bor.
- 008 dagi doctor capability tekshiruvi admin akkauntiga faqat tasdiqlangan `doctors` yozuvi mavjud bo'lsa doctor imkoniyatini beradi; admin roli saqlanadi.
- Firdavs doctor profili yig'ma fayl oxirida `FirdavsDoctorAdmin` admin profili topilgandagina qo'shiladi yoki yangilanadi. Profil topilmasa yoki admin bo'lmasa, `NOTICE` chiqarib o'tkazib yuboriladi; profilni bog'lash qismi login/parolni o'zgartirmaydi.
- `COMMIT`dan keyingi alohida SQL har ishga tushganda `FirdavsDoctorAdmin` parolini tasodifiy yangi qiymatga almashtiradi, bcrypt xeshi bazaga yoziladi va yangi parol natijada ko'rsatiladi. Faylni qayta ishga tushirish parolni yana almashtiradi.

## Ishga tushirish doirasi

Fayl Supabase loyihasida standart `auth`, `storage` sxemalari, (`anon`, `authenticated`, `service_role`) rollari va `supabase_realtime` publication mavjud deb hisoblaydi. Supabase tarkibiy qismlari bo'lmagan oddiy PostgreSQL bazasida bu faylning o'zi yetarli emas.

Fayl Supabase loyihasidagi mavjud yoki yangi sxemada ma'lum takrorlarni oldini oladi. Boshqa tuzilishga ega maxsus sxema, yetishmayotgan Supabase qismlari yoki buzilgan ma'lumotlarni avtomatik tuzatish kafolatlanmaydi. Trigger allaqachon mavjud bo'lsa, admin seed yozuvlari ataylab o'tkazib yuboriladi; zarur admin foydalanuvchini alohida, xavfsiz yo'l bilan sozlash kerak.

Talabga muvofiq fayl bazaga yuborilmadi va ishga tushirilmadi; tekshiruv SQL matnini statik ko'rish bilan cheklangan.