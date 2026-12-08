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

    var azkarMorningEnabled: Boolean
        get() = prefs.getBoolean(KEY_AZKAR_MORNING_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_AZKAR_MORNING_ENABLED, value).apply()

    var azkarEveningEnabled: Boolean
        get() = prefs.getBoolean(KEY_AZKAR_EVENING_ENABLED, true)
        set(value) = prefs.edit().putBoolean(KEY_AZKAR_EVENING_ENABLED, value).apply()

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

    companion object {
        private const val KEY_MASTER = "adhan_master_enabled"
        private const val KEY_CITY_INDEX = "city_index"
        private const val KEY_PRAYER_PREFIX = "prayer_enabled_"
        private const val KEY_LAST_TIMINGS = "last_timings_json"
        private const val KEY_EXACT_PROMPTED = "exact_alarm_prompted"
        private const val KEY_PRE_ADHAN_MINUTES = "pre_adhan_minutes"
        private const val KEY_ADHAN_VOICE = "adhan_voice"
        private const val KEY_AZKAR_MORNING_ENABLED = "azkar_morning_enabled"
        private const val KEY_AZKAR_EVENING_ENABLED = "azkar_evening_enabled"
        private const val KEY_AZKAR_MORNING_MINUTES = "azkar_morning_minutes"
        private const val KEY_AZKAR_EVENING_MINUTES = "azkar_evening_minutes"
        private const val KEY_LAST_TIMINGS_CITY = "last_timings_city_index"
    }
}
