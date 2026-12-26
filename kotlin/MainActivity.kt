package com.irfanfrizki.mydoit

import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import com.getcapacitor.BridgeActivity
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        registerPlugin(ShareReceiverPlugin::class.java)
        super.onCreate(savedInstanceState)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }
}

@CapacitorPlugin(name = "ShareReceiver")
class ShareReceiverPlugin : Plugin() {
    private val pendingShares = ArrayDeque<JSObject>()
    private val lock = Any()

    override fun load() {
        super.load()
        bridge.activity?.intent?.let { handleShareIntent(it) }
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        handleShareIntent(intent)
    }

    @PluginMethod
    fun consumePendingShare(call: PluginCall) {
        val next = synchronized(lock) {
            if (pendingShares.isEmpty()) null else pendingShares.removeFirst()
        }
        val ret = JSObject()
        if (next != null) {
            ret.put("cachePath", next.getString("cachePath"))
            ret.put("mimeType", next.getString("mimeType"))
            ret.put("name", next.getString("name"))
        }
        call.resolve(ret)
    }

    private fun handleShareIntent(intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return
        if (action != Intent.ACTION_SEND) return

        val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent.getParcelableExtra(Intent.EXTRA_STREAM)
        }
        val targetUri = uri ?: intent.clipData?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.uri ?: return
        if (targetUri.scheme != "content" && targetUri.scheme != "file") return

        val resolver = context.contentResolver
        val rawMime = (resolver.getType(targetUri) ?: intent.type ?: "").substringBefore(';').trim().lowercase()
        val name = resolveDisplayName(targetUri) ?: "lampiran"
        val mimeType = normalizeMimeType(rawMime, name) ?: return

        val cacheFile = copyUriToCache(targetUri, mimeType) ?: return
        val payload = JSObject().apply {
            put("cachePath", cacheFile.name)
            put("mimeType", mimeType)
            put("name", name)
        }

        // Prevent re-processing the same launch intent on activity recreation.
        intent.action = null
        intent.removeExtra(Intent.EXTRA_STREAM)
        intent.clipData = null

        var shouldNotify = false
        synchronized(lock) {
            if (hasListeners("shareReceived")) {
                shouldNotify = true
            } else {
                pendingShares.addLast(payload)
            }
        }
        if (shouldNotify) {
            notifyListeners("shareReceived", payload)
        }
    }

    private fun resolveDisplayName(uri: Uri): String? {
        if (uri.scheme == "content") {
            try {
                context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        if (idx >= 0) {
                            val n = cursor.getString(idx)
                            if (!n.isNullOrBlank()) return n
                        }
                    }
                }
            } catch (_: Exception) {
                // Fall back to URI path segment if provider denies metadata query.
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() }
    }

    private fun normalizeMimeType(rawMime: String, name: String): String? {
        if (rawMime.startsWith("image/") || rawMime == "application/pdf") return rawMime
        val ext = name.substringAfterLast('.', "").lowercase()
        val fromExt = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext)?.lowercase() ?: ""
        return if (fromExt.startsWith("image/") || fromExt == "application/pdf") fromExt else null
    }

    private fun copyUriToCache(uri: Uri, mimeType: String): File? {
        val ext = when {
            mimeType == "application/pdf" -> "pdf"
            mimeType.startsWith("image/") -> MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType) ?: "jpg"
            else -> "bin"
        }
        val outFile = File(context.cacheDir, "share-${UUID.randomUUID()}.$ext")
        return try {
            context.contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(outFile).use { output ->
                    input.copyTo(output)
                }
            } ?: run {
                outFile.delete()
                return null
            }
            if (outFile.length() == 0L) {
                outFile.delete()
                return null
            }
            outFile
        } catch (_: Exception) {
            outFile.delete()
            null
        }
    }
}
