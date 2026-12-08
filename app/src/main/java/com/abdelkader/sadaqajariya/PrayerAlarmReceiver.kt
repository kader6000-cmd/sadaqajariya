package com.abdelkader.sadaqajariya

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * بيستقبل منبّهات AlarmManager:
 * - ACTION_PRAYER: وقت صلاة — يشغّل الأذان (خدمة) أو إشعار بس لو
 *   التطبيق مفتوح قدامه (عشان أذان الويب اللي شغال جوه التطبيق
 *   ما يتداخلش مع أذان الخدمة ويشتغلوا فوق بعض).
 * - ACTION_RESCHEDULE: إعادة جدولة يومية — يجلب مواقيت اليوم الجديد.
 */
class PrayerAlarmReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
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
                // جدولة occurrence بكرة وباقي المنبّهات من جديد.
                PrayerScheduler.scheduleAllAsync(context.applicationContext)
            }
            PrayerScheduler.ACTION_WIDGET_REFRESH -> {
                Log.i(TAG, "widget refresh")
                PrayerWidgetProvider.updateAll(context)
                PrayerScheduler.scheduleWidgetRefresh(context.applicationContext)
                // لو مواقيت النهاردة مش في الكاش (يوم جديد/تثبيت جديد) اجلبها.
                if (PrayerScheduler.timingsForDate(context, java.util.Calendar.getInstance()) == null) {
                    PrayerScheduler.scheduleAllAsync(context.applicationContext)
                }
            }
            PrayerScheduler.ACTION_PRAYER -> {
                val prayerName = intent.getStringExtra(PrayerScheduler.EXTRA_PRAYER_NAME) ?: return
                Log.i(TAG, "prayer alarm fired: $prayerName, appForeground=${MainActivity.isForeground}")
                if (MainActivity.isForeground) {
                    // التطبيق مفتوح: أذان الويب شغال جواه، نكتفي بالإشعار.
                    NotificationHelper.showPrayerNotification(context, prayerName, isTest = false)
                } else {
                    AdhanService.start(context, prayerName, isTest = false)
                }
                // حدّث الويدجت للصلاة اللي بعدها.
                PrayerWidgetProvider.updateAll(context)
                PrayerScheduler.scheduleWidgetRefresh(context.applicationContext)
            }
        }
    }

    companion object {
        private const val TAG = "PrayerAlarmReceiver"
    }
}
