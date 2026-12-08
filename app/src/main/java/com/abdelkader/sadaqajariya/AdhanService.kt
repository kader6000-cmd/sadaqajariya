package com.abdelkader.sadaqajariya

import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.os.Build
import android.os.IBinder
import android.util.Log

/**
 * Foreground service بيشغّل صوت الأذان المختار من res/raw
 * (رفعت افتراضياً، أو مكة، أو المدينة)
 * لما منبّه صلاة يرن والتطبيق مش مفتوح.
 * بيقف لوحده لما الأذان يخلص، أو من زر «إيقاف الأذان» في الإشعار/الإعدادات.
 */
class AdhanService : Service() {

    private var player: MediaPlayer? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                Log.i(TAG, "stop requested")
                stopPlayback()
                stopForeground(STOP_FOREGROUND_REMOVE)
                NotificationHelper.cancel(this)
                stopSelf()
                return START_NOT_STICKY
            }
            else -> {
                val prayerName = intent?.getStringExtra(EXTRA_PRAYER_NAME) ?: ""
                val isTest = intent?.getBooleanExtra(EXTRA_IS_TEST, false) ?: false
                startForeground(
                    NotificationHelper.NOTIFICATION_ID,
                    NotificationHelper.buildNotification(this, prayerName, isTest)
                )
                playAdhan()
                return START_NOT_STICKY
            }
        }
    }

    private fun playAdhan() {
        stopPlayback()
        try {
            val rawId = when (PrayerPrefs(this).adhanVoice) {
                "makkah" -> R.raw.adhan_makkah
                "madinah" -> R.raw.adhan_madinah
                else -> R.raw.adhan_rifaat
            }
            val afd = resources.openRawResourceFd(rawId)
                ?: run { Log.e(TAG, "adhan raw resource missing"); stopSelf(); return }
            player = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build()
                )
                setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
                setOnCompletionListener {
                    Log.i(TAG, "adhan finished")
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    NotificationHelper.cancel(this@AdhanService)
                    stopSelf()
                }
                setOnErrorListener { _, what, extra ->
                    Log.e(TAG, "MediaPlayer error what=$what extra=$extra")
                    stopForeground(STOP_FOREGROUND_REMOVE)
                    NotificationHelper.cancel(this@AdhanService)
                    stopSelf()
                    true
                }
                prepare()
                start()
            }
            Log.i(TAG, "adhan playing")
        } catch (e: Exception) {
            Log.e(TAG, "failed to play adhan", e)
            stopForeground(STOP_FOREGROUND_REMOVE)
            NotificationHelper.cancel(this)
            stopSelf()
        }
    }

    private fun stopPlayback() {
        try {
            player?.stop()
        } catch (ignored: Exception) {
        }
        try {
            player?.release()
        } catch (ignored: Exception) {
        }
        player = null
    }

    override fun onDestroy() {
        stopPlayback()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "AdhanService"
        const val ACTION_START = "com.abdelkader.sadaqajariya.ACTION_START_ADHAN"
        const val ACTION_STOP = "com.abdelkader.sadaqajariya.ACTION_STOP_ADHAN"
        const val EXTRA_PRAYER_NAME = "prayer_name"
        const val EXTRA_IS_TEST = "is_test"

        fun start(context: Context, prayerName: String, isTest: Boolean) {
            val intent = Intent(context, AdhanService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_PRAYER_NAME, prayerName)
                putExtra(EXTRA_IS_TEST, isTest)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, AdhanService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }
    }
}
