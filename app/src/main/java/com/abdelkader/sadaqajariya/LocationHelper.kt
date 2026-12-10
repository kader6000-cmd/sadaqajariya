package com.abdelkader.sadaqajariya

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.core.content.ContextCompat
import java.util.Locale

/**
 * تحديد الموقع بـ GPS لمواقيت الأذان:
 * - موقع جديد من GPS/الشبكة مع مهلة، والرجوع لآخر موقع معروف.
 * - اسم المدينة من Geocoder بالعربي، وبديل آمن «موقعي الحالي».
 * - تحديث انتهازي هادئ عند فتح التطبيق لو الموقع قديم.
 */
object LocationHelper {

    private const val TAG = "LocationHelper"
    private const val TIMEOUT_MS = 15_000L
    private const val REFRESH_AFTER_MS = 6 * 60 * 60 * 1000L
    private const val MOVE_THRESHOLD_METERS = 5_000f

    /** هل خدمات الموقع في الهاتف مفتوحة أصلاً؟ */
    fun isLocationServicesEnabled(context: Context): Boolean {
        val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
            ?: return false
        return try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                lm.isLocationEnabled
            } else {
                lm.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                    lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
            }
        } catch (e: Exception) {
            false
        }
    }

    fun hasPermission(context: Context): Boolean =
        ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(
                context, Manifest.permission.ACCESS_COARSE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED

    /**
     * يجلب موقعاً (جديداً إن أمكن) ثم ينادي [onResult] على الخيط الرئيسي
     * بـ Location أو null لو فشل كل شيء. لا يرمي استثناءات أبداً.
     */
    fun fetchLocation(context: Context, onResult: (Location?) -> Unit) {
        val appContext = context.applicationContext
        if (!hasPermission(appContext)) {
            onResult(null)
            return
        }
        val lm = appContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null) {
            onResult(null)
            return
        }
        val handler = Handler(Looper.getMainLooper())
        var delivered = false
        lateinit var listener: LocationListener
        fun deliver(loc: Location?) {
            if (delivered) return
            delivered = true
            try { lm.removeUpdates(listener) } catch (ignored: Exception) {}
            handler.removeCallbacksAndMessages(null)
            onResult(loc ?: lastKnown(lm))
        }
        listener = object : LocationListener {
            override fun onLocationChanged(location: Location) = deliver(location)
            @Deprecated("Deprecated in Java")
            override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            override fun onProviderEnabled(provider: String) {}
            override fun onProviderDisabled(provider: String) {}
        }
        var requested = false
        for (provider in listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER)) {
            try {
                if (lm.isProviderEnabled(provider)) {
                    lm.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper())
                    requested = true
                }
            } catch (e: Exception) {
                Log.w(TAG, "requestLocationUpdates $provider failed", e)
            }
        }
        if (!requested) {
            deliver(null)
            return
        }
        handler.postDelayed({ deliver(null) }, TIMEOUT_MS)
    }

    private fun lastKnown(lm: LocationManager): Location? {
        var best: Location? = null
        for (provider in listOf(
            LocationManager.GPS_PROVIDER,
            LocationManager.NETWORK_PROVIDER,
            LocationManager.PASSIVE_PROVIDER
        )) {
            try {
                @Suppress("MissingPermission")
                val loc = lm.getLastKnownLocation(provider) ?: continue
                if (best == null || loc.time > best.time) best = loc
            } catch (ignored: Exception) {
            }
        }
        return best
    }

    /** اسم المدينة بالعربي من الإحداثيات؛ null لو تعذّر. يُستدعى من خيط خلفي. */
    fun reverseGeocodeCity(context: Context, lat: Double, lng: Double): String? {
        return try {
            if (!Geocoder.isPresent()) return null
            @Suppress("DEPRECATION")
            val addresses = Geocoder(context, Locale("ar")).getFromLocation(lat, lng, 1)
            val a = addresses?.firstOrNull() ?: return null
            listOf(a.locality, a.subAdminArea, a.adminArea)
                .firstOrNull { !it.isNullOrBlank() }
                ?.trim()
        } catch (e: Exception) {
            Log.w(TAG, "reverse geocode failed", e)
            null
        }
    }

    /**
     * يحفظ الموقع كوضع تلقائي ويعيد الجدولة. [onDone] على الخيط الرئيسي
     * باسم المدينة المعروض، أو null لو فشل تحديد الموقع أصلاً.
     */
    fun detectAndSave(context: Context, onDone: (String?) -> Unit) {
        val appContext = context.applicationContext
        fetchLocation(appContext) { loc ->
            if (loc == null) {
                onDone(null)
                return@fetchLocation
            }
            Thread {
                val cityName = reverseGeocodeCity(appContext, loc.latitude, loc.longitude)
                    ?: "موقعي الحالي"
                val prefs = PrayerPrefs(appContext)
                prefs.gpsLat = loc.latitude
                prefs.gpsLng = loc.longitude
                prefs.gpsCityName = cityName
                prefs.gpsUpdatedAt = System.currentTimeMillis()
                prefs.locationMode = PrayerPrefs.MODE_AUTO
                PrayerScheduler.scheduleAll(appContext)
                Handler(Looper.getMainLooper()).post { onDone(cityName) }
            }.start()
        }
    }

    /**
     * عند فتح التطبيق: لو الوضع تلقائي والموقع أقدم من 6 ساعات والإذن
     * موجود، حدّث بهدوء؛ إعادة الجدولة فقط لو اتحرّك أكثر من ~5 كم.
     */
    fun maybeRefreshOpportunistic(context: Context) {
        val appContext = context.applicationContext
        try {
            val prefs = PrayerPrefs(appContext)
            if (!prefs.isAutoLocation) return
            if (!hasPermission(appContext)) return
            if (System.currentTimeMillis() - prefs.gpsUpdatedAt < REFRESH_AFTER_MS) return
            fetchLocation(appContext) { loc ->
                if (loc == null) return@fetchLocation
                Thread {
                    try {
                        val p = PrayerPrefs(appContext)
                        if (!p.isAutoLocation) return@Thread
                        val old = Location("saved").apply {
                            latitude = p.gpsLat
                            longitude = p.gpsLng
                        }
                        val moved = old.distanceTo(loc)
                        p.gpsLat = loc.latitude
                        p.gpsLng = loc.longitude
                        p.gpsUpdatedAt = System.currentTimeMillis()
                        val name = reverseGeocodeCity(appContext, loc.latitude, loc.longitude)
                        if (!name.isNullOrBlank()) p.gpsCityName = name
                        Log.i(TAG, "opportunistic refresh moved=${moved}m")
                        if (moved > MOVE_THRESHOLD_METERS) {
                            PrayerScheduler.scheduleAll(appContext)
                        } else {
                            PrayerWidgetProvider.updateAll(appContext)
                        }
                    } catch (e: Exception) {
                        Log.w(TAG, "opportunistic refresh failed", e)
                    }
                }.start()
            }
        } catch (e: Exception) {
            Log.w(TAG, "maybeRefreshOpportunistic failed", e)
        }
    }
}
