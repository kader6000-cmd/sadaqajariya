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
import android.webkit.JsPromptResult
import android.widget.EditText
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.view.KeyEvent
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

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
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)
        applyWindowInsets()

        webView = findViewById(R.id.webview)
        setupWebView()
        val azkarKind = intent?.getStringExtra(EXTRA_OPEN_AZKAR)
        val startUrl = if (azkarKind == "morning" || azkarKind == "evening") {
            "file:///android_asset/www/index.html?azkar=$azkarKind"
        } else {
            "file:///android_asset/www/index.html"
        }
        webView.loadUrl(startUrl)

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
        promptFullscreenIfNeeded()
        LocationHelper.maybeRefreshOpportunistic(this)

        // جدولة منبّهات الصلاة (بتجلب مواقيت اليوم + بكرة من Aladhan).
        PrayerScheduler.scheduleAllAsync(this)

        // فحص هادئ عن نسخة أحدث (مرة كل ٢٤ ساعة، فشله صامت).
        UpdateChecker.checkAsync(this)
    }

    /**
     * targetSdk 35 يرسم edge-to-edge؛ من غير الحواف دي المحتوى بيدخل
     * تحت شريط الحالة وأزرار/إيماءات التنقل. نضيف padding للنظام
     * على الجذر، والويب نفسه بيضيف safe-area فوقها عند توفرها.
     */
    private fun applyWindowInsets() {
        val root = findViewById<android.view.View>(R.id.root_layout)
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(root)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        val azkarKind = intent.getStringExtra(EXTRA_OPEN_AZKAR)
        if (azkarKind == "morning" || azkarKind == "evening") {
            webView.evaluateJavascript(
                "window.App && App.openAzkar('$azkarKind')", null
            )
        }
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

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (AdhanService.isPlaying &&
            (event.keyCode == KeyEvent.KEYCODE_VOLUME_UP ||
                event.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN)
        ) {
            if (event.action == KeyEvent.ACTION_DOWN) {
                AdhanService.stop(applicationContext)
            }
            return true
        }
        return super.dispatchKeyEvent(event)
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
            // prompt() الويب (إهداء الثواب) — من غيره بيرجع null في WebView.
            override fun onJsPrompt(
                view: WebView?, url: String?, message: String?,
                defaultValue: String?, result: JsPromptResult?
            ): Boolean {
                val input = EditText(this@MainActivity).apply {
                    setText(defaultValue ?: "")
                    setSelection(text.length)
                }
                AlertDialog.Builder(this@MainActivity)
                    .setMessage(message)
                    .setView(input)
                    .setPositiveButton("حفظ") { _, _ -> result?.confirm(input.text.toString()) }
                    .setNegativeButton("إلغاء") { _, _ -> result?.cancel() }
                    .setOnCancelListener { result?.cancel() }
                    .show()
                return true
            }

            // زرار GPS جوه الويب بيطلب الموقع — المستخدم داس عليه بنفسه.
            // لا يكفي منح WebView؛ لازم إذن موقع أندرويد نفسه أولاً.
            override fun onGeolocationPermissionsShowPrompt(
                origin: String,
                callback: GeolocationPermissions.Callback
            ) {
                if (hasLocationPermission()) {
                    callback.invoke(origin, true, false)
                } else {
                    pendingGeoOrigin = origin
                    pendingGeoCallback = callback
                    ActivityCompat.requestPermissions(
                        this@MainActivity,
                        arrayOf(
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                        ),
                        REQUEST_LOCATION
                    )
                }
            }
        }
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(
                this, Manifest.permission.ACCESS_COARSE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_LOCATION) {
            val granted = grantResults.any { it == PackageManager.PERMISSION_GRANTED }
            val origin = pendingGeoOrigin
            val callback = pendingGeoCallback
            pendingGeoOrigin = null
            pendingGeoCallback = null
            if (origin != null && callback != null) {
                // عند الرفض الويب يعرض رسالة عربية ويرجع للمدينة المختارة.
                callback.invoke(origin, granted, false)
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

    /**
     * Android 14+ بيمنع إذن الشاشة الكاملة افتراضياً لمعظم التطبيقات،
     * فشاشة الأذان ما بتظهرش فوق القفل. ننبّه مرة واحدة لكل نسخة.
     */
    private fun promptFullscreenIfNeeded() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE)
                as android.app.NotificationManager
            if (nm.canUseFullScreenIntent()) return
            val prefs = PrayerPrefs(this)
            val versionCode = try {
                @Suppress("DEPRECATION")
                packageManager.getPackageInfo(packageName, 0).versionCode
            } catch (e: Exception) {
                0
            }
            if (prefs.fullscreenPromptedVersionCode >= versionCode) return
            prefs.fullscreenPromptedVersionCode = versionCode
            AlertDialog.Builder(this)
                .setTitle(R.string.fullscreen_dialog_title)
                .setMessage(R.string.fullscreen_dialog_msg)
                .setPositiveButton(R.string.grant_now) { _, _ ->
                    try {
                        startActivity(
                            Intent(
                                Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                                Uri.parse("package:$packageName")
                            )
                        )
                    } catch (e: Exception) {
                        try {
                            startActivity(
                                Intent(
                                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                    Uri.parse("package:$packageName")
                                )
                            )
                        } catch (ignored: Exception) {
                        }
                    }
                }
                .setNegativeButton(R.string.later, null)
                .show()
        } catch (e: Exception) {
            // التنبيه اختياري — ما نعطّلش فتح التطبيق عشانه.
        }
    }

    companion object {
        const val EXTRA_OPEN_AZKAR = "open_azkar"

        /** true طول ما التطبيق مفتوح قدام المستخدم — عشان ما يشتغلش أذانين فوق بعض. */
        @Volatile
        var isForeground: Boolean = false

        private const val REQUEST_NOTIFICATIONS = 1
        private const val REQUEST_LOCATION = 2
    }
}
