package com.abdelkader.sadaqajariya

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import androidx.activity.ComponentActivity
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * شاشة أذان بملء الشاشة تظهر فوق شاشة القفل وقت الصلاة
 * (عبر Full-Screen Intent في إشعار AdhanService).
 * - زر كبير «إيقاف الأذان» يوقف الخدمة ويغلق الشاشة.
 * - زر «فتح التطبيق» يفتح التطبيق والأذان يكمل من الإشعار.
 * - الشاشة تغلق وحدها لما الأذان يخلص أو يتوقف من الإشعار
 *   (بث ACTION_ADHAN_FINISHED من الخدمة + فحص احتياطي).
 * لو إذن الشاشة الكاملة مش ممنوح (Android 14+) الإشعار العادي
 * بيشتغل زي ما هو والشاشة دي ما بتظهرش أصلاً.
 */
class AdhanAlarmActivity : ComponentActivity() {

    private val handler = Handler(Looper.getMainLooper())
    private var receiverRegistered = false

    private val finishedReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            finish()
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        showOverLockScreen()
        setContentView(R.layout.activity_adhan_alarm)

        val prayerName = intent.getStringExtra(EXTRA_PRAYER_NAME) ?: ""
        val isTest = intent.getBooleanExtra(EXTRA_IS_TEST, false)

        findViewById<TextView>(R.id.alarm_title).text =
            if (isTest) getString(R.string.adhan_test_title)
            else getString(R.string.adhan_now_fmt, prayerName)
        findViewById<TextView>(R.id.alarm_time).text =
            SimpleDateFormat("h:mm a", Locale("ar")).format(Date())

        findViewById<Button>(R.id.btn_alarm_stop).setOnClickListener {
            AdhanService.stop(applicationContext)
            finish()
        }
        findViewById<Button>(R.id.btn_alarm_open).setOnClickListener {
            startActivity(
                Intent(this, MainActivity::class.java).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                }
            )
            finish()
        }

        val filter = IntentFilter(AdhanService.ACTION_ADHAN_FINISHED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            registerReceiver(finishedReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag")
            registerReceiver(finishedReceiver, filter)
        }
        receiverRegistered = true

        // فحص احتياطي: لو الأذان خلص/اتوقف من غير ما يوصلنا البث،
        // اقفل الشاشة. مهلة أولى عشان الخدمة تلحق تبدأ التشغيل.
        handler.postDelayed({ checkStillPlaying() }, FIRST_CHECK_DELAY_MS)
    }

    private fun checkStillPlaying() {
        if (isFinishing || isDestroyed) return
        if (!AdhanService.isPlaying) {
            finish()
            return
        }
        handler.postDelayed({ checkStillPlaying() }, CHECK_INTERVAL_MS)
    }

    private fun showOverLockScreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
            setShowWhenLocked(true)
            setTurnScreenOn(true)
        } else {
            @Suppress("DEPRECATION")
            window.addFlags(
                WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
                    WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
            )
        }
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP ||
            event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN
        ) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                AdhanService.stop(applicationContext)
                finish()
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        if (receiverRegistered) {
            try {
                unregisterReceiver(finishedReceiver)
            } catch (ignored: Exception) {
            }
            receiverRegistered = false
        }
        super.onDestroy()
    }

    companion object {
        const val EXTRA_PRAYER_NAME = "alarm_prayer_name"
        const val EXTRA_IS_TEST = "alarm_is_test"
        private const val FIRST_CHECK_DELAY_MS = 4_000L
        private const val CHECK_INTERVAL_MS = 2_000L
    }
}
