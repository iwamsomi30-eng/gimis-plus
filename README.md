# GPSA Browser (Android) - app yako ya kuendesha extensions kwenye simu

Ni browser ndogo (injini ya Firefox/GeckoView) inayopakia extensions ulizoziweka kwenye folda `extensions/`.
Extension inafanya kazi ndani ya app kama kwenye PC: content scripts ndani ya ukurasa wa GIMIS, background, storage, n.k.
App inafunguka moja kwa moja kwenye https://gimis.gpsa.go.tz/login . Haibadilishi wala kuficha utambulisho wa browser.

## Jinsi ya kupata APK (huhitaji Android Studio)
1. Tengeneza repo **PRIVATE** kwenye GitHub (muhimu: extension ina API keys ndani ya config.js) na upload folda hii yote.
2. Ingia **Actions > Build GPSA Browser APK > Run workflow** (au itaanza yenyewe kila ukisukuma mabadiliko).
3. Ikimaliza (~10-15 dakika), fungua run hiyo > **Artifacts > GPSA-Browser-APK** > download.
   - `arm64` = simu nyingi za sasa.  `arm` = simu za zamani (32-bit).  Kama hujui, jaribu arm64 kwanza.
4. Tuma APK kwenye simu, ifungue, ruhusu "Install unknown apps", kisha install. Fungua **GPSA Browser**.

## Windows (installer ya .exe)
Workflow **Build GPSA Browser Windows installers** hujenga installer tatu kwa Windows 10/11:
`GPSA-Browser-Setup-1.0.0-x64.exe` (kompyuta nyingi), `-ia32.exe` (32-bit), `-arm64.exe` (Windows on ARM).
Zinapatikana kwenye Actions > run > Artifacts > **GPSA-Browser-Windows**. Source ipo kwenye folda `windows/` (Electron).
Installer haijatiwa saini ya kampuni, kwa hiyo Windows SmartScreen inaweza kuonya: bonyeza **More info > Run anyway**.
Windows 7/8 hazishikwi.

## Tablet / simu: APK zipi?
Artifact **GPSA-Browser-APK** ina faili tatu. Jaribu kwa mpangilio huu:
1. `GPSA-Browser-universal.apk` - inafaa simu na tablet zote (64-bit na 32-bit).
2. `GPSA-Browser-arm64-only.apk` - ndogo zaidi, kwa tablet/simu za 64-bit (nyingi za kuanzia 2017).
3. `GPSA-Browser-arm32-only.apk` - ndogo zaidi, kwa tablet/simu za zamani za 32-bit.
APK zote zimetiwa saini kwa ufunguo huohuo (`app/gpsa-release.jks`), kwa hiyo mabadiliko yajayo yanawekwa juu ya app iliyopo.
**Mara ya kwanza tu:** futa (uninstall) GPSA Browser ya zamani kabla ya kuinstall hii, kwa sababu ya zamani ilitiwa saini kwa ufunguo tofauti.
**Usipoteze `app/gpsa-release.jks`** - ukiupoteza, kila mtumiaji atalazimika kuuninstall app ndipo aweke mpya.

## Kuweka extension nyingine (mfumo mwingine)
Weka folda yake (au `.zip` yake) ndani ya `extensions/`, kisha sukuma kwenye GitHub. Script `tools/prepare_extensions.py`
inabadilisha manifest kutoka Chrome kwenda Firefox yenyewe na APK mpya inajengwa. Extension zote kwenye folda zinapakiwa.

## Mambo ya kujua (soma)
- **Sijaijenga wala kuijaribu kwenye simu.** Code imeandikwa kwa nyaraka za GeckoView; converter ya extension nimeijaribu.
  Build ikishindwa, nakili ujumbe wa kosa kutoka Actions na umpe Claude, tutarekebisha.
- **Extensions lazima ziwe ndani ya APK.** Kubadilisha extension = kujenga APK mpya na watumiaji kuisakinisha upya.
  Kwa extension ya GPSA: ukichapisha update kwenye Owner console, simu zitaona "Update available", lakini zinasasishwa kwa APK mpya.
  Kama ukichagua "Force this update", simu zenye APK ya zamani zitafungwa hadi zisakinishe APK mpya.
- Kwenye extension ya GPSA: kipengele cha **code interpreter ya elapsAI** hakitafanya kazi (Firefox haina "sandbox pages"); kitufe cha
  updater cha folda hakifanyi kazi kwenye simu. Vingine (usajili wa devices, block, GIMIS, AI, Cloud) vinatarajiwa kufanya kazi.
- Kama dashboard ya extension haionekani kwenye GIMIS, inaweza kuwa ruhusa za tovuti hazikutolewa kwa extension; tuambie, tutaongeza hiyo.
- Upau wa anwani haubadiliki ukitembea kurasa (toleo la 1). Downloads zinaenda **Downloads** (Android 10+).
- iPhone: haijafunikwa (inahitaji Mac, Xcode na akaunti ya Apple Developer).
- Pin toleo la GeckoView baada ya build ya kwanza kufanikiwa (angalia `gradle.properties`) ili builds zisibadilike zenyewe.
