# صدقة جارية — تطبيق أندرويد (Track B)

تطبيق أندرويد أصلي (native) لتطبيق الويب «صدقة جارية» — WebView wrapper
حول نفس ملفات الويب، + طبقة منبّهات صلاة أصلية بتشغّل الأذان حتى لو
التطبيق مقفول.

- **Package:** `com.abdelkader.sadaqajariya`
- **minSdk 26 / targetSdk 35 / compileSdk 35** — Kotlin، AGP 8.7.3، Gradle 8.9، JDK 17
- **Views/XML** (مش Compose) — زي باقي تطبيقاته (Egywidget / NovaIPTV)
- **الويب:** ملفات PWA v2.2 منسوخة حرفياً في `app/src/main/assets/www/`
  (index.html, css/, js/, manifest.json, sw.js, assets/) — **من غير أي تعديل**.
  كل المحتوى الديني هو نفسه المحتوى المتحقق منه أصلاً؛ مفيش محتوى ديني جديد هنا.
- **الأذان:** أذان الشيخ محمد رفعت (القاهرة)، ملف موثّق، في `app/src/main/res/raw/adhan_rifaat.mp3`
  (204.8 ثانية — نفس الملف اللي في الويب، md5 مطابق).

## المنبّهات الأصلية (دي فكرة التطبيق)

- جلب مواقيت الصلاة من **Aladhan API — method 5** (نفس مصدر الويب بالظبط)،
  حسب المدينة المختارة، لليوم + بكرة.
- منبّه دقيق لكل صلاة مفعّلة عبر `AlarmManager.setExactAndAllowWhileIdle`
  (بيصحّى الجهاز حتى في Doze).
- إعادة جدولة تلقائية: كل يوم الساعة 00:10، وعند `BOOT_COMPLETED`،
  وتغيير الساعة/المنطقة الزمنية، وتحديث التطبيق.
- لما المنبّه يرن والتطبيق **مش** مفتوح: foreground service بيشغّل الأذان
  كامل (MediaPlayer، `USAGE_ALARM`) + إشعار «حان الآن وقت صلاة X» فيه
  زرين: «فتح التطبيق» و«إيقاف الأذان». الأذان بيقف لوحده لما يخلص.
- لما التطبيق مفتوح قدامه: إشعار بس (أذان الويب شغال جواه — عشان ما
  يشتغلش أذانين فوق بعض).
- **شاشة إعدادات أصلية** (زرار الإعدادات الذهبي تحت على الشمال في التطبيق):
  مفتاح رئيسي + مفتاح لكل صلاة، اختيار المدينة (نفس 10 مدن الويب)،
  حالة إذن المنبّه الدقيق + إذن الإشعارات مع أزرار المنح،
  زر «جرّب الأذان» وزر «إيقاف الأذان»، وعرض الصلاة الجاية.
- **ملحوظة:** الويب نفسه لا يحفظ المدينة المختارة (بتتصفّر للقاهرة مع
  كل فتح)، فمفيش مدينة تتقري منه عبر JavascriptInterface — شاشة
  الإعدادات الأصلية هي مصدر الحقيقة الوحيد للمنبّهات.

## الأذونات المطلوبة (وليه)

| الإذن | ليه |
|---|---|
| `INTERNET` + `ACCESS_NETWORK_STATE` | جلب مواقيت الصلاة + محتوى الويب اللي بيحتاج نت |
| `SCHEDULE_EXACT_ALARM` | المنبّه يرن في وقت الصلاة بالظبط (Android 12+، المستخدم بيوافق من إعدادات النظام) |
| `POST_NOTIFICATIONS` | إشعار «حان الآن وقت الصلاة» (Android 13+) |
| `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MEDIA_PLAYBACK` | تشغيل الأذان والجهاز مقفول |
| `RECEIVE_BOOT_COMPLETED` | إعادة جدولة المنبّهات بعد إعادة التشغيل |
| `WAKE_LOCK` | يصحّى الجهاز وقت المنبّه |

## زر الرجوع

تاريخ الـ WebView الأول، وبعد ما يخلص: ضغطتين ورا بعض للخروج
(زي باقي تطبيقاته).

## البناء محلياً (Debug)

```bash
export GRADLE_USER_HOME=/home/hatch/.gradle
./gradlew assembleDebug --no-daemon
# الـ APK: app/build/outputs/apk/debug/app-debug.apk
```

## النشر (GitHub Actions)

الـ workflow في `.github/workflows/build.yml` بيشتغل على push لـ `main`
أو يدوياً (`workflow_dispatch`)، وبيبني APK موقّع وبينشره Release في
ريبو `kader6000-cmd/sadaqajariya` — **اسم الـ asset لازم يفضل
`sadaqa-jariya.apk` بالظبط**، لأن زرار «حمّل تطبيق أندرويد» جوه
تطبيق الويب بيشاور على:

```
https://github.com/kader6000-cmd/sadaqajariya/releases/latest/download/sadaqa-jariya.apk
```

الـ Release tag بيتاخد من `versionName` في `app/build.gradle.kts`
(يعني كل نسخة جديدة = غيّر `versionName` + `versionCode`).

## الـ Secrets المطلوبة (GitHub → Settings → Secrets and variables → Actions)

| Secret | القيمة |
|---|---|
| `KEYSTORE_BASE64` | ملف الـ keystore متحوّل base64 (شوف تحت إزاي يتعمل) |
| `KEYSTORE_PASSWORD` | باسورد الـ keystore |
| `KEY_ALIAS` | الـ alias (مقترح: `sadaqajariya`) |
| `KEY_PASSWORD` | باسورد المفتاح (لو الـ keystore من نوع PKCS12 بيكون نفس باسورد الـ keystore) |

### إنشاء الـ keystore (مرة واحدة، على جهاز آمن — وممنوع يدخل الريبو)

```bash
keytool -genkeypair -v -keystore sadaqa-jariya-release.keystore \
  -alias sadaqajariya -keyalg RSA -keysize 2048 -validity 10000
base64 -w0 sadaqa-jariya-release.keystore   # الناتج ده هو KEYSTORE_BASE64
```

- الـ keystore **ممنوع** يتحط في الريبو أو في الـ zip — بس في الـ Secrets.
- احتفظ بنسخة من الملف + الباسوردات في مكان آمن برّه الريبو: من غيره
  مفيش تحديث للتطبيق (أندرويد بيرفض التحديث لو التوقيع اتغيّر).
- **مهم:** بعد أول Release، التوقيع ده لازم يفضل ثابت للأبد — أي
  keystore تاني = تطبيق جديد مش تحديث.

## بنية المشروع

```
sadaqa-jariya-android/
├── .github/workflows/build.yml   # بناء + Release (asset: sadaqa-jariya.apk)
├── app/
│   ├── build.gradle.kts          # التوقيع بييجي من env vars بس
│   └── src/main/
│       ├── AndroidManifest.xml
│       ├── assets/www/           # ملفات الويب v2.2 حرفياً (31 ملف)
│       ├── java/com/abdelkader/sadaqajariya/
│       │   ├── MainActivity.kt        # WebView + زر رجوع + أذونات
│       │   ├── SettingsActivity.kt    # إعدادات المنبّهات الأصلية
│       │   ├── PrayerScheduler.kt     # جلب Aladhan + جدولة AlarmManager
│       │   ├── PrayerAlarmReceiver.kt # استقبال المنبّهات
│       │   ├── BootReceiver.kt        # إعادة الجدولة بعد التشغيل
│       │   ├── AdhanService.kt        # تشغيل الأذان (foreground service)
│       │   ├── NotificationHelper.kt  # قناة/إشعارات الأذان
│       │   ├── PrayerPrefs.kt         # إعدادات SharedPreferences
│       │   ├── Cities.kt              # نفس 10 مدن الويب
│       │   └── Prayers.kt             # الصلوات الخمس
│       └── res/
│           ├── raw/adhan_rifaat.mp3   # أذان محمد رفعت (موثّق)
│           ├── mipmap-*/ic_launcher*  # أيقونة من icon-512.png الأصلية
│           └── layout/values/...
└── README.md
```
