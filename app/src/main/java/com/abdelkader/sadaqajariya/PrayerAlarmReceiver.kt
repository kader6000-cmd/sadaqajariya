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
            PrayerScheduler.ACTION_PRAYER -> {
                val prayerName = intent.getStringExtra(PrayerScheduler.EXTRA_PRAYER_NAME) ?: return
                Log.i(TAG, "prayer alarm fired: $prayerName, appForeground=${MainActivity.isForeground}")
                if (MainActivity.isForeground) {
                    // التطبيق مفتوح: أذان الويب شغال جواه، نكتفي بالإشعار.
                    NotificationHelper.showPrayerNotification(context, prayerName, isTest = false)
                } else {
                    AdhanService.start(context, prayerName, isTest = false)
                }
            }
        }
    }

    companion object {
        private const val TAG = "PrayerAlarmReceiver"
    }
}
