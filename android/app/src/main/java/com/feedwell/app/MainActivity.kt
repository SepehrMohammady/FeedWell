package com.feedwell.app

import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.core.view.WindowCompat

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

import expo.modules.ReactActivityDelegateWrapper

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Android 12 and newer: take the phone's splash away in one step. Its own way
    // out fades the symbol and wipes the app in, and the same symbol, already on
    // the window behind it (drawable/launch_screen), would blink.
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      splashScreen.setOnExitAnimationListener { splash ->
        splash.remove()
        // On Android 12, remove() turns the clock and the status icons white, and
        // they disappear on a light page: back to the theme's choice (AndroidX's
        // splash library repairs it the same way)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
          WindowCompat.getInsetsController(window, window.decorView).run {
            val light = resources.getBoolean(R.bool.light_system_bars)
            isAppearanceLightStatusBars = light
            isAppearanceLightNavigationBars = light
          }
        }
      }
    }
    // Android closed FeedWell in the background and now builds this screen again,
    // with the link it was first opened with: that article has had its turn
    if (savedInstanceState != null) intent = Intent(intent).setData(null)
    super.onCreate(null)
  }

  /**
   * An article tapped in the widget can bring back a FeedWell that Android had closed. Its link
   * comes here before React Native listens, which drops it, so it's kept where
   * Linking.getInitialURL reads it.
   */
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    setIntent(intent)
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "main"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
          this,
          BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
          object : DefaultReactActivityDelegate(
              this,
              mainComponentName,
              fabricEnabled
          ){})
  }

  /**
    * Align the back button behavior with Android S
    * where moving root activities to background instead of finishing activities.
    * @see <a href="https://developer.android.com/reference/android/app/Activity#onBackPressed()">onBackPressed</a>
    */
  override fun invokeDefaultOnBackPressed() {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
          if (!moveTaskToBack(false)) {
              // For non-root activities, use the default implementation to finish them.
              super.invokeDefaultOnBackPressed()
          }
          return
      }

      // Use the default back button implementation on Android S
      // because it's doing more than [Activity.moveTaskToBack] in fact.
      super.invokeDefaultOnBackPressed()
  }
}
