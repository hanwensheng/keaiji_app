package com.keaiji.factorytiff

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.util.Base64
import android.util.Log
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.nio.ByteBuffer
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.zip.CRC32

class KeaijiFactoryTiffModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "KeaijiFactoryTiff"

  private val tag = "KeaijiFactoryTiff"

  // 合成含大图解码与 PNG 编码,耗时可达数秒。RN Android 的原生方法在单一
  // NativeModules 线程串行调度,同步执行会阻塞 AsyncStorage/FileSystem 等所有
  // 原生调用,故与 iOS 一致移到后台线程执行。
  private val composeExecutor: ExecutorService = Executors.newSingleThreadExecutor()

  /**
   * 工厂图合成:出血图(设计内容+出血位)水平垂直居中叠加到定位图,
   * 输出定位图尺寸的带定位点 PNG,替换订单上传的印刷图。
   */
  @ReactMethod
  fun composeFactoryPng(input: ReadableMap, promise: Promise) {
    // ReadableMap 只在调用线程读取;重活全部下沉到后台线程。
    val designImageUri = input.getString("designImageUri")
    val knifeImageUri = input.getString("knifeImageUri")
    val outputUri = input.getString("outputUri")

    composeExecutor.execute {
      try {
        if (designImageUri.isNullOrBlank() || knifeImageUri.isNullOrBlank() || outputUri.isNullOrBlank()) {
          promise.reject("factory_composite_invalid_input", "工厂图合成参数不完整。")
          return@execute
        }

        Log.i(tag, "compose start design=${describeUri(designImageUri)} knife=${describeUri(knifeImageUri)} output=${describeUri(outputUri)}")
        val outputFile = fileFromUri(outputUri)
        outputFile.parentFile?.mkdirs()

        val designBitmap = decodeBitmap(designImageUri)
          ?: throw IOException("设计图解码失败。")
        val knifeBitmap = decodeBitmap(knifeImageUri)
          ?: throw IOException("定位图解码失败。")

        // 最终画布:定位图(含居中设计)贴左上角(top:0/left:0),未覆盖区域(如底部)
        // 填充底色。缺省 = 定位图尺寸(未传或传 0/负时),仅传入正值才覆盖,
        // 不依赖 0 哨兵,避免 JS 误传 0 被静默当成"未传参"。
        val canvasWidth = if (input.hasKey("finalCanvasWidth")) {
          input.getDouble("finalCanvasWidth").toInt().takeIf { it > 0 } ?: knifeBitmap.width
        } else {
          knifeBitmap.width
        }
        val canvasHeight = if (input.hasKey("finalCanvasHeight")) {
          input.getDouble("finalCanvasHeight").toInt().takeIf { it > 0 } ?: knifeBitmap.height
        } else {
          knifeBitmap.height
        }
        val bgColor =
          if (input.hasKey("finalCanvasBgColor")) {
            val hex = input.getString("finalCanvasBgColor")
            if (hex != null && hex.length == 7 && hex.startsWith("#")) {
              Color.parseColor(hex)
            } else {
              0
            }
          } else {
            0
          }
        val bitmap = Bitmap.createBitmap(
          // 兜底:上层已保证 canvasWidth/Height > 0,但保留判断以防未来上层
          // 改动破坏该约束时 Bitmap.createBitmap 抛 IllegalArgumentException。
          if (canvasWidth > 0) canvasWidth else knifeBitmap.width,
          if (canvasHeight > 0) canvasHeight else knifeBitmap.height,
          Bitmap.Config.ARGB_8888
        )
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)
        // 底色只填充定位图下方的空白区(y ∈ [knifeHeight, canvasHeight)),
        // 定位图所在区域保持透明,不整幅填充(否则定位图透明底会被染成底色)。
        if (bgColor != 0 && bitmap.height > knifeBitmap.height) {
          paint.color = bgColor
          canvas.drawRect(
            0f,
            knifeBitmap.height.toFloat(),
            bitmap.width.toFloat(),
            bitmap.height.toFloat(),
            paint
          )
        }

        // 出血图水平垂直居中,不铺满,四周留白可接受。
        // 居中坐标以定位图(knife)为基准:design 相对 knife 居中,与最外层画布无关。
        val left = ((knifeBitmap.width - designBitmap.width) / 2f).coerceAtLeast(0f)
        val top = ((knifeBitmap.height - designBitmap.height) / 2f).coerceAtLeast(0f)
        canvas.drawBitmap(
          designBitmap,
          null,
          RectF(left, top, left + designBitmap.width, top + designBitmap.height),
          paint
        )
        designBitmap.recycle()

        // 定位图覆盖在最上层(透明底,只露出四个定位点),贴画布左上角。
        canvas.drawBitmap(
          knifeBitmap,
          null,
          RectF(0f, 0f, knifeBitmap.width.toFloat(), knifeBitmap.height.toFloat()),
          paint
        )
        knifeBitmap.recycle()

        Log.i(tag, "write png start output=${outputFile.absolutePath}")
        val byteStream = ByteArrayOutputStream()
        val compressOk = bitmap.compress(Bitmap.CompressFormat.PNG, 100, byteStream)
        bitmap.recycle()
        if (!compressOk) {
          throw IOException("工厂图 PNG 编码失败。")
        }
        // 印刷分辨率标记:像素不变,仅把 pHYs 元数据改为 600 DPI(23622 pixels/meter),
        // 方便工厂/印刷软件按 600 DPI 读取。
        val pngBytes = withPngDpi(byteStream.toByteArray(), 600)
        FileOutputStream(outputFile).use { it.write(pngBytes) }
        Log.i(tag, "compose success bytes=${outputFile.length()} output=${outputFile.absolutePath}")

        val result = Arguments.createMap()
        result.putString("uri", Uri.fromFile(outputFile).toString())
        result.putInt("width", bitmap.width)
        result.putInt("height", bitmap.height)
        promise.resolve(result)
      } catch (error: Throwable) {
        Log.e(tag, "compose failed: ${error.message}", error)
        promise.reject("factory_composite_failed", error.message ?: "工厂图合成失败。", error)
      }
    }
  }

  private fun decodeBitmap(uri: String): Bitmap? {
    if (uri.startsWith("data:", ignoreCase = true)) {
      val base64 = uri.substringAfter(",", "")
      if (base64.isBlank()) {
        return null
      }
      val bytes = Base64.decode(base64, Base64.DEFAULT)
      return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
    }

    return openInputStream(uri)?.use { stream ->
      BitmapFactory.decodeStream(stream)
    }
  }

  private fun openInputStream(uri: String): InputStream? {
    val parsed = Uri.parse(uri)
    return when (parsed.scheme) {
      "content" -> reactContext.contentResolver.openInputStream(parsed)
      "file" -> File(parsed.path ?: return null).inputStream()
      null, "" -> openPackagedResourceOrFile(uri)
      else -> reactContext.contentResolver.openInputStream(parsed)
    }
  }

  private fun openPackagedResourceOrFile(value: String): InputStream? {
    val file = File(value)
    if (file.exists()) {
      return file.inputStream()
    }

    val resourceName = value.substringBeforeLast('.')
    val resources = reactContext.resources
    val packageName = reactContext.packageName
    val drawableId = resources.getIdentifier(resourceName, "drawable", packageName)
    if (drawableId != 0) {
      Log.i(tag, "open packaged drawable resource name=$resourceName id=$drawableId")
      return resources.openRawResource(drawableId)
    }

    val rawId = resources.getIdentifier(resourceName, "raw", packageName)
    if (rawId != 0) {
      Log.i(tag, "open packaged raw resource name=$resourceName id=$rawId")
      return resources.openRawResource(rawId)
    }

    return reactContext.assets.open(value)
  }

  private fun describeUri(uri: String?): String {
    if (uri.isNullOrBlank()) {
      return "empty"
    }

    val scheme = Uri.parse(uri).scheme ?: "path"
    val preview = if (uri.length > 120) uri.substring(0, 120) + "..." else uri
    return "scheme=$scheme length=${uri.length} uri=$preview"
  }

  private fun fileFromUri(uri: String): File {
    val parsed = Uri.parse(uri)
    return if (parsed.scheme == "file") {
      File(parsed.path ?: uri)
    } else {
      File(uri)
    }
  }

  /**
   * 重写 PNG pHYs chunk 为指定 DPI(像素/米),像素与编码不变。
   * 600 DPI = 600/0.0254 ≈ 23622 pixels/meter。已存在 pHYs 时原位覆写,
   * 否则在 IDAT 之前插入新 chunk,符合 PNG 规范(pHYs 只能出现一次)。
   */
  private fun withPngDpi(png: ByteArray, dpi: Int): ByteArray {
    if (png.size < 33 || png[0] != 0x89.toByte() || png[1] != 0x50.toByte() || dpi <= 0) {
      return png
    }

    fun readUInt32(offset: Int): Int =
      ((png[offset].toInt() and 0xff) shl 24) or
        ((png[offset + 1].toInt() and 0xff) shl 16) or
        ((png[offset + 2].toInt() and 0xff) shl 8) or
        (png[offset + 3].toInt() and 0xff)

    fun isType(offset: Int, type: String): Boolean =
      offset + 8 <= png.size && png.copyOfRange(offset + 4, offset + 8).toString(Charsets.US_ASCII) == type

    fun crc32(offset: Int, length: Int): Int {
      val crc = CRC32()
      crc.update(png, offset, length)
      return crc.value.toInt()
    }

    val ppm = Math.round(dpi / 0.0254)
    val dpiData = ByteArray(9)
    dpiData[0] = (ppm ushr 24).toByte()
    dpiData[1] = (ppm ushr 16).toByte()
    dpiData[2] = (ppm ushr 8).toByte()
    dpiData[3] = ppm.toByte()
    dpiData[4] = (ppm ushr 24).toByte()
    dpiData[5] = (ppm ushr 16).toByte()
    dpiData[6] = (ppm ushr 8).toByte()
    dpiData[7] = ppm.toByte()
    dpiData[8] = 1 // unit: 米

    var offset = 8
    while (offset + 8 <= png.size) {
      val chunkLength = readUInt32(offset)
      if (isType(offset, "pHYs")) {
        System.arraycopy(dpiData, 0, png, offset + 8, 9)
        val crc = crc32(offset + 4, 13)
        // pHYs chunk: length(4) type(4) data(9) crc(4),crc 位于 offset+17..offset+20。
        png[offset + 17] = (crc ushr 24).toByte()
        png[offset + 18] = (crc ushr 16).toByte()
        png[offset + 19] = (crc ushr 8).toByte()
        png[offset + 20] = crc.toByte()
        return png
      }
      if (isType(offset, "IDAT")) {
        break
      }
      offset += 12 + chunkLength
    }

    // 未找到 IDAT:pHYs 必须插在 IDAT 前,此时无法安全插入,原样返回。
    if (offset > png.size) {
      return png
    }

    // pHYs chunk = length(4) + type(4) + data(9) + crc(4) = 21 字节。
    val chunk = ByteBuffer.allocate(21).apply {
      putInt(9)
      put("pHYs".toByteArray(Charsets.US_ASCII))
      put(dpiData)
      val crc = CRC32().apply {
        update("pHYs".toByteArray(Charsets.US_ASCII))
        update(dpiData)
      }.value.toInt()
      putInt(crc)
    }.array()

    return ByteArray(png.size + chunk.size).apply {
      System.arraycopy(png, 0, this, 0, offset)
      System.arraycopy(chunk, 0, this, offset, chunk.size)
      System.arraycopy(png, offset, this, offset + chunk.size, png.size - offset)
    }
  }
}
