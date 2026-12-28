package com.abdelkader.sadaqajariya

import android.Manifest
import android.app.AlarmManager
import android.app.AlertDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.KeyEvent
import android.view.View
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.JsPromptResult
import android.webkit.JsResult
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * WebView wrapper لتطبيق الويب — ملفاته في app/src/main/assets/www/
 * وتُفتح من file:///android_asset/www/ ليعمل أوفلاين بالكامل.
 *
 * تحسينات v4.0:
 * - AndroidBridge لمزامنة الوضع الليلي مع شريط الحالة، وفتح الإعدادات الأصلية، والمشاركة الأصلية.
 * - تقديم ملفات الأذان من res/raw مباشرة للـ WebView بدون تكرار حجم الملفات في الـ APK.
 * - دعم نوافذ confirm() و prompt() بالعربية.
 */
class MainActivity : ComponentActivity() {

    private lateinit var webView: WebView
    private var lastBackPress: Long = 0
    private var pendingGeoOrigin: String? = null
    private var pendingGeoCallback: GeolocationPermissions.Callback? = null

    private inner class AndroidBridge {
        @JavascriptInterface
        fun openSettings() {
            runOnUiThread {
                startActivity(Intent(this@MainActivity, SettingsActivity::class.java))
            }
        }

        @JavascriptInterface
        fun setTheme(isDark: Boolean) {
            runOnUiThread {
                applySystemBarTheme(isDark)
            }
        }

        @JavascriptInterface
        fun shareText(title: String, text: String) {
            runOnUiThread {
                try {
                    val sendIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, title)
                        putExtra(Intent.EXTRA_TEXT, text)
                    }
                    startActivity(Intent.createChooser(sendIntent, title))
                } catch (ignored: Exception) {
                }
            }
        }
    }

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

        findViewById<View>(R.id.settings_button).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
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
        PrayerScheduler.scheduleAllAsync(this)
        UpdateChecker.checkAsync(this)
    }

    private fun applySystemBarTheme(isDark: Boolean) {
        val bgColor = if (isDark) Color.parseColor("#0F1629") else Color.parseColor("#FAF4E8")
        findViewById<View>(R.id.root_layout)?.setBackgroundColor(bgColor)
        try {
            @Suppress("DEPRECATION")
            window.statusBarColor = bgColor
            @Suppress("DEPRECATION")
            window.navigationBarColor = bgColor
            val controller = WindowInsetsControllerCompat(window, window.decorView)
            controller.isAppearanceLightStatusBars = !isDark
            controller.isAppearanceLightNavigationBars = !isDark
        } catch (ignored: Exception) {
        }
    }

    private fun applyWindowInsets() {
        val root = findViewById<View>(R.id.root_layout)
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
        webView.setBackgroundColor(Color.TRANSPARENT)
        webView.overScrollMode = View.OVER_SCROLL_NEVER
        webView.isVerticalScrollBarEnabled = false
        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            @Suppress("DEPRECATION")
            allowFileAccessFromFileURLs = true
            @Suppress("DEPRECATION")
            allowUniversalAccessFromFileURLs = true
            mediaPlaybackRequiresUserGesture = false
            setGeolocationEnabled(true)
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                val url = request.url.toString()
                // تقديم ملفات الأذان من res/raw مباشرة دون تكرارها في assets/www
                val rawId = when {
                    url.endsWith("/assets/audio/adhan-rifaat.mp3") -> R.raw.adhan_rifaat
                    url.endsWith("/assets/audio/adhan-makkah.mp3") -> R.raw.adhan_makkah
                    url.endsWith("/assets/audio/adhan-madinah.mp3") -> R.raw.adhan_madinah
                    else -> null
                }
                if (rawId != null) {
                    return try {
                        WebResourceResponse("audio/mpeg", null, resources.openRawResource(rawId))
                    } catch (e: Exception) {
                        null
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun shouldOverrideUrlLoading(
                view: WebView,
                request: WebResourceRequest
            ): Boolean {
                val url = request.url.toString()
                return if (url.startsWith("file:///android_asset/")) {
                    false
                } else if (url.startsWith("http://") || url.startsWith("https://")) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                    true
                } else {
                    false
                }
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onJsConfirm(
                view: WebView?,
                url: String?,
                message: String?,
                result: JsResult?
            ): Boolean {
                AlertDialog.Builder(this@MainActivity)
                    .setMessage(message)
                    .setPositiveButton("نعم") { _, _ -> result?.confirm() }
                    .setNegativeButton("إلغاء") { _, _ -> result?.cancel() }
                    .setOnCancelListener { result?.cancel() }
                    .show()
                return true
            }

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
        } catch (ignored: Exception) {
        }
    }

    companion object {
        const val EXTRA_OPEN_AZKAR = "open_azkar"

        @Volatile
        var isForeground: Boolean = false

        private const val REQUEST_NOTIFICATIONS = 1
        private const val REQUEST_LOCATION = 2
    }
}
