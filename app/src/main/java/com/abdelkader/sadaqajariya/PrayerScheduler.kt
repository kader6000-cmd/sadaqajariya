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
 * يجلب مواقيت الصلاة من Aladhan API (نفس المصدر والـ method اللي
 * بيستخدمها تطبيق الويب: method=5، إحداثيات المدينة المختارة)
 * ويجدول منبّهاً دقيقاً لكل صلاة مفعّلة.
 *
 * الجدولة:
 * - اليوم + بكرة (عشان صلاة الفجر بتاعة بكرة تتجدول من النهاردة).
 * - منبّه إعادة جدولة يومي الساعة 00:10 عشان اليوم الجديد يتجلب.
 * - بيتنادى من: فتح التطبيق، BOOT_COMPLETED، تغيير الساعة/المنطقة،
 *   ومنبّه إعادة الجدولة نفسه.
 */
object PrayerScheduler {

    private const val TAG = "PrayerScheduler"
    const val ACTION_PRAYER = "com.abdelkader.sadaqajariya.ACTION_PRAYER"
    const val ACTION_RESCHEDULE = "com.abdelkader.sadaqajariya.ACTION_RESCHEDULE"
    const val EXTRA_PRAYER_KEY = "prayer_key"
    const val EXTRA_PRAYER_NAME = "prayer_name"
    private const val RESCHEDULE_REQUEST_CODE = 200

    fun scheduleAllAsync(context: Context) {
        Thread { scheduleAll(context.applicationContext) }.start()
    }

    fun scheduleAll(context: Context) {
        val prefs = PrayerPrefs(context)
        if (!prefs.masterEnabled) {
            cancelAll(context)
            return
        }
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        cancelAll(context) // امسح القديم قبل ما تجدول الجديد

        val city = prefs.city
        val timingsByDate = mutableMapOf<String, Map<String, String>>()
        val today = Calendar.getInstance()
        var anyScheduled = false

        // اليوم + بكرة
        for (dayOffset in 0..1) {
            val cal = (today.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, dayOffset) }
            val timings = fetchTimings(city.lat, city.lng, cal.time)
            if (timings == null) {
                Log.w(TAG, "fetchTimings failed for offset=$dayOffset")
                continue
            }
            timingsByDate[dateKey(cal.time)] = timings
            for (prayerKey in Prayers.ALL) {
                if (!prefs.isPrayerEnabled(prayerKey)) continue
                val time = parseTime(cal, timings[prayerKey]) ?: continue
                if (time.timeInMillis <= System.currentTimeMillis()) continue
                scheduleOne(context, alarmManager, prayerKey, time)
                anyScheduled = true
            }
        }

        if (timingsByDate.isNotEmpty()) {
            prefs.lastTimingsJson = JSONObject(
                timingsByDate.mapValues { JSONObject(it.value) }
            ).toString()
        }

        scheduleDailyReschedule(context, alarmManager)
        Log.i(TAG, "scheduleAll done, anyScheduled=$anyScheduled, city=${city.name}")
    }

    fun cancelAll(context: Context) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        for (prayerKey in Prayers.ALL) {
            alarmManager.cancel(prayerPendingIntent(context, prayerKey))
        }
        alarmManager.cancel(reschedulePendingIntent(context))
    }

    private fun scheduleOne(
        context: Context,
        alarmManager: AlarmManager,
        prayerKey: String,
        time: Calendar
    ) {
        val pi = prayerPendingIntent(context, prayerKey)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
                // من غير إذن المنبّه الدقيق: منبّه عادي (ممكن يتأخر) أحسن من مفيش.
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time.timeInMillis, pi)
                Log.w(TAG, "exact alarm not granted, inexact fallback for $prayerKey")
            } else {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time.timeInMillis, pi)
            }
            Log.i(TAG, "scheduled ${Prayers.arabicName(prayerKey)} at ${time.time}")
        } catch (e: SecurityException) {
            Log.e(TAG, "cannot schedule exact alarm for $prayerKey", e)
            try {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, time.timeInMillis, pi)
            } catch (ignored: Exception) {
            }
        }
    }

    private fun scheduleDailyReschedule(context: Context, alarmManager: AlarmManager) {
        val next = Calendar.getInstance().apply {
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 10)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val pi = reschedulePendingIntent(context)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.timeInMillis, pi)
            } else {
                alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.timeInMillis, pi)
            }
        } catch (e: SecurityException) {
            Log.e(TAG, "cannot schedule reschedule alarm", e)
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
     * بيرجع map من مفتاح الصلاة لـ "HH:mm" أو null لو فشل.
     */
    fun fetchTimings(lat: Double, lng: Double, date: Date): Map<String, String>? {
        val dateStr = SimpleDateFormat("dd-MM-yyyy", Locale.US).format(date)
        val urlStr =
            "https://api.aladhan.com/v1/timings/$dateStr?latitude=$lat&longitude=$lng&method=5"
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
            Prayers.ALL.associateWith { key -> timings.getString(key).substringBefore(" ").trim() }
        } catch (e: Exception) {
            Log.w(TAG, "fetchTimings error for $dateStr: ${e.message}")
            null
        } finally {
            conn?.disconnect()
        }
    }

    /** "HH:mm" في يوم cal → Calendar بنفس اليوم والوقت ده. */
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
