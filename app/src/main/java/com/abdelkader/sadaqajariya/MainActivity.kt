package com.abdelkader.sadaqajariya

import android.app.AlertDialog
import android.Manifest
import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.GeolocationPermissions
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat

/**
 * WebView wrapper لتطبيق الويب — ملفاته متنسخة حرفياً في
 * app/src/main/assets/www/ وبتتفتح من file:///android_asset/www/
 * فكل حاجة بتشتغل أوفلاين (قرآن، أذكار، تسبيح، كتب...).
 *
 * الويب نفسه بيعمل fetch للـ APIs (مواقيت الصلاة Aladhan method 5...)
 * من file:// origin — عشان كده allowUniversalAccessFromFileURLs مفتوح.
 * الروابط الخارجية (دار الإفتاء، sunnah.com، رابط الـ APK...) بتتفتح
 * في المتصفح، مش جوه الـ WebView.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var lastBackPress: Long = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webview)
        setupWebView()
        webView.loadUrl("file:///android_asset/www/index.html")

        findViewById<android.view.View>(R.id.settings_button).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    // WebView history خلصت: ضغطتين للخروج (زي باقي تطبيقاته).
                    val now = System.currentTimeMillis()
                    if (now - lastBackPress < 2000) {
                        finish()
                    } else {
                        lastBackPress = now
                        Toast.makeText(
                            this@MainActivity,
                            R.string.press_again_to_exit,
                            Toast.LENGTH_SHORT
                        ).show()
                    }
                }
            }
        })

        requestNotificationPermissionIfNeeded()
        promptExactAlarmIfNeeded()

        // جدولة منبّهات الصلاة (بتجلب مواقيت اليوم + بكرة من Aladhan).
        PrayerScheduler.scheduleAllAsync(this)
    }

    override fun onResume() {
        super.onResume()
        isForeground = true
        webView.onResume()
    }

    override fun onPause() {
        isForeground = false
        webView.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun setupWebView() {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            // الويب بيعمل fetch لـ https APIs من file:// origin.
            allowFileAccessFromFileURLs = true
            allowUniversalAccessFromFileURLs = true
            // الأذان جوه الويب بيشتغل لوحده لما وقت الصلاة ييجي.
            mediaPlaybackRequiresUserGesture = false
            setGeolocationEnabled(true)
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url.toString()
                return if (url.startsWith("file:///android_asset/")) {
                    false // ملفات التطبيق نفسه: افتحها جوه الـ WebView
                } else if (url.startsWith("http://") || url.startsWith("https://")) {
                    // روابط خارجية (دار الإفتاء، sunnah.com، تحميل الـ APK...):
                    // افتحها في المتصفح.
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    true
                } else {
                    false
                }
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            // زرار GPS جوه الويب بيطلب الموقع — المستخدم داس عليه بنفسه.
            override fun onGeolocationPermissionsShowPrompt(
                origin: String,
                callback: GeolocationPermissions.Callback
            ) {
                callback.invoke(origin, true, false)
            }
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQUEST_NOTIFICATIONS
                )
            }
        }
    }

    /** أول مرة بس: نطلب إذن المنبّه الدقيق (Android 12+) عشان الأذان يرن في وقته. */
    private fun promptExactAlarmIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val alarmManager = getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val prefs = PrayerPrefs(this)
        if (!alarmManager.canScheduleExactAlarms() && !prefs.exactAlarmPrompted) {
            prefs.exactAlarmPrompted = true
            AlertDialog.Builder(this)
                .setTitle(R.string.exact_alarm_dialog_title)
                .setMessage(R.string.exact_alarm_dialog_msg)
                .setPositiveButton(R.string.grant_now) { _, _ ->
                    startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM))
                }
                .setNegativeButton(R.string.later, null)
                .show()
        }
    }

    companion object {
        /** true طول ما التطبيق مفتوح قدام المستخدم — عشان ما يشتغلش أذانين فوق بعض. */
        @Volatile
        var isForeground: Boolean = false

        private const val REQUEST_NOTIFICATIONS = 1
    }
}
