package com.abdelkader.sadaqajariya

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * بعد إعادة التشغيل أو تغيير الساعة/المنطقة أو تحديث التطبيق،
 * منبّهات AlarmManager بتتمسح من النظام — لازم نعيد جدولتها.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_TIME_CHANGED, // قيمته "android.intent.action.TIME_SET"
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_MY_PACKAGE_REPLACED -> {
                PrayerScheduler.scheduleAllAsync(context.applicationContext)
            }
        }
    }
}
