package com.abdelkader.sadaqajariya

import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * تنبيه هادئ عند وجود نسخة أحدث على GitHub Releases.
 *
 * - فحص واحد كل ٢٤ ساعة كحد أقصى، في الخلفية، وفشله صامت تماماً
 *   (أوفلاين/حدّ المعدّل/أي خطأ = لا واجهة ولا رسائل).
 * - لا تحديث إجباري ولا تحميل تلقائي: الحوار يعرض فتح رابط الـ APK
 *   في المتصفح أو التأجيل، ولا يتكرر لنفس النسخة مرة أخرى.
 * - نسخة أحدث من التي أُخطر بها قد تُخطر من جديد.
 */
object UpdateChecker {

    private const val LATEST_RELEASE_API =
        "https://api.github.com/repos/kader6000-cmd/sadaqajariya/releases/latest"
    private const val APK_URL =
        "https://github.com/kader6000-cmd/sadaqajariya/releases/latest/download/sadaqa-jariya.apk"
    private const val CHECK_INTERVAL_MS = 24L * 60 * 60 * 1000

    fun checkAsync(activity: Activity) {
        val prefs = PrayerPrefs(activity)
        val now = System.currentTimeMillis()
        if (now - prefs.lastUpdateCheckAt < CHECK_INTERVAL_MS) return

        Thread {
            val latest = fetchLatestVersion() ?: return@Thread
            // نسجل وقت الفحص عند نجاح الاتصال فقط؛ الفشل يعيد المحاولة
            // عند الفتح التالي بدل الانتظار يوماً كاملاً.
            prefs.lastUpdateCheckAt = System.currentTimeMillis()

            val current = currentVersionName(activity) ?: return@Thread
            if (!isNewer(latest, current)) return@Thread
            if (prefs.notifiedUpdateVersion == latest) return@Thread

            activity.runOnUiThread {
                if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
                // نسجل الإخطار عند العرض نفسه: أي زر يضغطه المستخدم
                // (أو إغلاق الحوار) لا يعيد إزعاجه لنفس النسخة.
                prefs.notifiedUpdateVersion = latest
                AlertDialog.Builder(activity)
                    .setTitle(R.string.update_dialog_title)
                    .setMessage(activity.getString(R.string.update_dialog_msg, latest))
                    .setPositiveButton(R.string.update_download) { _, _ ->
                        activity.startActivity(
                            Intent(Intent.ACTION_VIEW, Uri.parse(APK_URL))
                        )
                    }
                    .setNegativeButton(R.string.later, null)
                    .show()
            }
        }.start()
    }

    private fun fetchLatestVersion(): String? {
        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(LATEST_RELEASE_API).openConnection() as HttpURLConnection).apply {
                connectTimeout = 5000
                readTimeout = 5000
                setRequestProperty("Accept", "application/vnd.github+json")
                setRequestProperty("User-Agent", "SadaqaJariya-Android")
            }
            if (conn.responseCode != HttpURLConnection.HTTP_OK) return null
            val body = conn.inputStream.bufferedReader().use { it.readText() }
            val tag = JSONObject(body).optString("tag_name").trim()
            val version = tag.removePrefix("v").removePrefix("V")
            // وسم غير صالح الشكل = لا إخطار.
            if (parseSemver(version) == null) null else version
        } catch (e: Exception) {
            null
        } finally {
            conn?.disconnect()
        }
    }

    private fun currentVersionName(activity: Activity): String? = try {
        @Suppress("DEPRECATION")
        activity.packageManager.getPackageInfo(activity.packageName, 0).versionName
    } catch (e: Exception) {
        null
    }

    /** true فقط إذا كانت [latest] أحدث رقمياً من [current] (X.Y.Z). */
    internal fun isNewer(latest: String, current: String): Boolean {
        val l = parseSemver(latest) ?: return false
        val c = parseSemver(current) ?: return false
        for (i in 0 until maxOf(l.size, c.size)) {
            val lv = l.getOrElse(i) { 0 }
            val cv = c.getOrElse(i) { 0 }
            if (lv != cv) return lv > cv
        }
        return false
    }

    /** "1.10.0" -> [1, 10, 0]؛ أي جزء غير رقمي = null. */
    internal fun parseSemver(version: String): List<Int>? {
        val parts = version.trim().split(".")
        if (parts.isEmpty() || parts.size > 4) return null
        val numbers = parts.map { it.toIntOrNull() ?: return null }
        if (numbers.any { it < 0 }) return null
        return numbers
    }
}
