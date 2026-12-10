package com.abdelkader.sadaqajariya

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.app.AlertDialog
import android.app.TimePickerDialog
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.net.Uri
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.View
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.Spinner
import android.widget.Switch
import android.widget.TextView
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Locale

/**
 * شاشة إعدادات أصلية (native) للمنبّهات — منفصلة تماماً عن الويب:
 * - مفتاح رئيسي + مفتاح لكل صلاة
 * - اختيار المدينة (نفس 10 مدن الويب) — هي اللي بتتحدد عليها مواقيت المنبّهات
 * - حالة إذن المنبّه الدقيق + إذن الإشعارات مع أزرار المنح
 * - زر «جرّب الأذان» + زر «إيقاف الأذان»
 * - عرض الصلاة الجاية من آخر مواقيت تم جلبها
 *
 * أي تغيير هنا بيتحفظ فوراً وبيعيد جدولة كل المنبّهات.
 */
class SettingsActivity : ComponentActivity() {

    private lateinit var prefs: PrayerPrefs
    private var initializing = true

    private lateinit var switchMaster: Switch
    private lateinit var switchFajr: Switch
    private lateinit var switchDhuhr: Switch
    private lateinit var switchAsr: Switch
    private lateinit var switchMaghrib: Switch
    private lateinit var switchIsha: Switch
    private lateinit var citySpinner: Spinner
    private lateinit var autoLocationStatus: TextView
    private lateinit var btnAutoLocation: Button
    private var pendingAutoLocation = false
    private var citySpinnerFirstCallback = true
    private lateinit var exactAlarmStatus: TextView
    private lateinit var btnExactAlarm: Button
    private lateinit var notifStatus: TextView
    private lateinit var btnNotif: Button
    private lateinit var locationStatus: TextView
    private lateinit var btnLocation: Button
    private lateinit var fullscreenStatus: TextView
    private lateinit var btnFullscreen: Button
    private lateinit var nextPrayerText: TextView
    private lateinit var preAdhanSpinner: Spinner
    private lateinit var adhanVoiceSpinner: Spinner
    private lateinit var switchAzkarMorning: Switch
    private lateinit var switchAzkarEvening: Switch
    private lateinit var switchPeriodicAzkar: Switch
    private lateinit var switchFajrCustom: Switch
    private lateinit var periodicIntervalSpinner: Spinner
    private lateinit var switchQuietHours: Switch
    private lateinit var btnQuietStart: Button
    private lateinit var btnQuietEnd: Button
    private lateinit var switchAutoDnd: Switch
    private lateinit var dndStatus: TextView
    private lateinit var btnDndPerm: Button
    private lateinit var batteryStatus: TextView
    private lateinit var btnBatteryOpt: Button
    private lateinit var btnAzkarMorningTime: Button
    private lateinit var btnAzkarEveningTime: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_settings)
        applyWindowInsets()
        prefs = PrayerPrefs(this)

        switchMaster = findViewById(R.id.switch_master)
        switchFajr = findViewById(R.id.switch_fajr)
        switchDhuhr = findViewById(R.id.switch_dhuhr)
        switchAsr = findViewById(R.id.switch_asr)
        switchMaghrib = findViewById(R.id.switch_maghrib)
        switchIsha = findViewById(R.id.switch_isha)
        citySpinner = findViewById(R.id.city_spinner)
        autoLocationStatus = findViewById(R.id.auto_location_status)
        btnAutoLocation = findViewById(R.id.btn_auto_location)
        exactAlarmStatus = findViewById(R.id.exact_alarm_status)
        btnExactAlarm = findViewById(R.id.btn_exact_alarm)
        notifStatus = findViewById(R.id.notif_status)
        btnNotif = findViewById(R.id.btn_notif)
        locationStatus = findViewById(R.id.location_status)
        btnLocation = findViewById(R.id.btn_location)
        fullscreenStatus = findViewById(R.id.fullscreen_status)
        btnFullscreen = findViewById(R.id.btn_fullscreen)
        nextPrayerText = findViewById(R.id.next_prayer_text)
        preAdhanSpinner = findViewById(R.id.pre_adhan_spinner)
        adhanVoiceSpinner = findViewById(R.id.adhan_voice_spinner)
        switchAzkarMorning = findViewById(R.id.switch_azkar_morning)
        switchAzkarEvening = findViewById(R.id.switch_azkar_evening)
        switchPeriodicAzkar = findViewById(R.id.switch_periodic_azkar)
        switchFajrCustom = findViewById(R.id.switch_fajr_custom)
        periodicIntervalSpinner = findViewById(R.id.periodic_interval_spinner)
        switchQuietHours = findViewById(R.id.switch_quiet_hours)
        btnQuietStart = findViewById(R.id.btn_quiet_start)
        btnQuietEnd = findViewById(R.id.btn_quiet_end)
        switchAutoDnd = findViewById(R.id.switch_auto_dnd)
        dndStatus = findViewById(R.id.dnd_status)
        btnDndPerm = findViewById(R.id.btn_dnd_perm)
        batteryStatus = findViewById(R.id.battery_status)
        btnBatteryOpt = findViewById(R.id.btn_battery_opt)
        btnAzkarMorningTime = findViewById(R.id.btn_azkar_morning_time)
        btnAzkarEveningTime = findViewById(R.id.btn_azkar_evening_time)

        // --- الحالات المحفوظة ---
        switchMaster.isChecked = prefs.masterEnabled
        switchFajr.isChecked = prefs.isPrayerEnabled(Prayers.FAJR)
        switchDhuhr.isChecked = prefs.isPrayerEnabled(Prayers.DHUHR)
        switchAsr.isChecked = prefs.isPrayerEnabled(Prayers.ASR)
        switchMaghrib.isChecked = prefs.isPrayerEnabled(Prayers.MAGHRIB)
        switchIsha.isChecked = prefs.isPrayerEnabled(Prayers.ISHA)

        citySpinner.adapter = ArrayAdapter(
            this,
            R.layout.spinner_item,
            Cities.NAMES
        )
        (citySpinner.adapter as ArrayAdapter<*>).setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        citySpinner.setSelection(prefs.cityIndex)

        preAdhanSpinner.adapter = ArrayAdapter(
            this,
            R.layout.spinner_item,
            PRE_ADHAN_LABELS
        )
        (preAdhanSpinner.adapter as ArrayAdapter<*>).setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        preAdhanSpinner.setSelection(
            PRE_ADHAN_VALUES.indexOf(prefs.preAdhanMinutes).coerceAtLeast(0)
        )

        adhanVoiceSpinner.adapter = ArrayAdapter(
            this,
            R.layout.spinner_item,
            ADHAN_VOICE_LABELS
        )
        (adhanVoiceSpinner.adapter as ArrayAdapter<*>).setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        adhanVoiceSpinner.setSelection(
            ADHAN_VOICE_IDS.indexOf(prefs.adhanVoice).coerceAtLeast(0)
        )

        switchAzkarMorning.isChecked = prefs.azkarMorningEnabled
        switchAzkarEvening.isChecked = prefs.azkarEveningEnabled
        switchPeriodicAzkar.isChecked = prefs.periodicAzkarEnabled
        switchFajrCustom.isChecked = prefs.fajrCustomAdhanEnabled
        switchQuietHours.isChecked = prefs.quietHoursEnabled
        switchAutoDnd.isChecked = prefs.autoDndEnabled

        periodicIntervalSpinner.adapter = ArrayAdapter(
            this,
            R.layout.spinner_item,
            PERIODIC_INTERVAL_LABELS
        )
        (periodicIntervalSpinner.adapter as ArrayAdapter<*>).setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        periodicIntervalSpinner.setSelection(
            PERIODIC_INTERVAL_VALUES.indexOf(prefs.periodicAzkarIntervalMinutes).coerceAtLeast(0)
        )
        refreshQuietTimeButtons()
        refreshAzkarTimeButtons()

        // --- المستمعين ---
        switchMaster.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.masterEnabled = checked
            applyAndReschedule()
        }
        bindPrayerSwitch(switchFajr, Prayers.FAJR)
        bindPrayerSwitch(switchDhuhr, Prayers.DHUHR)
        bindPrayerSwitch(switchAsr, Prayers.ASR)
        bindPrayerSwitch(switchMaghrib, Prayers.MAGHRIB)
        bindPrayerSwitch(switchIsha, Prayers.ISHA)

        citySpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>, view: View?, pos: Int, id: Long) {
                if (initializing) return
                // أول نداء تلقائي من الـ Spinner بعد فتح الشاشة مش اختيار من المستخدم،
                // ومش لازم يلغي وضع GPS.
                if (citySpinnerFirstCallback) {
                    citySpinnerFirstCallback = false
                    if (pos == prefs.cityIndex) return
                }
                prefs.cityIndex = pos
                prefs.locationMode = PrayerPrefs.MODE_MANUAL
                refreshAutoLocationStatus()
                applyAndReschedule()
            }

            override fun onNothingSelected(parent: AdapterView<*>) {}
        }

        preAdhanSpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>, view: View?, pos: Int, id: Long) {
                if (initializing) return
                prefs.preAdhanMinutes = PRE_ADHAN_VALUES[pos]
                applyAndReschedule()
            }

            override fun onNothingSelected(parent: AdapterView<*>) {}
        }

        adhanVoiceSpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>, view: View?, pos: Int, id: Long) {
                if (initializing) return
                prefs.adhanVoice = ADHAN_VOICE_IDS[pos]
                Toast.makeText(this@SettingsActivity, R.string.settings_saved, Toast.LENGTH_SHORT).show()
            }

            override fun onNothingSelected(parent: AdapterView<*>) {}
        }

        switchAzkarMorning.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.azkarMorningEnabled = checked
            applyAndReschedule()
        }
        switchAzkarEvening.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.azkarEveningEnabled = checked
            applyAndReschedule()
        }
        switchPeriodicAzkar.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.periodicAzkarEnabled = checked
            applyAndReschedule()
        }
        switchFajrCustom.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.fajrCustomAdhanEnabled = checked
            Toast.makeText(this, R.string.settings_saved, Toast.LENGTH_SHORT).show()
        }
        periodicIntervalSpinner.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>, view: View?, pos: Int, id: Long) {
                if (initializing) return
                prefs.periodicAzkarIntervalMinutes = PERIODIC_INTERVAL_VALUES[pos]
                applyAndReschedule()
            }
            override fun onNothingSelected(parent: AdapterView<*>) {}
        }
        switchQuietHours.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.quietHoursEnabled = checked
            Toast.makeText(this, R.string.settings_saved, Toast.LENGTH_SHORT).show()
        }
        btnQuietStart.setOnClickListener { pickQuietTime(isStart = true) }
        btnQuietEnd.setOnClickListener { pickQuietTime(isStart = false) }
        switchAutoDnd.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.autoDndEnabled = checked
            Toast.makeText(this, R.string.settings_saved, Toast.LENGTH_SHORT).show()
            if (checked) {
                val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (!nm.isNotificationPolicyAccessGranted) {
                    startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
                }
            }
        }
        btnDndPerm.setOnClickListener {
            startActivity(Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS))
        }
        btnBatteryOpt.setOnClickListener {
            try {
                startActivity(
                    Intent(
                        Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:$packageName")
                    )
                )
            } catch (e: Exception) {
                startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            }
        }

        btnAzkarMorningTime.setOnClickListener {
            pickAzkarTime(isMorning = true)
        }
        btnAzkarEveningTime.setOnClickListener {
            pickAzkarTime(isMorning = false)
        }

        btnExactAlarm.setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                startActivity(Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM))
            }
        }

        btnNotif.setOnClickListener {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    REQUEST_NOTIFICATIONS
                )
            }
        }

        btnAutoLocation.setOnClickListener {
            if (LocationHelper.hasPermission(this)) {
                detectAutoLocation()
            } else {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION
                    ),
                    REQUEST_AUTO_LOCATION
                )
            }
        }

        btnLocation.setOnClickListener {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                ),
                REQUEST_LOCATION
            )
        }

        btnFullscreen.setOnClickListener {
            openFullscreenPermissionSettings()
        }

        findViewById<Button>(R.id.btn_test_adhan).setOnClickListener {
            AdhanService.start(this, Prayers.arabicName(Prayers.FAJR), isTest = true)
        }
        findViewById<Button>(R.id.btn_stop_adhan).setOnClickListener {
            AdhanService.stop(this)
        }

        initializing = false
        refreshAutoLocationStatus()
        refreshStatuses()
        refreshExtraPermissions()
        refreshNextPrayer()
    }

    override fun onResume() {
        super.onResume()
        if (pendingAutoLocation) {
            pendingAutoLocation = false
            if (LocationHelper.isLocationServicesEnabled(this) &&
                LocationHelper.hasPermission(this)
            ) {
                detectAutoLocation()
            }
        }
        refreshAutoLocationStatus()
        refreshStatuses()
        refreshExtraPermissions()
        refreshNextPrayer()
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_NOTIFICATIONS || requestCode == REQUEST_LOCATION) {
            refreshStatuses()
        }
        if (requestCode == REQUEST_AUTO_LOCATION) {
            refreshStatuses()
            if (grantResults.any { it == PackageManager.PERMISSION_GRANTED }) {
                detectAutoLocation()
            } else {
                Toast.makeText(this, R.string.auto_location_failed, Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun showLocationOffDialog() {
        pendingAutoLocation = true
        AlertDialog.Builder(this)
            .setTitle(R.string.location_off_title)
            .setMessage(R.string.location_off_message)
            .setPositiveButton(R.string.location_off_open_settings) { _, _ ->
                try {
                    startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
                } catch (e: Exception) {
                    pendingAutoLocation = false
                    Toast.makeText(this, R.string.auto_location_failed, Toast.LENGTH_LONG).show()
                }
            }
            .setNegativeButton(R.string.location_off_cancel) { _, _ ->
                pendingAutoLocation = false
            }
            .setOnCancelListener { pendingAutoLocation = false }
            .show()
    }

    private fun detectAutoLocation() {
        if (!LocationHelper.isLocationServicesEnabled(this)) {
            showLocationOffDialog()
            return
        }
        btnAutoLocation.isEnabled = false
        autoLocationStatus.setText(R.string.auto_location_detecting)
        LocationHelper.detectAndSave(this) { cityName ->
            btnAutoLocation.isEnabled = true
            if (cityName != null) {
                Toast.makeText(
                    this, getString(R.string.auto_location_success, cityName), Toast.LENGTH_LONG
                ).show()
            } else if (!LocationHelper.isLocationServicesEnabled(this)) {
                showLocationOffDialog()
            } else {
                Toast.makeText(this, R.string.auto_location_failed, Toast.LENGTH_LONG).show()
            }
            refreshAutoLocationStatus()
            refreshNextPrayer()
        }
    }

    private fun refreshAutoLocationStatus() {
        if (!::autoLocationStatus.isInitialized) return
        autoLocationStatus.text = if (prefs.isAutoLocation) {
            getString(R.string.auto_location_status_auto, prefs.effectiveLocationName)
        } else {
            getString(R.string.auto_location_status_manual, prefs.city.name)
        }
    }

    private fun openFullscreenPermissionSettings() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            try {
                startActivity(
                    Intent(
                        Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                        Uri.parse("package:$packageName")
                    )
                )
                return
            } catch (e: Exception) {
                // بعض الشركات بتغيّر الشاشة — نرجع لصفحة التطبيق في الإعدادات.
            }
        }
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

    private fun applyWindowInsets() {
        val root = findViewById<View>(R.id.settings_root)
        val basePadding = (20 * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or
                    WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(
                basePadding + bars.left,
                basePadding + bars.top,
                basePadding + bars.right,
                basePadding + bars.bottom
            )
            WindowInsetsCompat.CONSUMED
        }
        ViewCompat.requestApplyInsets(root)
    }

    private fun bindPrayerSwitch(switch: Switch, prayerKey: String) {
        switch.setOnCheckedChangeListener { _, checked ->
            if (initializing) return@setOnCheckedChangeListener
            prefs.setPrayerEnabled(prayerKey, checked)
            applyAndReschedule()
        }
    }

    private fun refreshQuietTimeButtons() {
        btnQuietStart.text = getString(
            R.string.quiet_start_fmt,
            PrayerScheduler.formatMinutes12h(prefs.quietStartMinutes)
        )
        btnQuietEnd.text = getString(
            R.string.quiet_end_fmt,
            PrayerScheduler.formatMinutes12h(prefs.quietEndMinutes)
        )
    }

    private fun pickQuietTime(isStart: Boolean) {
        val current = if (isStart) prefs.quietStartMinutes else prefs.quietEndMinutes
        TimePickerDialog(
            this,
            { _, hour, minute ->
                if (isStart) prefs.quietStartMinutes = hour * 60 + minute
                else prefs.quietEndMinutes = hour * 60 + minute
                refreshQuietTimeButtons()
                Toast.makeText(this, R.string.settings_saved, Toast.LENGTH_SHORT).show()
            },
            current / 60,
            current % 60,
            false
        ).show()
    }

    private fun refreshAzkarTimeButtons() {
        btnAzkarMorningTime.text = getString(
            R.string.azkar_morning_time_fmt,
            PrayerScheduler.formatMinutes12h(prefs.azkarMorningMinutes)
        )
        btnAzkarEveningTime.text = getString(
            R.string.azkar_evening_time_fmt,
            PrayerScheduler.formatMinutes12h(prefs.azkarEveningMinutes)
        )
    }

    private fun pickAzkarTime(isMorning: Boolean) {
        val current = if (isMorning) prefs.azkarMorningMinutes else prefs.azkarEveningMinutes
        TimePickerDialog(
            this,
            { _, hour, minute ->
                if (isMorning) {
                    prefs.azkarMorningMinutes = hour * 60 + minute
                } else {
                    prefs.azkarEveningMinutes = hour * 60 + minute
                }
                refreshAzkarTimeButtons()
                applyAndReschedule()
            },
            current / 60,
            current % 60,
            false
        ).show()
    }

    private fun applyAndReschedule() {
        PrayerScheduler.scheduleAllAsync(this)
        refreshNextPrayer()
        Toast.makeText(this, R.string.settings_saved, Toast.LENGTH_SHORT).show()
    }

    private fun refreshStatuses() {
        // المنبّه الدقيق (Android 12+)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
            exactAlarmStatus.setText(R.string.exact_alarm_old_android)
            btnExactAlarm.visibility = View.GONE
        } else {
            val am = getSystemService(Context.ALARM_SERVICE) as AlarmManager
            if (am.canScheduleExactAlarms()) {
                exactAlarmStatus.setText(R.string.exact_alarm_granted)
                btnExactAlarm.visibility = View.GONE
            } else {
                exactAlarmStatus.setText(R.string.exact_alarm_missing)
                btnExactAlarm.visibility = View.VISIBLE
            }
        }

        // الإشعارات (Android 13+)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            notifStatus.setText(R.string.notif_old_android)
            btnNotif.visibility = View.GONE
        } else {
            val granted = ContextCompat.checkSelfPermission(
                this, Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) {
                notifStatus.setText(R.string.notif_granted)
                btnNotif.visibility = View.GONE
            } else {
                notifStatus.setText(R.string.notif_missing)
                btnNotif.visibility = View.VISIBLE
            }
        }

        // الموقع (GPS للقبلة والمواقيت داخل الويب)
        val locationGranted =
            ContextCompat.checkSelfPermission(
                this, Manifest.permission.ACCESS_FINE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(
                this, Manifest.permission.ACCESS_COARSE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED
        if (locationGranted) {
            locationStatus.setText(R.string.location_granted)
            btnLocation.visibility = View.GONE
        } else {
            locationStatus.setText(R.string.location_missing)
            btnLocation.visibility = View.VISIBLE
        }

        // شاشة الأذان الكاملة فوق القفل (Android 14+ يحتاج منح يدوي)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            fullscreenStatus.setText(R.string.fullscreen_old_android)
            btnFullscreen.visibility = View.GONE
        } else {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.canUseFullScreenIntent()) {
                fullscreenStatus.setText(R.string.fullscreen_granted)
                btnFullscreen.visibility = View.GONE
            } else {
                fullscreenStatus.setText(R.string.fullscreen_missing)
                btnFullscreen.visibility = View.VISIBLE
            }
        }
    }

    private fun refreshExtraPermissions() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.isNotificationPolicyAccessGranted) {
            dndStatus.setText(R.string.dnd_granted)
            btnDndPerm.visibility = View.GONE
        } else {
            dndStatus.setText(R.string.dnd_missing)
            btnDndPerm.visibility = View.VISIBLE
        }

        val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
        if (pm.isIgnoringBatteryOptimizations(packageName)) {
            batteryStatus.setText(R.string.battery_granted)
            btnBatteryOpt.visibility = View.GONE
        } else {
            batteryStatus.setText(R.string.battery_missing)
            btnBatteryOpt.visibility = View.VISIBLE
        }
    }

    /** الصلاة الجاية من آخر مواقيت اتجلبت (اليوم أو بكرة). */
    private fun refreshNextPrayer() {
        val json = prefs.lastTimingsJson
        if (json.isNullOrBlank()) {
            nextPrayerText.setText(R.string.next_prayer_none)
            return
        }
        try {
            val root = JSONObject(json)
            val now = Calendar.getInstance()
            val dayFmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            for (dayOffset in 0..1) {
                val day = (now.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, dayOffset) }
                val timings = root.optJSONObject(dayFmt.format(day.time)) ?: continue
                for (prayerKey in Prayers.ALL) {
                    if (!prefs.isPrayerEnabled(prayerKey)) continue
                    val hhmm = timings.optString(prayerKey, "") // "HH:mm"
                    val parts = hhmm.split(":")
                    if (parts.size < 2) continue
                    val t = (day.clone() as Calendar).apply {
                        set(Calendar.HOUR_OF_DAY, parts[0].toInt())
                        set(Calendar.MINUTE, parts[1].toInt())
                        set(Calendar.SECOND, 0)
                        set(Calendar.MILLISECOND, 0)
                    }
                    if (t.timeInMillis > System.currentTimeMillis()) {
                        val label = Prayers.arabicName(prayerKey) +
                            if (dayOffset == 1) " (غداً)" else ""
                        nextPrayerText.text = getString(
                            R.string.next_prayer_fmt, label, PrayerScheduler.format12h(hhmm)
                        )
                        return
                    }
                }
            }
            nextPrayerText.setText(R.string.next_prayer_none)
        } catch (e: Exception) {
            nextPrayerText.setText(R.string.next_prayer_none)
        }
    }

    companion object {
        private const val REQUEST_NOTIFICATIONS = 2
        private const val REQUEST_LOCATION = 3
        private const val REQUEST_AUTO_LOCATION = 4
        private val PRE_ADHAN_VALUES = listOf(0, 5, 10, 15)
        private val PRE_ADHAN_LABELS = listOf(
            "بدون تنبيه قبلي",
            "قبل الأذان بـ 5 دقائق",
            "قبل الأذان بـ 10 دقائق",
            "قبل الأذان بـ 15 دقيقة"
        )
        private val PERIODIC_INTERVAL_VALUES = listOf(5, 15, 30, 60)
        private val PERIODIC_INTERVAL_LABELS = listOf(
            "كل 5 دقائق",
            "كل 15 دقيقة",
            "كل 30 دقيقة",
            "كل 60 دقيقة"
        )
        private val ADHAN_VOICE_IDS = listOf("rifaat", "makkah", "madinah")
        private val ADHAN_VOICE_LABELS = listOf(
            "الشيخ محمد رفعت — القاهرة",
            "أذان مكة المكرمة — علي أحمد ملا",
            "أذان المدينة المنورة — المسجد النبوي"
        )
    }
}
