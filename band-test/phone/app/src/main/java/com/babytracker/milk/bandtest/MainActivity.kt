package com.babytracker.milk.bandtest

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import com.xiaomi.xms.wearable.Wearable
import com.xiaomi.xms.wearable.auth.Permission
import com.xiaomi.xms.wearable.message.OnMessageReceivedListener
import com.xiaomi.xms.wearable.node.Node
import com.xiaomi.xms.wearable.service.OnServiceConnectionListener
import org.json.JSONObject
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/** Runs each step of the link to the band and shows which one fails. Saves nothing. */
class MainActivity : Activity() {
    private lateinit var log: TextView
    private var node: Node? = null
    private var received = 0

    private val onMessage = OnMessageReceivedListener { from, bytes ->
        val text = String(bytes, Charsets.UTF_8)
        runOnUiThread { onTap(from, text) }
    }

    private val onService = object : OnServiceConnectionListener {
        override fun onServiceConnected() = say("OK: connected to Mi Fitness")
        override fun onServiceDisconnected() = say("Mi Fitness connection closed")
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        log = TextView(this).apply { textSize = 16f; setTextIsSelectable(true) }
        val page = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            fitsSystemWindows = true
            setPadding(40, 40, 40, 40)
            addView(Button(context).apply { text = "Start test"; setOnClickListener { start() } })
            addView(Button(context).apply { text = "Share result"; setOnClickListener { share() } })
            addView(ScrollView(context).apply { addView(log) })
        }
        setContentView(page)
        say("Open BoSip Test on the band, then press Start test.")
        Wearable.getServiceApi(applicationContext).registerServiceConnectionListener(onService)
    }

    override fun onDestroy() {
        node?.let { Wearable.getMessageApi(applicationContext).removeListener(it.id) }
        Wearable.getServiceApi(applicationContext).unregisterServiceConnectionListener(onService)
        super.onDestroy()
    }

    private fun start() {
        say("--- Test ---")
        Wearable.getNodeApi(applicationContext).connectedNodes
            .addOnSuccessListener { nodes ->
                val found = nodes.firstOrNull()
                if (found == null) say("FAILED: Mi Fitness reports no connected band")
                else { say("OK: band found: ${found.name}"); node = found; allow(found) }
            }
            .addOnFailureListener { say("FAILED: finding the band: $it") }
    }

    private fun allow(band: Node) {
        Wearable.getAuthApi(applicationContext)
            .requestPermission(band.id, Permission.DEVICE_MANAGER, Permission.NOTIFY)
            .addOnSuccessListener { say("OK: permission given"); findApp(band); listen(band) }
            .addOnFailureListener { say("FAILED: permission: $it") }
    }

    private fun findApp(band: Node) {
        Wearable.getNodeApi(applicationContext).isWearAppInstalled(band.id)
            .addOnSuccessListener { say(if (it) "OK: test app is on the band" else "FAILED: test app not found on the band") }
            .addOnFailureListener { say("FAILED: looking for the band app: $it") }
    }

    private fun listen(band: Node) {
        val messages = Wearable.getMessageApi(applicationContext)
        messages.removeListener(band.id)
        messages.addListener(band.id, onMessage)
            .addOnSuccessListener { say("OK: listening. Now tap 120 ml on the band.") }
            .addOnFailureListener { say("FAILED: listening: $it") }
    }

    private fun onTap(from: String, text: String) {
        received++
        say("RECEIVED $received: $text")
        val n = runCatching { JSONObject(text).getInt("n") }.getOrNull() ?: return
        Wearable.getMessageApi(applicationContext).sendMessage(from, "got $n".toByteArray())
            .addOnSuccessListener { say("OK: replied to tap $n") }
            .addOnFailureListener { say("FAILED: reply to tap $n: $it") }
    }

    private fun share() = startActivity(
        Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, log.text.toString()), null)
    )

    private fun say(line: String) = runOnUiThread {
        log.append(LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm:ss")) + "  " + line + "\n")
    }
}
