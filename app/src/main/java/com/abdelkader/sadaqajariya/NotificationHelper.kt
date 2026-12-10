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

    // v2: قناة جديدة بأهمية عالية — لو المستخدم/النظام خفّض أهمية القناة
    // القديمة، ده كان بيمنع ظهور الشاشة الكاملة فوق القفل.
    const val CHANNEL_ID = "adhan_channel_v2"
    private const val OLD_CHANNEL_ID = "adhan_channel"
    const val REMINDER_CHANNEL_ID = "reminder_channel"
    const val PERIODIC_AZKAR_CHANNEL_ID = "periodic_azkar_channel"
    const val PERIODIC_AZKAR_NOTIFICATION_ID = 1300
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
            enableVibration(true)
            vibrationPattern = longArrayOf(0, 400, 200, 400)
            lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(channel)
        try { manager.deleteNotificationChannel(OLD_CHANNEL_ID) } catch (ignored: Exception) {}
        val reminder = NotificationChannel(
            REMINDER_CHANNEL_ID,
            context.getString(R.string.reminder_channel_name),
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = context.getString(R.string.reminder_channel_desc)
        }
        manager.createNotificationChannel(reminder)
        val periodic = NotificationChannel(
            PERIODIC_AZKAR_CHANNEL_ID,
            context.getString(R.string.periodic_azkar_channel_name),
            NotificationManager.IMPORTANCE_DEFAULT
        ).apply {
            description = context.getString(R.string.periodic_azkar_channel_desc)
            enableVibration(true)
        }
        manager.createNotificationChannel(periodic)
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

        val stopIntent = Intent(context, PrayerAlarmReceiver::class.java).apply {
            action = AdhanService.ACTION_STOP
        }
        val stopAdhan = PendingIntent.getBroadcast(
            context, 1, stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val title = if (isTest) {
            context.getString(R.string.adhan_test_title)
        } else {
            context.getString(R.string.adhan_now_fmt, prayerName)
        }

        // شاشة أذان كاملة فوق القفل — لو الإذن مش ممنوح (Android 14+)
        // النظام بيكتفي بالإشعار العادي والخدمة بتشتغل زي ما هي.
        val fullScreenIntent = Intent(context, AdhanAlarmActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(AdhanAlarmActivity.EXTRA_PRAYER_NAME, prayerName)
            putExtra(AdhanAlarmActivity.EXTRA_IS_TEST, isTest)
        }
        val fullScreen = PendingIntent.getActivity(
            context, 2, fullScreenIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(context, CHANNEL_ID)
            .setFullScreenIntent(fullScreen, true)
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

    /** تنبيه قبل الأذان: «باقي X دقائق على صلاة Y». */
    fun showPreAdhanNotification(context: Context, prayerKey: String, prayerName: String, minutes: Int) {
        createChannel(context)
        val openApp = PendingIntent.getActivity(
            context, 10,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, REMINDER_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(context.getString(R.string.pre_adhan_fmt, minutes, prayerName))
            .setContentText(context.getString(R.string.pre_adhan_body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setContentIntent(openApp)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context)
                .notify(1100 + Prayers.requestCode(prayerKey), notification)
        } catch (e: SecurityException) {
        }
    }

    /** تذكير أذكار الصباح/المساء؛ الضغط يفتح الأذكار مباشرة. */
    fun showAzkarNotification(context: Context, kind: String) {
        createChannel(context)
        val isMorning = kind == PrayerScheduler.AZKAR_MORNING
        val openIntent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(MainActivity.EXTRA_OPEN_AZKAR, kind)
        }
        val openApp = PendingIntent.getActivity(
            context, if (isMorning) 20 else 21, openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val notification = NotificationCompat.Builder(context, REMINDER_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(
                context.getString(
                    if (isMorning) R.string.azkar_morning_title else R.string.azkar_evening_title
                )
            )
            .setContentText(context.getString(R.string.azkar_reminder_body))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setContentIntent(openApp)
            .setAutoCancel(true)
            .build()
        try {
            NotificationManagerCompat.from(context)
                .notify(if (isMorning) 1200 else 1201, notification)
        } catch (e: SecurityException) {
        }
    }


    private val PERIODIC_AZKAR_LIST = listOf(
        "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ",
        "أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ وَأَتُوبُ إِلَيْهِ",
        "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ الْعَلِيِّ الْعَظِيمِ",
        "اللَّهُمَّ صَلِّ وَسَلِّمْ عَلَى نَبِيِّنَا مُحَمَّدٍ",
        "لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، لَهُ الْمُلْكُ وَلَهُ الْحَمْدُ وَهُوَ عَلَى كُلِّ شَيْءٍ قَدِيرٌ",
        "سُبْحَانَ اللَّهِ، وَالْحَمْدُ لِلَّهِ، وَلَا إِلَهَ إِلَّا اللَّهُ، وَاللَّهُ أَكْبَرُ",
        "لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ إِنِّي كُنْتُ مِنَ الظَّالِمِينَ",
        "يَا حَيُّ يَا قَيُّومُ بِرَحْمَتِكَ أَسْتَغِيثُ",
        "اللَّهُمَّ إِنَّكَ عَفُوٌّ تُحِبُّ الْعَفْوَ فَاعْفُ عَنِّي",
        "حَسْبِيَ اللَّهُ لَا إِلَهَ إِلَّا هُوَ عَلَيْهِ تَوَكَّلْتُ وَهُوَ رَبُّ الْعَرْشِ الْعَظِيمِ",
        "رَبِّ اغْفِرْ لِي وَلِوَالِدَيَّ وَلِلْمُؤْمِنِينَ",
        "اللَّهُمَّ أَعِنِّي عَلَى ذِكْرِكَ وَشُكْرِكَ وَحُسْنِ عِبَادَتِكَ"
    )

    /** إشعار ذكر دوري كل 5 دقائق — يظهر على الساعة الذكية والهاتف. */
    fun showPeriodicAzkarNotification(context: Context) {
        createChannel(context)
        val prefs = PrayerPrefs(context)
        val idx = prefs.periodicAzkarIndex % PERIODIC_AZKAR_LIST.size
        val zikr = PERIODIC_AZKAR_LIST[idx]
        prefs.periodicAzkarIndex = (idx + 1) % PERIODIC_AZKAR_LIST.size

        val openApp = PendingIntent.getActivity(
            context, 30,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notification = NotificationCompat.Builder(context, PERIODIC_AZKAR_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle(context.getString(R.string.periodic_azkar_notif_title))
            .setContentText(zikr)
            .setStyle(NotificationCompat.BigTextStyle().bigText(zikr))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setLocalOnly(false)
            .setOnlyAlertOnce(false)
            .setContentIntent(openApp)
            .setAutoCancel(true)
            .build()

        try {
            NotificationManagerCompat.from(context).notify(PERIODIC_AZKAR_NOTIFICATION_ID, notification)
        } catch (e: SecurityException) {
        }
    }

    fun cancel(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }
}
