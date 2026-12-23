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
    private val feed = "https://github.com/iwamsomi30-eng/gimis-plus-releases/releases/latest/download/version.json"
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

    fun check() = thread {
        try {
            val j = JSONObject(open(feed).inputStream.bufferedReader().use { it.readText() })
            if (j.getLong("code") <= installed()) return@thread
            val url = j.getString(activity.getString(R.string.update_key))
            ui {
                AlertDialog.Builder(activity)
                    .setTitle("Toleo jipya " + j.getString("name"))
                    .setMessage("Sasisha Gimis Charms sasa? Data yako inabaki.")
                    .setPositiveButton("Sasisha") { _, _ -> download(url) }
                    .setNegativeButton("Baadaye", null)
                    .show()
            }
        } catch (e: Exception) { /* offline or no release yet: try again at next start */ }
    }

    private fun download(url: String) {
        Toast.makeText(activity, "Inapakua toleo jipya...", Toast.LENGTH_LONG).show()
        thread {
            try {
                val dir = File(activity.cacheDir, "update").apply { mkdirs() }
                val apk = File(dir, "update.apk")
                open(url).inputStream.use { input -> apk.outputStream().use { input.copyTo(it) } }
                ui { install(apk) }
            } catch (e: Exception) {
                ui { Toast.makeText(activity, "Kupakua kumeshindikana. Fungua app tena.", Toast.LENGTH_LONG).show() }
            }
        }
    }

    private fun install(apk: File) {
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            waiting = apk
            Toast.makeText(activity, "Ruhusu Gimis Charms kusakinisha, kisha rudi nyuma.", Toast.LENGTH_LONG).show()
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
        val apk = waiting ?: return
        waiting = null
        if (Build.VERSION.SDK_INT < 26 || activity.packageManager.canRequestPackageInstalls()) install(apk)
    }
}
