package com.abdelkader.sadaqajariya

/** مفاتيح الصلوات الخمس — نفس الترتيب اللي بيرجّعه Aladhan API. */
object Prayers {
    const val FAJR = "fajr"
    const val DHUHR = "dhuhr"
    const val ASR = "asr"
    const val MAGHRIB = "maghrib"
    const val ISHA = "isha"
    const val SUNRISE = "sunrise"

    val ALL: List<String> = listOf(FAJR, DHUHR, ASR, MAGHRIB, ISHA)

    /** ترتيب العرض في الويدجت (يشمل الشروق، بلا منبّه أذان). */
    val DISPLAY_ALL: List<String> = listOf(FAJR, SUNRISE, DHUHR, ASR, MAGHRIB, ISHA)

    /** أسماء مفاتيح Aladhan API كما ترجع فعلياً (أول حرف كبير). */
    fun apiName(prayerKey: String): String = when (prayerKey) {
        FAJR -> "Fajr"
        SUNRISE -> "Sunrise"
        DHUHR -> "Dhuhr"
        ASR -> "Asr"
        MAGHRIB -> "Maghrib"
        ISHA -> "Isha"
        else -> prayerKey
    }

    /** requestCode مميز لكل صلاة عند AlarmManager. */
    fun requestCode(prayerKey: String): Int = when (prayerKey) {
        FAJR -> 100
        DHUHR -> 101
        ASR -> 102
        MAGHRIB -> 103
        ISHA -> 104
        else -> 199
    }

    /** requestCode مميز لتنبيه ما قبل الأذان لكل صلاة. */
    fun preAdhanRequestCode(prayerKey: String): Int = requestCode(prayerKey) + 10

    fun arabicName(prayerKey: String): String = when (prayerKey) {
        FAJR -> "الفجر"
        SUNRISE -> "الشروق"
        DHUHR -> "الظهر"
        ASR -> "العصر"
        MAGHRIB -> "المغرب"
        ISHA -> "العشاء"
        else -> prayerKey
    }
}
