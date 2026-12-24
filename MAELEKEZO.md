# Gimis Chams 4.0 - Depot, watumiaji na admin

## Kuweka server (mara moja tu)
1. Fungua akaunti kwenye https://supabase.com > **New project**. Hifadhi database password vizuri.
2. **SQL Editor** > bandika yote ya `supabase/schema.sql` > **Run**.
3. **Authentication > Users > Add user**: email `blacksmithmusic19@gmail.com`, password unayoiweka wewe, chagua **Auto Confirm User**.
4. **SQL Editor** > endesha `supabase/top-admin.sql`. Lazima ionyeshe mstari mmoja wenye `superadmin`.
5. **Authentication > Sign In / Providers > Email**: zima **Confirm email** (mfumo wa email wa bure wa Supabase haufikishi kwa watu wa nje ya project). Akaunti mpya haioni chochote hadi umpe depot.
6. **Project Settings > API**: nakili **Project URL** na **anon / publishable key** kwenye `extensions/gpsa-extension/config.js`. Usiweke kamwe `service_role` / `secret` key.
7. Sukuma mabadiliko GitHub, kisha **Actions > Run workflow** kupata APK na installer mpya.

## Matumizi
- Wewe (top admin): ingia > **Users & depots** > ongeza depot (mfano GPSA Morogoro).
- Kila mfanyakazi: **New account** (jina kamili, email, password ya herufi 8+).
- Wewe: chagua depot yake na role (`user` au `admin`) > **Save**. Hakikisha email ni ya mtu unayemjua.
- Juu ya dashboard, chagua depot unayotaka kuiangalia.
- **History**: nani aliingiza / issue / futa token gani, tarehe na saa. Jedwali pia lina **Added by** na **Added on**.

## Ruhusa
| Kitu | user | admin (depot yake) | top admin |
|---|---|---|---|
| Kuona, kuongeza, ku-issue tokens | ndiyo | ndiyo | depot zote |
| Kufuta tokens | hapana | ndiyo | ndiyo |
| Kutoa role / depot | hapana | hapana | ndiyo |

Token "iliyofutwa" inafichwa tu; historia inabaki na haiwezi kufutwa ndani ya app.

## Muhimu
- Kuhifadhi token kunahitaji intaneti. Mabadiliko ya wenzako yanaonekana ndani ya sekunde chache.
- Ku-issue bado kunahitaji kila mtu awe amelogin GIMIS kwa akaunti yake.
- Fuel LPO, Vehicle/Token na Depot Bin Card zinasoma GIMIS moja kwa moja: zinaonyesha kile akaunti ya GIMIS ya mtu inaruhusiwa.
- Tokens za zamani zilizo kwenye kifaa: admin wa depot akiingia anaulizwa kama aziongeze kwenye depot.
  Fanya **Backup** kwenye kila kifaa kabla ya kusasisha. Ongeza kwenye depot sahihi tu.
- Akaunti za zamani (za kwenye kifaa) hazitumiki tena; kila mtu anajisajili upya.

## Hatua 7 na 8 (v4.7.0)
- Kila mteja anasaini kwa kidole kabla ya **Save**.
- Kila kitu kinahifadhiwa kwanza kwenye kifaa, kisha kinatumwa kwenye server. Bila intaneti kinasubiri; kinatumwa ukurasa ukiwa wazi na intaneti imerudi.
- **My Drafts** (ndani ya Open book) zinaonyesha kazi za kifaa hiki. Usifute data ya app kabla hazijatumwa.
Hakuna SQL mpya.

## Hatua 11 na 12 (v4.9.0)
- Record Management > **Approved Daily Reports**: chuja, fungua ripoti, **Download PDF**.
- Record Management > **Global Search**: andika chochote (PE, dereva, simu, gari, token, serial); **Download Excel** inatoa matokeo yaliyochujwa.
Hakuna SQL mpya.
