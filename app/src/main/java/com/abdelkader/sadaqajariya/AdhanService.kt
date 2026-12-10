package com.abdelkader.sadaqajariya

import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.ServiceCompat

/**
 * Foreground service بيشغّل صوت الأذان المختار من res/raw
 * مع دعم أذان الفجر المخصص («الصلاة خير من النوم») وإيقاف الصوت بأزرار الصوت.
 */
class AdhanService : Service() {

    private var player: MediaPlayer? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var audioManager: AudioManager? = null
    private var focusRequest: AudioFocusRequest? = null
    private var playbackStartedAt: Long = 0L
    private var volumeReceiverRegistered = false

    private val volumeKeyReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (intent.action != "android.media.VOLUME_CHANGED_ACTION") return
            if (System.currentTimeMillis() - playbackStartedAt < 700L) return
            val newVol = intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_VALUE", -1)
            val oldVol = intent.getIntExtra("android.media.EXTRA_PREV_VOLUME_STREAM_VALUE", -1)
            if (newVol != oldVol) {
                Log.i(TAG, "Volume button pressed while adhan playing -> stopping")
                cleanupAndStop()
            }
        }
    }

    private fun registerVolumeReceiver() {
        if (volumeReceiverRegistered) return
        try {
            val filter = IntentFilter("android.media.VOLUME_CHANGED_ACTION")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                registerReceiver(volumeKeyReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(volumeKeyReceiver, filter)
            }
            volumeReceiverRegistered = true
        } catch (e: Exception) {
            Log.w(TAG, "registerVolumeReceiver failed", e)
        }
    }

    private fun unregisterVolumeReceiver() {
        if (!volumeReceiverRegistered) return
        try {
            unregisterReceiver(volumeKeyReceiver)
        } catch (ignored: Exception) {
        }
        volumeReceiverRegistered = false
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                Log.i(TAG, "stop requested")
                cleanupAndStop()
                return START_NOT_STICKY
            }
            else -> {
                val prayerKey = intent?.getStringExtra(EXTRA_PRAYER_KEY) ?: ""
                val prayerName = intent?.getStringExtra(EXTRA_PRAYER_NAME) ?: ""
                val isTest = intent?.getBooleanExtra(EXTRA_IS_TEST, false) ?: false
                val notification = NotificationHelper.buildNotification(this, prayerName, isTest)
                try {
                    val fgsType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                    } else {
                        0
                    }
                    ServiceCompat.startForeground(
                        this,
                        NotificationHelper.NOTIFICATION_ID,
                        notification,
                        fgsType
                    )
                } catch (e: Exception) {
                    Log.e(TAG, "startForeground failed", e)
                    NotificationHelper.showPrayerNotification(this, prayerName, isTest)
                    stopSelf()
                    return START_NOT_STICKY
                }
                acquireWakeLock()
                playAdhan(prayerKey, isTest)
                maybeLaunchFullScreen(prayerName, isTest)
                return START_NOT_STICKY
            }
        }
    }

    /**
     * حزام أمان إضافي فوق Full-Screen Intent: لو الشاشة مقفولة أو مطفية
     * نفتح شاشة الأذان مباشرة. لو الهاتف مفتوح والمستخدم بيستخدمه،
     * الإشعار العادي يكفي ومش هنقاطعه بشاشة كاملة.
     */
    private fun maybeLaunchFullScreen(prayerName: String, isTest: Boolean) {
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            val km = getSystemService(Context.KEYGUARD_SERVICE) as android.app.KeyguardManager
            val screenOff = !pm.isInteractive
            val locked = km.isKeyguardLocked
            Log.i(TAG, "maybeLaunchFullScreen screenOff=$screenOff locked=$locked")
            if (!screenOff && !locked) return
            val intent = Intent(this, AdhanAlarmActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(AdhanAlarmActivity.EXTRA_PRAYER_NAME, prayerName)
                putExtra(AdhanAlarmActivity.EXTRA_IS_TEST, isTest)
            }
            startActivity(intent)
        } catch (e: Exception) {
            Log.w(TAG, "direct full-screen launch failed (notification path still active)", e)
        }
    }

    private fun acquireWakeLock() {
        releaseWakeLock()
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                "sadaqajariya:adhan_wakelock"
            ).apply {
                setReferenceCounted(false)
                acquire(5 * 60 * 1000L)
            }
        } catch (e: Exception) {
            Log.w(TAG, "WakeLock acquire failed", e)
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (ignored: Exception) {
        }
        wakeLock = null
    }

    private fun requestAudioFocus(attrs: AudioAttributes) {
        try {
            audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener { }
                    .build()
                audioManager?.requestAudioFocus(focusRequest!!)
            } else {
                @Suppress("DEPRECATION")
                audioManager?.requestAudioFocus(
                    null,
                    AudioManager.STREAM_ALARM,
                    AudioManager.AUDIOFOCUS_GAIN_TRANSIENT
                )
            }
        } catch (e: Exception) {
            Log.w(TAG, "requestAudioFocus failed", e)
        }
    }

    private fun abandonAudioFocus() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest?.let { audioManager?.abandonAudioFocusRequest(it) }
            } else {
                @Suppress("DEPRECATION")
                audioManager?.abandonAudioFocus(null)
            }
        } catch (ignored: Exception) {
        }
        focusRequest = null
    }

    private fun playAdhan(prayerKey: String, isTest: Boolean) {
        stopPlayback()
        try {
            val prefs = PrayerPrefs(this)
            // أذان الفجر المخصص يتضمن «الصلاة خير من النوم» (ملف أذان المدينة)
            val useFajrSpecial = !isTest && prayerKey == Prayers.FAJR && prefs.fajrCustomAdhanEnabled
            val rawId = if (useFajrSpecial) {
                R.raw.adhan_madinah
            } else {
                when (prefs.adhanVoice) {
                    "makkah" -> R.raw.adhan_makkah
                    "madinah" -> R.raw.adhan_madinah
                    else -> R.raw.adhan_rifaat
                }
            }
            val afd = resources.openRawResourceFd(rawId)
                ?: run { Log.e(TAG, "adhan raw resource missing"); cleanupAndStop(); return }

            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()

            requestAudioFocus(attrs)

            player = MediaPlayer().apply {
                setAudioAttributes(attrs)
                setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
                afd.close()
                setOnCompletionListener {
                    Log.i(TAG, "adhan finished")
                    cleanupAndStop()
                }
                setOnErrorListener { _, what, extra ->
                    Log.e(TAG, "MediaPlayer error what=$what extra=$extra")
                    cleanupAndStop()
                    true
                }
                prepare()
                start()
            }
            playbackStartedAt = System.currentTimeMillis()
            isPlaying = true
            registerVolumeReceiver()
            Log.i(TAG, "adhan playing successfully (fajrSpecial=$useFajrSpecial)")
        } catch (e: Exception) {
            Log.e(TAG, "failed to play adhan", e)
            cleanupAndStop()
        }
    }

    private fun stopPlayback() {
        isPlaying = false
        try {
            if (player?.isPlaying == true) player?.stop()
        } catch (ignored: Exception) {
        }
        try {
            player?.release()
        } catch (ignored: Exception) {
        }
        player = null
        abandonAudioFocus()
    }

    private fun cleanupAndStop() {
        isPlaying = false
        unregisterVolumeReceiver()
        stopPlayback()
        releaseWakeLock()
        try {
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        } catch (ignored: Exception) {
        }
        NotificationHelper.cancel(this)
        notifyFinished()
        stopSelf()
    }

    private fun notifyFinished() {
        isPlaying = false
        try {
            sendBroadcast(Intent(ACTION_ADHAN_FINISHED).setPackage(packageName))
        } catch (ignored: Exception) {
        }
    }

    override fun onDestroy() {
        isPlaying = false
        unregisterVolumeReceiver()
        stopPlayback()
        releaseWakeLock()
        notifyFinished()
        super.onDestroy()
    }

    companion object {
        private const val TAG = "AdhanService"
        const val ACTION_START = "com.abdelkader.sadaqajariya.ACTION_START_ADHAN"
        const val ACTION_STOP = "com.abdelkader.sadaqajariya.ACTION_STOP_ADHAN"
        const val ACTION_ADHAN_FINISHED = "com.abdelkader.sadaqajariya.ACTION_ADHAN_FINISHED"
        const val EXTRA_PRAYER_KEY = "prayer_key"
        const val EXTRA_PRAYER_NAME = "prayer_name"
        const val EXTRA_IS_TEST = "is_test"

        @Volatile
        var isPlaying: Boolean = false
            private set

        fun start(context: Context, prayerName: String, isTest: Boolean, prayerKey: String = "") {
            val intent = Intent(context, AdhanService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_PRAYER_KEY, prayerKey)
                putExtra(EXTRA_PRAYER_NAME, prayerName)
                putExtra(EXTRA_IS_TEST, isTest)
            }
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            } catch (e: Exception) {
                Log.e(TAG, "startForegroundService failed, showing notification fallback", e)
                NotificationHelper.showPrayerNotification(context, prayerName, isTest)
            }
        }

        fun stop(context: Context) {
            try {
                context.stopService(Intent(context, AdhanService::class.java))
            } catch (ignored: Exception) {
            }
            NotificationHelper.cancel(context)
        }
    }
}
