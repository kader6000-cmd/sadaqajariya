package com.abdelkader.sadaqajariya

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

/**
 * يجلب مواقيت الصلاة من Aladhan API (method=5، إحداثيات المدينة المختارة)
 * ويجدول: منبّه كل صلاة + تنبيهاً اختيارياً قبل الأذان، تذكيري أذكار
 * الصباح/المساء (مستقلين عن مفتاح الأذان)، تحديث الويدجت عند الصلاة
 * القادمة/منتصف الليل، وإعادة جدولة يومية 00:10.
 * آخر مواقيت ناجحة تُحفظ، فالويدجت والجدولة يعملان من الكاش دون شبكة.
 */
object PrayerScheduler {

    private const val TAG = "PrayerScheduler"
    const val ACTION_PRAYER = "com.abdelkader.sadaqajariya.ACTION_PRAYER"
    const val ACTION_PRE_ADHAN = "com.abdelkader.sadaqajariya.ACTION_PRE_ADHAN"
    const val ACTION_AZKAR = "com.abdelkader.sadaqajariya.ACTION_AZKAR"
    const val ACTION_PERIODIC_AZKAR = "com.abdelkader.sadaqajariya.ACTION_PERIODIC_AZKAR"
    const val ACTION_DND_START = "com.abdelkader.sadaqajariya.ACTION_DND_START"
    const val ACTION_DND_END = "com.abdelkader.sadaqajariya.ACTION_DND_END"
    const val ACTION_WIDGET_REFRESH = "com.abdelkader.sadaqajariya.ACTION_WIDGET_REFRESH"
    const val ACTION_RESCHEDULE = "com.abdelkader.sadaqajariya.ACTION_RESCHEDULE"
    const val EXTRA_PRAYER_KEY = "prayer_key"
    const val EXTRA_PRAYER_NAME = "prayer_name"
    const val EXTRA_PRE_MINUTES = "pre_minutes"
    const val EXTRA_AZKAR_KIND = "azkar_kind"
    const val AZKAR_MORNING = "morning"
    const val AZKAR_EVENING = "evening"

    private const val RESCHEDULE_REQUEST_CODE = 200
    private const val AZKAR_MORNING_REQUEST_CODE = 210
    private const val AZKAR_EVENING_REQUEST_CODE = 211
    private const val WIDGET_REFRESH_REQUEST_CODE = 220
    private const val PERIODIC_AZKAR_REQUEST_CODE = 230
    private const val DND_START_REQUEST_CODE = 240
    private const val DND_END_REQUEST_CODE = 241

    data class NextPrayer(
        val key: String,
        val name: String,
        val time: Calendar,
        val isTomorrow: Boolean
    )

    fun scheduleAllAsync(context: Context) {
        Thread { scheduleAll(context.applicationContext) }.start()
    }

    fun scheduleAll(context: Context) {
        val prefs = PrayerPrefs(context)
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        cancelAll(context)

        val effLat = prefs.effectiveLat
        val effLng = prefs.effectiveLng
        val effName = prefs.effectiveLocationName
        val cached = cachedTimingsByDate(prefs)
        val timingsByDate = mutableMapOf<String, Map<String, String>>()
        val today = Calendar.getInstance()
        var fetchedAny = false
        var anyScheduled = false
        val scheduledPrayers = mutableSetOf<String>()
        val scheduledPreAdhan = mutableSetOf<String>()
        val nowMillis = System.currentTimeMillis()
        // fallback افتراضي لمواقيت تقريبية فقط لو أول تشغيل بلا شبكة ولا كاش
        val fallbackTimings = mapOf(
            Prayers.FAJR to "05:05",
            Prayers.SUNRISE to "06:35",
            Prayers.DHUHR to "11:55",
            Prayers.ASR to "14:40",
            Prayers.MAGHRIB to "17:02",
            Prayers.ISHA to "18:25"
        )

        for (dayOffset in 0..1) {
            val cal = (today.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, dayOffset) }
            val key = dateKey(cal.time)
            val fetched = fetchTimings(effLat, effLng, cal.time)
            if (fetched != null) fetchedAny = true
            val realTimings = fetched ?: cached[key]
            val timings = realTimings ?: if (cached.isEmpty()) fallbackTimings else null
            if (timings == null) {
                Log.w(TAG, "no timings for offset=$dayOffset (fetch failed, no cache)")
                continue
            }
            // المواقيت التقريبية الاحتياطية تُجدول فقط ولا تُحفظ في الكاش أبداً،
            // عشان ما تظهرش في الويدجت/الإعدادات كأنها مواقيت حقيقية
            // ولا تمنع محاولة الجلب الحقيقي بعد كده.
            if (realTimings != null) timingsByDate[key] = realTimings
            if (!prefs.masterEnabled) continue
            for (prayerKey in Prayers.ALL) {
                if (!prefs.isPrayerEnabled(prayerKey)) continue
                val time = parseTime(cal, timings[prayerKey]) ?: continue
                // مهم جداً: نجدول كل صلاة لأقرب موعد قادم فقط حتى لا يمسح الغد منبّه اليوم!
                if (prayerKey !in scheduledPrayers && time.timeInMillis > nowMillis + 5_000) {
                    scheduleOne(context, alarmManager, prayerKey, time)
                    scheduledPrayers.add(prayerKey)
                    anyScheduled = true
                }
                val preMinutes = prefs.preAdhanMinutes
                if (preMinutes > 0 && prayerKey !in scheduledPreAdhan) {
                    val preTime = (time.clone() as Calendar).apply {
                        add(Calendar.MINUTE, -preMinutes)
                    }
                    if (preTime.timeInMillis > nowMillis + 5_000) {
                        schedulePreAdhan(context, alarmManager, prayerKey, preMinutes, preTime)
                        scheduledPreAdhan.add(prayerKey)
                    }
                }
            }
        }

        if (timingsByDate.isNotEmpty()) {
            prefs.lastTimingsJson = JSONObject(
                timingsByDate.mapValues { JSONObject(it.value) }
            ).toString()
            if (fetchedAny) {
                prefs.lastTimingsCityIndex = prefs.cityIndex
                prefs.lastTimingsLocationKey = prefs.locationKey
            }
        }

        if (prefs.azkarMorningEnabled) {
            scheduleAzkar(context, alarmManager, AZKAR_MORNING, prefs.azkarMorningMinutes)
        }
        if (prefs.azkarEveningEnabled) {
            scheduleAzkar(context, alarmManager, AZKAR_EVENING, prefs.azkarEveningMinutes)
        }
        if (prefs.periodicAzkarEnabled) {
            schedulePeriodicAzkar(context)
        }

        scheduleDailyReschedule(context, alarmManager)
        PrayerWidgetProvider.updateAll(context)
        scheduleWidgetRefresh(context)
        Log.i(TAG, "scheduleAll done, anyScheduled=$anyScheduled, master=${prefs.masterEnabled}, location=$effName (${prefs.locationKey})")
    }

    fun cancelAll(context: Context) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        for (prayerKey in Prayers.ALL) {
            alarmManager.cancel(prayerPendingIntent(context, prayerKey))
            alarmManager.cancel(preAdhanPendingIntent(context, prayerKey, 0))
        }
        alarmManager.cancel(azkarPendingIntent(context, AZKAR_MORNING))
        alarmManager.cancel(azkarPendingIntent(context, AZKAR_EVENING))
        alarmManager.cancel(periodicAzkarPendingIntent(context))
        alarmManager.cancel(widgetRefreshPendingIntent(context))
        alarmManager.cancel(reschedulePendingIntent(context))
    }

    /** تحديث الويدجت عند الصلاة القادمة أو بعد منتصف الليل، أيهما أقرب. */
    fun scheduleWidgetRefresh(context: Context) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val now = System.currentTimeMillis()
        val midnight = Calendar.getInstance().apply {
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 5)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        val nextPrayerAt = nextPrayer(context)?.time?.timeInMillis
        var triggerAt = midnight
        if (nextPrayerAt != null && nextPrayerAt + 5_000 in (now + 10_000)..midnight) {
            triggerAt = nextPrayerAt + 5_000
        }
        if (triggerAt <= now + 10_000) triggerAt = now + 60_000
        scheduleExactOrInexact(alarmManager, triggerAt, widgetRefreshPendingIntent(context), "widget refresh")
    }

    private fun scheduleOne(context: Context, alarmManager: AlarmManager, prayerKey: String, time: Calendar) {
        val pendingIntent = prayerPendingIntent(context, prayerKey)
        val label = Prayers.arabicName(prayerKey)
        val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
        if (canExact) {
            try {
                val showIntent = PendingIntent.getActivity(
                    context, 0,
                    Intent(context, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    },
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val info = AlarmManager.AlarmClockInfo(time.timeInMillis, showIntent)
                alarmManager.setAlarmClock(info, pendingIntent)
                Log.i(TAG, "scheduled AlarmClock for $label at ${Date(time.timeInMillis)}")
                return
            } catch (e: SecurityException) {
                Log.w(TAG, "setAlarmClock denied for $label, falling back", e)
            }
        }
        scheduleExactOrInexact(alarmManager, time.timeInMillis, pendingIntent, label)
    }

    private fun schedulePreAdhan(
        context: Context, alarmManager: AlarmManager,
        prayerKey: String, minutes: Int, time: Calendar
    ) {
        scheduleExactOrInexact(
            alarmManager, time.timeInMillis,
            preAdhanPendingIntent(context, prayerKey, minutes),
            "pre-adhan ${Prayers.arabicName(prayerKey)}"
        )
    }

    private fun scheduleAzkar(
        context: Context, alarmManager: AlarmManager, kind: String, minutesOfDay: Int
    ) {
        val time = nextDailyTime(minutesOfDay, Calendar.getInstance())
        scheduleExactOrInexact(
            alarmManager, time.timeInMillis, azkarPendingIntent(context, kind), "azkar $kind"
        )
    }

    /** أقرب occurrence لوقت يومي (دقائق من منتصف الليل) بعد الآن. */
    fun nextDailyTime(minutesOfDay: Int, now: Calendar): Calendar {
        val safeMinutes = minutesOfDay.coerceIn(0, 23 * 60 + 59)
        val candidate = (now.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, safeMinutes / 60)
            set(Calendar.MINUTE, safeMinutes % 60)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (candidate.timeInMillis <= now.timeInMillis) {
            candidate.add(Calendar.DAY_OF_YEAR, 1)
        }
        return candidate
    }

    private fun scheduleDailyReschedule(context: Context, alarmManager: AlarmManager) {
        val next = Calendar.getInstance().apply {
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 10)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        scheduleExactOrInexact(
            alarmManager, next.timeInMillis, reschedulePendingIntent(context), "daily reschedule"
        )
    }

    private fun scheduleExactOrInexact(
        alarmManager: AlarmManager,
        triggerAtMillis: Long,
        pendingIntent: PendingIntent,
        label: String
    ) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                !alarmManager.canScheduleExactAlarms()
            ) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
                Log.w(TAG, "exact alarm not granted, inexact fallback for $label")
            } else {
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent
                )
            }
            Log.i(TAG, "scheduled $label at ${Date(triggerAtMillis)}")
        } catch (e: SecurityException) {
            Log.e(TAG, "cannot schedule exact alarm for $label", e)
            try {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pendingIntent)
            } catch (ignored: Exception) {
            }
        }
    }

    private fun prayerPendingIntent(context: Context, prayerKey: String): PendingIntent {
        val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
            action = ACTION_PRAYER
            putExtra(EXTRA_PRAYER_KEY, prayerKey)
            putExtra(EXTRA_PRAYER_NAME, Prayers.arabicName(prayerKey))
        }
        return PendingIntent.getBroadcast(
            context, Prayers.requestCode(prayerKey), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun preAdhanPendingIntent(context: Context, prayerKey: String, minutes: Int): PendingIntent {
        val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
            action = ACTION_PRE_ADHAN
            putExtra(EXTRA_PRAYER_KEY, prayerKey)
            putExtra(EXTRA_PRAYER_NAME, Prayers.arabicName(prayerKey))
            putExtra(EXTRA_PRE_MINUTES, minutes)
        }
        return PendingIntent.getBroadcast(
            context, Prayers.preAdhanRequestCode(prayerKey), intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun schedulePeriodicAzkar(context: Context) {
        val prefs = PrayerPrefs(context)
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        if (!prefs.periodicAzkarEnabled) {
            alarmManager.cancel(periodicAzkarPendingIntent(context))
            return
        }
        val intervalMs = prefs.periodicAzkarIntervalMinutes * 60 * 1000L
        val triggerAt = System.currentTimeMillis() + intervalMs
        scheduleExactOrInexact(alarmManager, triggerAt, periodicAzkarPendingIntent(context), "periodic azkar ${prefs.periodicAzkarIntervalMinutes}m")
    }

    /** هل الوقت الحالي ضمن ساعات النوم الهادئ؟ */
    fun isWithinQuietHours(prefs: PrayerPrefs, now: Calendar = Calendar.getInstance()): Boolean {
        if (!prefs.quietHoursEnabled) return false
        val current = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE)
        val start = prefs.quietStartMinutes
        val end = prefs.quietEndMinutes
        return if (start <= end) {
            current in start until end
        } else {
            // يمتد عبر منتصف الليل (مثال: 23:00 إلى 06:00)
            current >= start || current < end
        }
    }

    /** جدولة وضع عدم الإزعاج التلقائي: يبدأ بعد الأذان بـ 10 دقائق وينتهي بعد 30 دقيقة. */
    fun schedulePrayerDnd(context: Context) {
        val prefs = PrayerPrefs(context)
        if (!prefs.autoDndEnabled) return
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val now = System.currentTimeMillis()
        scheduleExactOrInexact(alarmManager, now + 10 * 60 * 1000L, dndPendingIntent(context, ACTION_DND_START, DND_START_REQUEST_CODE), "auto DND start")
        scheduleExactOrInexact(alarmManager, now + 30 * 60 * 1000L, dndPendingIntent(context, ACTION_DND_END, DND_END_REQUEST_CODE), "auto DND end")
    }

    private fun dndPendingIntent(context: Context, actionName: String, code: Int): PendingIntent {
        val intent = Intent(context, PrayerAlarmReceiver::class.java).apply { action = actionName }
        return PendingIntent.getBroadcast(
            context, code, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun periodicAzkarPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
            action = ACTION_PERIODIC_AZKAR
        }
        return PendingIntent.getBroadcast(
            context, PERIODIC_AZKAR_REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun azkarPendingIntent(context: Context, kind: String): PendingIntent {
        val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
            action = ACTION_AZKAR
            putExtra(EXTRA_AZKAR_KIND, kind)
        }
        val code = if (kind == AZKAR_MORNING) AZKAR_MORNING_REQUEST_CODE else AZKAR_EVENING_REQUEST_CODE
        return PendingIntent.getBroadcast(
            context, code, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun widgetRefreshPendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
            action = ACTION_WIDGET_REFRESH
        }
        return PendingIntent.getBroadcast(
            context, WIDGET_REFRESH_REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    private fun reschedulePendingIntent(context: Context): PendingIntent {
        val intent = Intent(context, PrayerAlarmReceiver::class.java).apply {
            action = ACTION_RESCHEDULE
        }
        return PendingIntent.getBroadcast(
            context, RESCHEDULE_REQUEST_CODE, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    /**
     * GET https://api.aladhan.com/v1/timings/DD-MM-YYYY?latitude=..&longitude=..&method=5
     * مفاتيح الـ API بحرف كبير ("Fajr"...) — انظر Prayers.apiName.
     */
    fun fetchTimings(lat: Double, lng: Double, date: Date): Map<String, String>? {
        val dateStr = SimpleDateFormat("dd-MM-yyyy", Locale.US).format(date)
        val urlStr = "https://api.aladhan.com/v1/timings/$dateStr?latitude=$lat&longitude=$lng&method=5"
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 10_000
                readTimeout = 10_000
            }
            if (conn.responseCode != HttpURLConnection.HTTP_OK) {
                Log.w(TAG, "Aladhan HTTP ${conn.responseCode} for $dateStr")
                return null
            }
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val timings = JSONObject(body).getJSONObject("data").getJSONObject("timings")
            Prayers.DISPLAY_ALL.associateWith { key ->
                timings.getString(Prayers.apiName(key)).substringBefore(" ").trim()
            }
        } catch (e: Exception) {
            Log.w(TAG, "fetchTimings error for $dateStr: ${e.message}")
            null
        } finally {
            conn?.disconnect()
        }
    }

    /** آخر مواقيت محفوظة، فقط لو تخص الموقع الحالي (GPS أو المدينة المختارة). */
    fun cachedTimingsByDate(prefs: PrayerPrefs): Map<String, Map<String, String>> {
        val savedKey = prefs.lastTimingsLocationKey
        if (savedKey != null) {
            if (savedKey != prefs.locationKey) return emptyMap()
        } else {
            // كاش قديم قبل v1.4.0: كان مرتبطاً برقم المدينة فقط،
            // ولا يصلح أبداً لوضع GPS.
            if (prefs.isAutoLocation) return emptyMap()
            if (prefs.lastTimingsCityIndex != prefs.cityIndex) return emptyMap()
        }
        val json = prefs.lastTimingsJson ?: return emptyMap()
        return try {
            val root = JSONObject(json)
            val result = mutableMapOf<String, Map<String, String>>()
            val dates = root.keys()
            while (dates.hasNext()) {
                val date = dates.next()
                val day = root.optJSONObject(date) ?: continue
                val timings = mutableMapOf<String, String>()
                for (key in Prayers.DISPLAY_ALL) {
                    val value = day.optString(key, "")
                    if (value.isNotBlank()) timings[key] = value
                }
                if (timings.isNotEmpty()) result[date] = timings
            }
            result
        } catch (e: Exception) {
            emptyMap()
        }
    }

    fun timingsForDate(context: Context, day: Calendar): Map<String, String>? {
        return cachedTimingsByDate(PrayerPrefs(context))[dateKey(day.time)]
    }

    /** الصلاة القادمة من الكاش (اليوم أو بكرة)، بغض النظر عن مفاتيح المنبّهات. */
    fun nextPrayer(context: Context, now: Calendar = Calendar.getInstance()): NextPrayer? {
        val cached = cachedTimingsByDate(PrayerPrefs(context))
        for (dayOffset in 0..1) {
            val day = (now.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, dayOffset) }
            val timings = cached[dateKey(day.time)] ?: continue
            for (prayerKey in Prayers.ALL) {
                val time = parseTime(day, timings[prayerKey]) ?: continue
                if (time.timeInMillis > now.timeInMillis) {
                    return NextPrayer(
                        key = prayerKey,
                        name = Prayers.arabicName(prayerKey),
                        time = time,
                        isTomorrow = dayOffset == 1
                    )
                }
            }
        }
        return null
    }

    /** "HH:mm" (24 ساعة) → "h:mm ص/م". */
    fun format12h(hhmm: String?): String {
        if (hhmm.isNullOrBlank()) return "—"
        val parts = hhmm.trim().split(":")
        if (parts.size < 2) return hhmm
        val hour24 = parts[0].toIntOrNull() ?: return hhmm
        val minute = parts[1].toIntOrNull() ?: return hhmm
        val suffix = if (hour24 < 12) "ص" else "م"
        val hour12 = when {
            hour24 == 0 -> 12
            hour24 > 12 -> hour24 - 12
            else -> hour24
        }
        return "$hour12:${String.format(Locale.US, "%02d", minute)} $suffix"
    }

    /** دقائق من منتصف الليل → "h:mm ص/م". */
    fun formatMinutes12h(minutesOfDay: Int): String {
        val safe = minutesOfDay.coerceIn(0, 23 * 60 + 59)
        return format12h(String.format(Locale.US, "%02d:%02d", safe / 60, safe % 60))
    }

    private fun parseTime(day: Calendar, hhmm: String?): Calendar? {
        if (hhmm.isNullOrBlank()) return null
        val parts = hhmm.trim().split(":")
        if (parts.size < 2) return null
        val hour = parts[0].toIntOrNull() ?: return null
        val minute = parts[1].toIntOrNull() ?: return null
        return (day.clone() as Calendar).apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
    }

    fun dateKey(date: Date): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(date)
}
