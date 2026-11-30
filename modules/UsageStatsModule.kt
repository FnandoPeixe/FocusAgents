package expo.modules.usagestats

import android.app.AppOpsManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Process
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class UsageStatsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("UsageStats")

    Function("hasUsagePermission") {
      val context = appContext.reactContext ?: return@Function false
      val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
      val mode = appOps.unsafeCheckOpNoThrow(
        AppOpsManager.OPSTR_GET_USAGE_STATS,
        Process.myUid(),
        context.packageName
      )
      return@Function mode == AppOpsManager.MODE_ALLOWED
    }

    Function("getRecentUsage") { hoursBack: Int ->
      val context = appContext.reactContext ?: return@Function emptyList>()
      val usageStatsManager =
        context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager

      val endTime = System.currentTimeMillis()
      val startTime = endTime - (hoursBack.toLong() * 60L * 60L * 1000L)

      val stats = usageStatsManager.queryUsageStats(
        UsageStatsManager.INTERVAL_DAILY,
        startTime,
        endTime
      ) ?: return@Function emptyList>()

      return@Function stats
        .filter { it.totalTimeInForeground > 0 }
        .map {
          mapOf(
            "packageName" to it.packageName,
            "totalTimeInForegroundMs" to it.totalTimeInForeground.toDouble(),
            "lastTimeUsed" to it.lastTimeUsed.toDouble()
          )
        }
    }
  }
}