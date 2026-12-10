package com.abdelkader.sadaqajariya

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import android.widget.RemoteViews
import androidx.core.content.ContextCompat
import java.util.Calendar

/**
 * ويدجت مواقيت الصلاة للشاشة الرئيسية.
 * البيانات من كاش PrayerScheduler (Aladhan method=5، مدينة الإعدادات)،
 * والعدّاد Chronometer تنازلي يتحرك وحده دون إيقاظ الجهاز كل دقيقة.
 * التحديث: updatePeriodMillis + منبّه عند الصلاة القادمة/منتصف الليل
 * + بعد كل إعادة جدولة.
 */
class PrayerWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        for (id in appWidgetIds) {
            appWidgetManager.updateAppWidget(id, buildViews(context))
        }
        // لو الكاش فاضي/قديم، اجلب المواقيت وحدّث الويدجت بعدها.
        if (PrayerScheduler.timingsForDate(context, Calendar.getInstance()) == null) {
            PrayerScheduler.scheduleAllAsync(context.applicationContext)
        } else {
            PrayerScheduler.scheduleWidgetRefresh(context.applicationContext)
        }
    }

    override fun onEnabled(context: Context) {
        PrayerScheduler.scheduleAllAsync(context.applicationContext)
    }

    companion object {
        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(
                ComponentName(context, PrayerWidgetProvider::class.java)
            )
            for (id in ids) {
                manager.updateAppWidget(id, buildViews(context))
            }
        }

        private fun buildViews(context: Context): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.widget_prayer)
            val prefs = PrayerPrefs(context)
            val today = Calendar.getInstance()
            val timings = PrayerScheduler.timingsForDate(context, today)
            val next = PrayerScheduler.nextPrayer(context, today)

            views.setTextViewText(R.id.widget_city, prefs.effectiveLocationName)

            if (next != null) {
                val tomorrow = if (next.isTomorrow) " (غداً)" else ""
                views.setTextViewText(
                    R.id.widget_next_label,
                    "الصلاة القادمة: ${next.name}$tomorrow"
                )
                val diff = next.time.timeInMillis - System.currentTimeMillis()
                views.setChronometer(
                    R.id.widget_countdown,
                    SystemClock.elapsedRealtime() + diff.coerceAtLeast(0),
                    null,
                    true
                )
                views.setChronometerCountDown(R.id.widget_countdown, true)
            } else {
                views.setTextViewText(R.id.widget_next_label, "الصلاة القادمة: —")
                views.setChronometer(
                    R.id.widget_countdown,
                    SystemClock.elapsedRealtime(),
                    null,
                    false
                )
            }

            val rowIds = mapOf(
                Prayers.FAJR to Triple(R.id.row_fajr, R.id.name_fajr, R.id.time_fajr),
                Prayers.SUNRISE to Triple(R.id.row_sunrise, R.id.name_sunrise, R.id.time_sunrise),
                Prayers.DHUHR to Triple(R.id.row_dhuhr, R.id.name_dhuhr, R.id.time_dhuhr),
                Prayers.ASR to Triple(R.id.row_asr, R.id.name_asr, R.id.time_asr),
                Prayers.MAGHRIB to Triple(R.id.row_maghrib, R.id.name_maghrib, R.id.time_maghrib),
                Prayers.ISHA to Triple(R.id.row_isha, R.id.name_isha, R.id.time_isha)
            )
            val gold = ContextCompat.getColor(context, R.color.gold_light)
            val normal = ContextCompat.getColor(context, R.color.text_on_dark)
            val highlightBg = 0x33C9A227.toInt()
            for ((key, ids) in rowIds) {
                val (rowId, nameId, timeId) = ids
                views.setTextViewText(nameId, Prayers.arabicName(key))
                views.setTextViewText(
                    timeId,
                    PrayerScheduler.format12h(timings?.get(key))
                )
                val isNext = next?.key == key
                views.setInt(rowId, "setBackgroundColor", if (isNext) highlightBg else 0)
                views.setTextColor(nameId, if (isNext) gold else normal)
                views.setTextColor(timeId, if (isNext) gold else normal)
            }

            val openApp = PendingIntent.getActivity(
                context, 300,
                Intent(context, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                },
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, openApp)
            return views
        }
    }
}
