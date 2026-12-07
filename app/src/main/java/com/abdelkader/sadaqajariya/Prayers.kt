package com.abdelkader.sadaqajariya

/** مفاتيح الصلوات الخمس — نفس الترتيب اللي بيرجّعه Aladhan API. */
object Prayers {
    const val FAJR = "fajr"
    const val DHUHR = "dhuhr"
    const val ASR = "asr"
    const val MAGHRIB = "maghrib"
    const val ISHA = "isha"

    val ALL: List<String> = listOf(FAJR, DHUHR, ASR, MAGHRIB, ISHA)

    /** requestCode مميز لكل صلاة عند AlarmManager. */
    fun requestCode(prayerKey: String): Int = when (prayerKey) {
        FAJR -> 100
        DHUHR -> 101
        ASR -> 102
        MAGHRIB -> 103
        ISHA -> 104
        else -> 199
    }

    fun arabicName(prayerKey: String): String = when (prayerKey) {
        FAJR -> "الفجر"
        DHUHR -> "الظهر"
        ASR -> "العصر"
        MAGHRIB -> "المغرب"
        ISHA -> "العشاء"
        else -> prayerKey
    }
}
