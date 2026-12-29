package com.feedwell.app

import android.app.UiModeManager
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.util.Log
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** What Android itself draws for FeedWell: its splash, and the window behind the app */
class AppWindowModule(reactContext: ReactApplicationContext) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "AppWindow"

    /**
     * FeedWell's own light or dark, for the splash Android 12 and newer draw
     * before the app runs: "light", "dark", or anything else to follow the
     * phone. Android keeps it, so the next start is right from its first
     * moment; the same value again changes nothing.
     */
    @ReactMethod
    fun setNightMode(mode: String) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        try {
            reactApplicationContext.getSystemService(UiModeManager::class.java)?.setApplicationNightMode(
                when (mode) {
                    "light" -> UiModeManager.MODE_NIGHT_NO
                    "dark" -> UiModeManager.MODE_NIGHT_YES
                    else -> UiModeManager.MODE_NIGHT_AUTO
                }
            )
        } catch (e: Exception) {
            Log.w("AppWindow", "Could not tell Android the app's light or dark: ${e.message}")
        }
    }

    /**
     * The window behind the app, once a screen is up: the page color in place of
     * the start's symbol (drawable/launch_screen), which would show behind the
     * keyboard or while the phone turns. It also frees that picture's memory.
     */
    @ReactMethod
    fun setBackground(color: Int) {
        val activity = reactApplicationContext.currentActivity ?: return
        activity.runOnUiThread { activity.window?.setBackgroundDrawable(ColorDrawable(color)) }
    }

    /** The first screen is there with its content: the end of the start in Android's own timing */
    @ReactMethod
    fun reportFullyDrawn() {
        val activity = reactApplicationContext.currentActivity ?: return
        activity.runOnUiThread { activity.reportFullyDrawn() }
    }
}
