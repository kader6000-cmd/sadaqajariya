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
    }
}
