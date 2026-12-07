package com.abdelkader.sadaqajariya

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/**
 * قناة وإشعارات الأذان. الصوت نفسه بييجي من MediaPlayer في
 * AdhanService (مش من صوت الإشعار) عشان الأذان الكامل يشتغل.
 */
object NotificationHelper {

    const val CHANNEL_ID = "adhan_channel"
    const val NOTIFICATION_ID = 1001

    fun createChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            CHANNEL_ID,
            context.getString(R.string.adhan_channel_name),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = context.getString(R.string.adhan_channel_desc)
            setSound(null, null) // الصوت من الخدمة، مش من الإشعار
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(channel)
    }

    fun buildNotification(
        context: Context,
        prayerName: String,
        isTest: Boolean
    ): android.app.Notification {
        createChannel(context)

        val openAppIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openApp = PendingIntent.getActivity(
            context, 0, openAppIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val stopIntent = Intent(context, AdhanService::class.java).apply {
            action = AdhanService.ACTION_STOP
        }
        val stopAdhan = PendingIntent.getService(
            context, 1, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (isTest) {
            context.getString(R.string.adhan_test_title)
        } else {
            context.getString(R.string.adhan_now_fmt, prayerName)
        }

        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(context.getString(R.string.app_name))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(openApp)
            .setAutoCancel(false)
            .setOngoing(true)
            .addAction(0, context.getString(R.string.adhan_open_app), openApp)
            .addAction(0, context.getString(R.string.adhan_stop), stopAdhan)
            .build()
    }

    /** إشعار من غير صوت (لما التطبيق مفتوح وأذان الويب شغال جواه). */
    fun showPrayerNotification(context: Context, prayerName: String, isTest: Boolean) {
        createChannel(context)
        val notification = buildNotification(context, prayerName, isTest)
        try {
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, notification)
        } catch (e: SecurityException) {
            // إذن الإشعارات مش ممنوح (Android 13+) — مفيش حاجة نعملها هنا.
        }
    }

    fun cancel(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }
}
