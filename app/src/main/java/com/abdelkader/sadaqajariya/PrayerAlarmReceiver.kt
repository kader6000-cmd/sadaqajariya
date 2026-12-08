package com.abdelkader.sadaqajariya

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * بيستقبل منبّهات AlarmManager وإيقاف الأذان من الإشعار:
 * - ACTION_PRAYER: وقت صلاة — يشغّل AdhanService دائماً (سواء التطبيق مفتوح أو مغلق)
 *   ثم يعيد جدولة الصلاة التالية لليوم القادم ويحدّث الويدجت.
 * - ACTION_STOP_ADHAN: إيقاف الأذان بأمان من زر الإشعار.
 * - ACTION_RESCHEDULE: إعادة جدولة يومية — يجلب مواقيت اليوم الجديد.
 */
class PrayerAlarmReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            AdhanService.ACTION_STOP -> {
                Log.i(TAG, "stop adhan broadcast received")
                AdhanService.stop(context.applicationContext)
            }
            PrayerScheduler.ACTION_RESCHEDULE -> {
                Log.i(TAG, "reschedule alarm fired")
                val pending = goAsync()
                Thread {
                    try {
                        PrayerScheduler.scheduleAll(context.applicationContext)
                    } finally {
                        pending.finish()
                    }
                }.start()
            }
            PrayerScheduler.ACTION_PRE_ADHAN -> {
                val prayerKey = intent.getStringExtra(PrayerScheduler.EXTRA_PRAYER_KEY) ?: return
                val prayerName = intent.getStringExtra(PrayerScheduler.EXTRA_PRAYER_NAME) ?: return
                val minutes = intent.getIntExtra(PrayerScheduler.EXTRA_PRE_MINUTES, 0)
                Log.i(TAG, "pre-adhan reminder: $prayerName in $minutes min")
                if (minutes > 0) {
                    NotificationHelper.showPreAdhanNotification(context, prayerKey, prayerName, minutes)
                }
            }
            PrayerScheduler.ACTION_AZKAR -> {
                val kind = intent.getStringExtra(PrayerScheduler.EXTRA_AZKAR_KIND) ?: return
                Log.i(TAG, "azkar reminder: $kind")
                NotificationHelper.showAzkarNotification(context, kind)
                PrayerScheduler.scheduleAllAsync(context.applicationContext)
            }
            PrayerScheduler.ACTION_WIDGET_REFRESH -> {
                Log.i(TAG, "widget refresh")
                PrayerWidgetProvider.updateAll(context)
                PrayerScheduler.scheduleWidgetRefresh(context.applicationContext)
                if (PrayerScheduler.timingsForDate(context, java.util.Calendar.getInstance()) == null) {
                    PrayerScheduler.scheduleAllAsync(context.applicationContext)
                }
            }
            PrayerScheduler.ACTION_PRAYER -> {
                val prayerName = intent.getStringExtra(PrayerScheduler.EXTRA_PRAYER_NAME) ?: return
                Log.i(TAG, "prayer alarm fired: $prayerName")
                // تشغيل الأذان دائماً عبر AdhanService لضمان عمله سواء التطبيق مفتوح أو مغلق
                AdhanService.start(context.applicationContext, prayerName, isTest = false)
                // تحديث الويدجت وإعادة جدولة باقي الصلوات (بما فيها صلاة الغد)
                PrayerWidgetProvider.updateAll(context)
                PrayerScheduler.scheduleAllAsync(context.applicationContext)
            }
        }
    }

    companion object {
        private const val TAG = "PrayerAlarmReceiver"
    }
}
