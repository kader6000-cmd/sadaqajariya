package com.abdelkader.sadaqajariya

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

/**
 * بيستقبل منبّهات AlarmManager وإيقاف الأذان من الإشعار ووضع عدم الإزعاج التلقائي.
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
            PrayerScheduler.ACTION_PERIODIC_AZKAR -> {
                val prefs = PrayerPrefs(context)
                if (prefs.periodicAzkarEnabled) {
                    if (!PrayerScheduler.isWithinQuietHours(prefs)) {
                        NotificationHelper.showPeriodicAzkarNotification(context)
                    } else {
                        Log.i(TAG, "periodic azkar skipped (quiet hours)")
                    }
                    PrayerScheduler.schedulePeriodicAzkar(context.applicationContext)
                }
            }
            PrayerScheduler.ACTION_DND_START -> {
                val prefs = PrayerPrefs(context)
                if (!prefs.autoDndEnabled) return
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (nm.isNotificationPolicyAccessGranted) {
                    try {
                        if (prefs.previousDndFilter == -1) prefs.previousDndFilter = nm.currentInterruptionFilter
                        nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALARMS)
                        Log.i(TAG, "Auto DND enabled for prayer")
                    } catch (e: Exception) {
                        Log.w(TAG, "Auto DND start failed", e)
                    }
                }
            }
            PrayerScheduler.ACTION_DND_END -> {
                val prefs = PrayerPrefs(context)
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (nm.isNotificationPolicyAccessGranted) {
                    try {
                        val prev = prefs.previousDndFilter
                        if (prev == -1) return
                        val restore = if (prev >= NotificationManager.INTERRUPTION_FILTER_ALL) prev
                        else NotificationManager.INTERRUPTION_FILTER_ALL
                        nm.setInterruptionFilter(restore)
                        prefs.previousDndFilter = -1
                        Log.i(TAG, "Auto DND restored to $restore")
                    } catch (e: Exception) {
                        Log.w(TAG, "Auto DND restore failed", e)
                    }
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
                val prayerKey = intent.getStringExtra(PrayerScheduler.EXTRA_PRAYER_KEY) ?: ""
                val prayerName = intent.getStringExtra(PrayerScheduler.EXTRA_PRAYER_NAME) ?: return
                Log.i(TAG, "prayer alarm fired: $prayerName ($prayerKey)")
                AdhanService.start(context.applicationContext, prayerName, isTest = false, prayerKey = prayerKey)
                PrayerScheduler.schedulePrayerDnd(context.applicationContext)
                PrayerWidgetProvider.updateAll(context)
                PrayerScheduler.scheduleAllAsync(context.applicationContext)
            }
        }
    }

    companion object {
        private const val TAG = "PrayerAlarmReceiver"
    }
}
