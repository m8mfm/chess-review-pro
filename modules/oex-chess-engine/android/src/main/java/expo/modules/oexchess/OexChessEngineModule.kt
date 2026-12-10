package expo.modules.oexchess

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedReader
import java.io.BufferedWriter
import java.io.File
import java.io.FileOutputStream
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.util.concurrent.locks.ReentrantLock
import java.util.zip.ZipFile
import kotlin.concurrent.withLock

class OexChessEngineModule : Module() {
  private val lock = ReentrantLock()
  private var process: Process? = null
  private var reader: BufferedReader? = null
  private var writer: BufferedWriter? = null
  private var currentEngineName: String? = null
  private var lastHandledIntentHash: Int = 0

  private fun readUriText(uri: Uri?): String? {
    if (uri == null) return null
    return try {
      val ctx = appContext.reactContext ?: return null
      ctx.contentResolver.openInputStream(uri)?.use { stream ->
        stream.bufferedReader().readText()
      }
    } catch (_: Exception) {
      null
    }
  }

  private fun extractPgnFromIntent(intent: Intent?): String? {
    if (intent == null) return null
    val action = intent.action ?: return null
    if (action == Intent.ACTION_SEND) {
      val text = intent.getStringExtra(Intent.EXTRA_TEXT)
      if (!text.isNullOrBlank()) return text
      @Suppress("DEPRECATION")
      val streamUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
      } else {
        intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
      }
      return readUriText(streamUri)
    } else if (action == Intent.ACTION_VIEW) {
      return readUriText(intent.data)
    }
    return null
  }

  private fun findExecutableBinary(packageName: String): File? {
    val ctx = appContext.reactContext ?: return null
    val pm = ctx.packageManager
    val appInfo = pm.getApplicationInfo(packageName, 0)

    val nativeDir = File(appInfo.nativeLibraryDir ?: "")
    val nativeCandidates = nativeDir.listFiles()?.filter {
      it.isFile && it.canExecute() && (it.name.contains("stockfish", ignoreCase = true) || it.name.endsWith(".so"))
    } ?: emptyList()

    val direct = nativeCandidates.firstOrNull { it.name.contains("stockfish", ignoreCase = true) }
      ?: nativeCandidates.firstOrNull()
    if (direct != null) return direct

    val apkPaths = mutableListOf<String>()
    appInfo.publicSourceDir?.let { apkPaths.add(it) }
    appInfo.splitPublicSourceDirs?.let { apkPaths.addAll(it) }

    val abis = Build.SUPPORTED_ABIS
    val outDir = File(ctx.codeCacheDir, "oex_bins/$packageName")
    outDir.mkdirs()

    for (apkPath in apkPaths) {
      try {
        ZipFile(apkPath).use { zip ->
          val entries = zip.entries().toList()
          for (abi in abis) {
            val prefix = "lib/$abi/"
            val match = entries.firstOrNull {
              it.name.startsWith(prefix) && it.name.endsWith(".so") &&
                (it.name.contains("stockfish", ignoreCase = true) || it.name.contains("engine", ignoreCase = true))
            } ?: entries.firstOrNull { it.name.startsWith(prefix) && it.name.endsWith(".so") }

            if (match != null) {
              val outFile = File(outDir, File(match.name).name)
              if (!outFile.exists() || outFile.length() != match.size) {
                zip.getInputStream(match).use { input ->
                  FileOutputStream(outFile).use { output ->
                    input.copyTo(output)
                  }
                }
                outFile.setExecutable(true, false)
              }
              return outFile
            }
          }
        }
      } catch (_: Exception) {}
    }
    return null
  }

  override fun definition() = ModuleDefinition {
    Name("OexChessEngine")

    Events("onSharedPgn")

    OnNewIntent { intent ->
      val pgn = extractPgnFromIntent(intent)
      if (!pgn.isNullOrBlank()) {
        lastHandledIntentHash = System.identityHashCode(intent)
        sendEvent("onSharedPgn", mapOf("pgn" to pgn))
      }
    }

    AsyncFunction("consumeInitialSharedPgn") {
      val activity = appContext.currentActivity
      val intent = activity?.intent
      var result: String? = null
      if (intent != null) {
        val hash = System.identityHashCode(intent)
        if (hash != lastHandledIntentHash) {
          val pgn = extractPgnFromIntent(intent)
          if (!pgn.isNullOrBlank()) {
            lastHandledIntentHash = hash
            result = pgn
          }
        }
      }
      result
    }

    AsyncFunction("listEngines") {
      val ctx = appContext.reactContext ?: return@AsyncFunction emptyList<Map<String, String>>()
      val pm = ctx.packageManager
      val intent = Intent("com.kalab.chess.enginesupport.ENGINE")

      val seen = mutableMapOf<String, Map<String, String>>()

      val serviceInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.queryIntentServices(intent, PackageManager.ResolveInfoFlags.of(PackageManager.GET_META_DATA.toLong()))
      } else {
        @Suppress("DEPRECATION")
        pm.queryIntentServices(intent, PackageManager.GET_META_DATA)
      }
      for (info in serviceInfos) {
        val pkg = info.serviceInfo.packageName
        if (!seen.containsKey(pkg)) {
          val label = info.loadLabel(pm).toString()
          val nativeDir = info.serviceInfo.applicationInfo.nativeLibraryDir ?: ""
          seen[pkg] = mapOf("packageName" to pkg, "name" to label, "nativeDir" to nativeDir)
        }
      }

      val activityInfos = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(PackageManager.GET_META_DATA.toLong()))
      } else {
        @Suppress("DEPRECATION")
        pm.queryIntentActivities(intent, PackageManager.GET_META_DATA)
      }
      for (info in activityInfos) {
        val pkg = info.activityInfo.packageName
        if (!seen.containsKey(pkg)) {
          val label = info.loadLabel(pm).toString()
          val nativeDir = info.activityInfo.applicationInfo.nativeLibraryDir ?: ""
          seen[pkg] = mapOf("packageName" to pkg, "name" to label, "nativeDir" to nativeDir)
        }
      }

      for (knownPkg in listOf("com.stockfish141", "com.lucian.musca.chess.engines")) {
        if (!seen.containsKey(knownPkg)) {
          try {
            val appInfo = pm.getApplicationInfo(knownPkg, 0)
            val label = pm.getApplicationLabel(appInfo).toString()
            seen[knownPkg] = mapOf(
              "packageName" to knownPkg,
              "name" to label,
              "nativeDir" to (appInfo.nativeLibraryDir ?: "")
            )
          } catch (_: Exception) {}
        }
      }

      seen.values.toList()
    }

    AsyncFunction("startEngine") { packageName: String ->
      lock.withLock {
        stopInternal()
        val binary = findExecutableBinary(packageName)
          ?: throw Exception("No executable engine binary found in $packageName")

        val pb = ProcessBuilder(binary.absolutePath)
        pb.redirectErrorStream(true)
        val proc = pb.start()
        val r = BufferedReader(InputStreamReader(proc.inputStream))
        val w = BufferedWriter(OutputStreamWriter(proc.outputStream))

        w.write("uci\n")
        w.flush()
        var engineId = packageName
        var line: String?
        while (r.readLine().also { line = it } != null) {
          val l = line!!.trim()
          if (l.startsWith("id name ")) {
            engineId = l.removePrefix("id name ").trim()
          }
          if (l == "uciok") break
        }

        w.write("setoption name Threads value 2\n")
        w.write("setoption name Hash value 64\n")
        w.write("isready\n")
        w.flush()
        while (r.readLine().also { line = it } != null) {
          if (line!!.trim() == "readyok") break
        }

        process = proc
        reader = r
        writer = w
        currentEngineName = engineId
        mapOf("ok" to true, "engineName" to engineId)
      }
    }

    AsyncFunction("evaluatePosition") { fen: String, depth: Int, multipv: Int ->
      lock.withLock {
        val w = writer ?: throw Exception("Engine not started")
        val r = reader ?: throw Exception("Engine not started")

        w.write("setoption name UCI_LimitStrength value false\n")
        w.write("setoption name MultiPV value $multipv\n")
        w.write("position fen $fen\n")
        w.write("go depth $depth\n")
        w.flush()

        val pvMap = mutableMapOf<Int, Map<String, Any?>>()
        var line: String?
        while (r.readLine().also { line = it } != null) {
          val l = line!!.trim()
          if (l.startsWith("info ") && l.contains(" score ") && l.contains(" pv ")) {
            val tokens = l.split(Regex("\\s+"))
            var mpvIdx = 1
            var cp: Int? = null
            var mate: Int? = null
            val pvList = mutableListOf<String>()
            var i = 0
            while (i < tokens.size) {
              when (tokens[i]) {
                "multipv" -> if (i + 1 < tokens.size) mpvIdx = tokens[i + 1].toIntOrNull() ?: 1
                "cp" -> if (i + 1 < tokens.size) cp = tokens[i + 1].toIntOrNull()
                "mate" -> if (i + 1 < tokens.size) mate = tokens[i + 1].toIntOrNull()
                "pv" -> {
                  var j = i + 1
                  while (j < tokens.size && pvList.size < 6) {
                    pvList.add(tokens[j])
                    j++
                  }
                  break
                }
              }
              i++
            }
            if (pvList.isNotEmpty()) {
              pvMap[mpvIdx] = mapOf(
                "multipv" to mpvIdx,
                "move" to pvList[0],
                "pvMoves" to pvList,
                "cp" to cp,
                "mate" to mate
              )
            }
          } else if (l.startsWith("bestmove ")) {
            break
          }
        }

        val sorted = pvMap.keys.sorted().mapNotNull { pvMap[it] }
        mapOf("pvs" to sorted, "engine" to (currentEngineName ?: "OEX"))
      }
    }

    AsyncFunction("playBestMove") { fen: String, elo: Int, moveTimeMs: Int ->
      lock.withLock {
        val w = writer ?: throw Exception("Engine not started")
        val r = reader ?: throw Exception("Engine not started")

        val clampedElo = elo.coerceIn(1320, 3190)
        w.write("setoption name MultiPV value 1\n")
        if (elo < 2800) {
          w.write("setoption name UCI_LimitStrength value true\n")
          w.write("setoption name UCI_Elo value $clampedElo\n")
        } else {
          w.write("setoption name UCI_LimitStrength value false\n")
        }
        w.write("position fen $fen\n")
        if (elo < 1100) {
          w.write("go depth 2\n")
        } else if (elo < 1320) {
          w.write("go depth 4\n")
        } else {
          w.write("go movetime ${moveTimeMs.coerceIn(150, 2500)}\n")
        }
        w.flush()

        var bestMove = ""
        var line: String?
        while (r.readLine().also { line = it } != null) {
          val l = line!!.trim()
          if (l.startsWith("bestmove ")) {
            val parts = l.split(Regex("\\s+"))
            if (parts.size >= 2) bestMove = parts[1]
            break
          }
        }
        mapOf("move" to bestMove, "engine" to (currentEngineName ?: "OEX"))
      }
    }

    AsyncFunction("stopEngine") {
      lock.withLock { stopInternal() }
      true
    }
  }

  private fun stopInternal() {
    try {
      writer?.write("quit\n")
      writer?.flush()
    } catch (_: Exception) {}
    try { process?.destroy() } catch (_: Exception) {}
    process = null
    reader = null
    writer = null
    currentEngineName = null
  }
}
