package tz.gpsa.browser

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.widget.Toast
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Checks the public releases repo for a newer APK, downloads it and opens the Android installer. */
class Updater(private val activity: AppCompatActivity) {
    private val feed = "https://github.com/iwamsomi30-eng/gimis-plus/releases/latest/download/version.json"
    private var waiting: File? = null

    private fun open(url: String) = (URL(url).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15000
        readTimeout = 60000
    }

    @Suppress("DEPRECATION")
    private fun installed(): Long {
        val p = activity.packageManager.getPackageInfo(activity.packageName, 0)
        return if (Build.VERSION.SDK_INT >= 28) p.longVersionCode else p.versionCode.toLong()
    }

    private fun ui(block: () -> Unit) = activity.runOnUiThread { if (!activity.isFinishing) block() }

    private var lastCheck = 0L
    @Volatile private var busy = false
    private var prompt: AlertDialog? = null

    /** Looks for a newer version (at most every 6 hours), downloads it quietly, then asks to install. */
    fun check() {
        if (busy || System.currentTimeMillis() - lastCheck < 6 * 3600_000L) return
        busy = true
        thread {
            try {
                val j = JSONObject(open(feed).inputStream.bufferedReader().use { it.readText() })
                lastCheck = System.currentTimeMillis()
                val code = j.getLong("code")
                val dir = File(activity.cacheDir, "update").apply { mkdirs() }
                if (code <= installed()) { dir.listFiles()?.forEach { it.delete() }; return@thread }
                val apk = File(dir, "update-$code.apk")
                if (!apk.exists()) {
                    dir.listFiles()?.forEach { it.delete() }
                    val part = File(dir, "download.part")
                    val c = open(j.getString(activity.getString(R.string.update_key)))
                    val size = c.contentLength.toLong()
                    c.inputStream.use { input -> part.outputStream().use { input.copyTo(it) } }
                    if ((size > 0 && part.length() != size) || !part.renameTo(apk)) return@thread
                }
                ui { offer(apk, j.getString("name")) }
            } catch (e: Exception) { /* offline or no release yet: try again later */ }
            finally { busy = false }
        }
    }

    private fun offer(apk: File, name: String) {
        if (prompt?.isShowing == true) return
        prompt = AlertDialog.Builder(activity)
            .setTitle("Update Gimis Chams")
            .setMessage("Version $name is ready to install. Your data is kept.")
            .setPositiveButton("Update") { _, _ -> install(apk) }
            .setNegativeButton("Later", null)
            .show()
    }

    private fun install(apk: File) {
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            waiting = apk
            Toast.makeText(activity, "Allow Gimis Chams to install updates, then go back.", Toast.LENGTH_LONG).show()
            activity.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.packageName)))
            return
        }
        val uri = FileProvider.getUriForFile(activity, activity.packageName + ".updates", apk)
        activity.startActivity(Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    /** Called when the person comes back from the permission screen. */
    fun resume() {
        val apk = waiting ?: return check()
        waiting = null
        if (Build.VERSION.SDK_INT < 26 || activity.packageManager.canRequestPackageInstalls()) install(apk)
    }
}
