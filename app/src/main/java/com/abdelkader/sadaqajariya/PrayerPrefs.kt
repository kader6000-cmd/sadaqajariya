package com.abdelkader.sadaqajariya

import android.content.Context
import android.content.SharedPreferences

/**
 * كل إعدادات المنبّهات في SharedPreferences واحدة.
 * لا علاقة لها بـ localStorage بتاع WebView (ملف منفصل تماماً).
 */
class PrayerPrefs(context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("sadaqa_prefs", Context.MODE_PRIVATE)

    var masterEnabled: Boolean
        get() = prefs.getBoolean(KEY_MASTER, true)
        set(value) = prefs.edit().putBoolean(KEY_MASTER, value).apply()

    var cityIndex: Int
        get() = prefs.getInt(KEY_CITY_INDEX, Cities.DEFAULT_INDEX)
        set(value) = prefs.edit().putInt(KEY_CITY_INDEX, value).apply()

    val city: City
        get() = Cities.ALL.getOrElse(cityIndex) { Cities.ALL[Cities.DEFAULT_INDEX] }

    fun isPrayerEnabled(prayerKey: String): Boolean =
        prefs.getBoolean(KEY_PRAYER_PREFIX + prayerKey, true)

    fun setPrayerEnabled(prayerKey: String, enabled: Boolean) {
        prefs.edit().putBoolean(KEY_PRAYER_PREFIX + prayerKey, enabled).apply()
    }

    /** تنبيه قبل الأذان بالدقائق: 0 = بدون، أو 5/10/15. الافتراضي 5. */
    var preAdhanMinutes: Int
        get() = prefs.getInt(KEY_PRE_ADHAN_MINUTES, 5)
        set(value) = prefs.edit().putInt(KEY_PRE_ADHAN_MINUTES, value).apply()

    /** صوت الأذان: rifaat (الافتراضي) / makkah / madinah. */
    var adhanVoice: String
        get() = prefs.getString(KEY_ADHAN_VOICE, "rifaat") ?: "rifaat"
        set(value) = prefs.edit().putString(KEY_ADHAN_VOICE, value).apply()

    /** أذان الفجر المخصص («الصلاة خير من النوم»). */
    var fajrCustomAdhanEnabled: Boolean
        get() = prefs.getBoolean(KEY_FAJR_CUSTOM_ADHAN, false)
        set(value) = prefs.edit().putBoolean(KEY_FAJR_CUSTOM_ADHAN, value).apply()

    var azkarMorningEnabled: Boolean
        get() = prefs.getBoolean(KEY_AZKAR_MORNING_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_AZKAR_MORNING_ENABLED, value).apply()

    var azkarEveningEnabled: Boolean
        get() = prefs.getBoolean(KEY_AZKAR_EVENING_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_AZKAR_EVENING_ENABLED, value).apply()

    /** إشعارات الأذكار الدورية للساعة والهاتف */
    var periodicAzkarEnabled: Boolean
        get() = prefs.getBoolean(KEY_PERIODIC_AZKAR_ENABLED, false)
        set(value) = prefs.edit().putBoolean(KEY_PERIODIC_AZKAR_ENABLED, value).apply()

    /** الفترة بالدقائق: 5 / 15 / 30 / 60 */
    var periodicAzkarIntervalMinutes: Int
        get() = prefs.getInt(KEY_PERIODIC_AZKAR_INTERVAL, 5).coerceIn(5, 60)
        set(value) = prefs.edit().putInt(KEY_PERIODIC_AZKAR_INTERVAL, value).apply()

    var periodicAzkarIndex: Int
        get() = prefs.getInt(KEY_PERIODIC_AZKAR_INDEX, 0)
        set(value) = prefs.edit().putInt(KEY_PERIODIC_AZKAR_INDEX, value).apply()

    /** وضع النوم الهادئ (إيقاف إشعارات الأذكار الدورية ليلاً) */
    var quietHoursEnabled: Boolean
        get() = prefs.getBoolean(KEY_QUIET_HOURS_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_QUIET_HOURS_ENABLED, value).apply()

    var quietStartMinutes: Int
        get() = prefs.getInt(KEY_QUIET_START_MINUTES, 23 * 60)
        set(value) = prefs.edit().putInt(KEY_QUIET_START_MINUTES, value).apply()

    var quietEndMinutes: Int
        get() = prefs.getInt(KEY_QUIET_END_MINUTES, 6 * 60)
        set(value) = prefs.edit().putInt(KEY_QUIET_END_MINUTES, value).apply()

    /** وضع عدم الإزعاج التلقائي وقت الصلاة (بعد الأذان بـ 10 دقائق لمدة 20 دقيقة) */
    var autoDndEnabled: Boolean
        get() = prefs.getBoolean(KEY_AUTO_DND_ENABLED, false)
        set(value) = prefs.edit().putBoolean(KEY_AUTO_DND_ENABLED, value).apply()

    var previousDndFilter: Int
        get() = prefs.getInt(KEY_PREV_DND_FILTER, -1)
        set(value) = prefs.edit().putInt(KEY_PREV_DND_FILTER, value).apply()

    /** وقت تذكير أذكار الصباح بالدقائق من منتصف الليل. الافتراضي 07:00. */
    var azkarMorningMinutes: Int
        get() = prefs.getInt(KEY_AZKAR_MORNING_MINUTES, 7 * 60)
        set(value) = prefs.edit().putInt(KEY_AZKAR_MORNING_MINUTES, value).apply()

    /** وقت تذكير أذكار المساء بالدقائق من منتصف الليل. الافتراضي 17:00. */
    var azkarEveningMinutes: Int
        get() = prefs.getInt(KEY_AZKAR_EVENING_MINUTES, 17 * 60)
        set(value) = prefs.edit().putInt(KEY_AZKAR_EVENING_MINUTES, value).apply()

    /** المدينة التي تخصها آخر مواقيت محفوظة؛ لا نستخدم كاش مدينة أخرى. */
    var lastTimingsCityIndex: Int
        get() = prefs.getInt(KEY_LAST_TIMINGS_CITY, -1)
        set(value) = prefs.edit().putInt(KEY_LAST_TIMINGS_CITY, value).apply()

    /** آخر مواقيت تم جلبها، JSON: {"yyyy-MM-dd": {"fajr":"05:12", ...}, ...} */
    var lastTimingsJson: String?
        get() = prefs.getString(KEY_LAST_TIMINGS, null)
        set(value) = prefs.edit().putString(KEY_LAST_TIMINGS, value).apply()

    /** عشان ما نسألش عن إذن المنبّه الدقيق كل مرة يتفتح التطبيق. */
    var exactAlarmPrompted: Boolean
        get() = prefs.getBoolean(KEY_EXACT_PROMPTED, false)
        set(value) = prefs.edit().putBoolean(KEY_EXACT_PROMPTED, value).apply()

    /** آخر فحص ناجح عن تحديث (epoch ms) — الفحص مرة كل ٢٤ ساعة كحد أقصى. */
    var lastUpdateCheckAt: Long
        get() = prefs.getLong(KEY_LAST_UPDATE_CHECK, 0L)
        set(value) = prefs.edit().putLong(KEY_LAST_UPDATE_CHECK, value).apply()

    /** أحدث نسخة أُخطر بها المستخدم؛ لا نكرر التنبيه لنفس النسخة. */
    var notifiedUpdateVersion: String?
        get() = prefs.getString(KEY_NOTIFIED_UPDATE_VERSION, null)
        set(value) = prefs.edit().putString(KEY_NOTIFIED_UPDATE_VERSION, value).apply()

    companion object {
        private const val KEY_MASTER = "adhan_master_enabled"
        private const val KEY_CITY_INDEX = "city_index"
        private const val KEY_PRAYER_PREFIX = "prayer_enabled_"
        private const val KEY_LAST_TIMINGS = "last_timings_json"
        private const val KEY_EXACT_PROMPTED = "exact_alarm_prompted"
        private const val KEY_PRE_ADHAN_MINUTES = "pre_adhan_minutes"
        private const val KEY_ADHAN_VOICE = "adhan_voice"
        private const val KEY_FAJR_CUSTOM_ADHAN = "fajr_custom_adhan_enabled"
        private const val KEY_AZKAR_MORNING_ENABLED = "azkar_morning_enabled"
        private const val KEY_AZKAR_EVENING_ENABLED = "azkar_evening_enabled"
        private const val KEY_PERIODIC_AZKAR_ENABLED = "periodic_azkar_enabled"
        private const val KEY_PERIODIC_AZKAR_INTERVAL = "periodic_azkar_interval_min"
        private const val KEY_PERIODIC_AZKAR_INDEX = "periodic_azkar_index"
        private const val KEY_QUIET_HOURS_ENABLED = "quiet_hours_enabled"
        private const val KEY_QUIET_START_MINUTES = "quiet_start_minutes"
        private const val KEY_QUIET_END_MINUTES = "quiet_end_minutes"
        private const val KEY_AUTO_DND_ENABLED = "auto_dnd_enabled"
        private const val KEY_PREV_DND_FILTER = "previous_dnd_filter"
        private const val KEY_AZKAR_MORNING_MINUTES = "azkar_morning_minutes"
        private const val KEY_AZKAR_EVENING_MINUTES = "azkar_evening_minutes"
        private const val KEY_LAST_TIMINGS_CITY = "last_timings_city_index"
        private const val KEY_LAST_UPDATE_CHECK = "last_update_check_at"
        private const val KEY_NOTIFIED_UPDATE_VERSION = "notified_update_version"
    }
}
