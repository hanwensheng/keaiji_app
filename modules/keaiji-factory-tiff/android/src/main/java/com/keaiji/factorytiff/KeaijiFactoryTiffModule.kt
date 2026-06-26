package com.keaiji.factorytiff

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.net.Uri
import android.util.Base64
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream
import kotlin.math.max

class KeaijiFactoryTiffModule(
  private val reactContext: ReactApplicationContext
) : ReactContextBaseJavaModule(reactContext) {
  override fun getName(): String = "KeaijiFactoryTiff"

  @ReactMethod
  fun generateFactoryTiff(input: ReadableMap, promise: Promise) {
    try {
      val width = input.getInt("width")
      val height = input.getInt("height")
      val dpi = input.getInt("dpi")
      val outputUri = input.getString("outputUri")
      val foregroundUri = input.getString("foregroundImageUri")
      val baseImageUri = input.getString("baseImageUri")
      val guideImageUri = input.getString("guideImageUri")

      if (width <= 0 || height <= 0 || outputUri.isNullOrBlank() || foregroundUri.isNullOrBlank()) {
        promise.reject("factory_tiff_invalid_input", "工厂 TIFF 合成参数不完整。")
        return
      }

      val outputFile = fileFromUri(outputUri)
      outputFile.parentFile?.mkdirs()

      val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
      val canvas = Canvas(bitmap)
      canvas.drawColor(Color.WHITE)

      drawImage(canvas, baseImageUri, RectF(0f, 0f, width.toFloat(), height.toFloat()))

      if (input.hasKey("backgroundImageUri") && input.hasKey("backgroundBounds")) {
        drawImage(
          canvas,
          input.getString("backgroundImageUri"),
          rectFromMap(input.getMap("backgroundBounds")!!)
        )
      }

      drawImage(canvas, foregroundUri, rectFromMap(input.getMap("foregroundBounds")!!))
      drawImage(canvas, guideImageUri, RectF(0f, 0f, width.toFloat(), height.toFloat()))

      writeCmykTiff(bitmap, outputFile, dpi)
      bitmap.recycle()

      val result = com.facebook.react.bridge.Arguments.createMap()
      result.putString("uri", Uri.fromFile(outputFile).toString())
      result.putInt("width", width)
      result.putInt("height", height)
      result.putInt("dpi", dpi)
      result.putString("colorMode", "CMYK")
      promise.resolve(result)
    } catch (error: Throwable) {
      promise.reject("factory_tiff_failed", error.message ?: "工厂 TIFF 合成失败。", error)
    }
  }

  private fun rectFromMap(map: ReadableMap): RectF {
    val x = map.getDouble("x").toFloat()
    val y = map.getDouble("y").toFloat()
    val width = map.getDouble("width").toFloat()
    val height = map.getDouble("height").toFloat()
    return RectF(x, y, x + width, y + height)
  }

  private fun drawImage(canvas: Canvas, uri: String?, bounds: RectF) {
    if (uri.isNullOrBlank()) {
      return
    }

    val bitmap = decodeBitmap(uri) ?: return
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)
    canvas.drawBitmap(bitmap, null, bounds, paint)
    bitmap.recycle()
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
      null, "" -> File(uri).inputStream()
      else -> reactContext.contentResolver.openInputStream(parsed)
    }
  }

  private fun fileFromUri(uri: String): File {
    val parsed = Uri.parse(uri)
    return if (parsed.scheme == "file") {
      File(parsed.path ?: uri)
    } else {
      File(uri)
    }
  }

  private fun writeCmykTiff(bitmap: Bitmap, outputFile: File, dpi: Int) {
    val width = bitmap.width
    val height = bitmap.height
    val tagCount = 13
    val ifdOffset = 8
    val bitsOffset = ifdOffset + 2 + tagCount * 12 + 4
    val xResolutionOffset = bitsOffset + 8
    val yResolutionOffset = xResolutionOffset + 8
    val imageOffset = yResolutionOffset + 8
    val imageByteCount = width * height * 4

    BufferedOutputStream(FileOutputStream(outputFile)).use { output ->
      output.write(byteArrayOf(0x49, 0x49, 0x2A, 0x00))
      output.writeIntLe(ifdOffset)
      output.writeShortLe(tagCount)
      output.writeTiffEntry(256, 4, 1, width)
      output.writeTiffEntry(257, 4, 1, height)
      output.writeTiffEntry(258, 3, 4, bitsOffset)
      output.writeTiffEntry(259, 3, 1, 1)
      output.writeTiffEntry(262, 3, 1, 5)
      output.writeTiffEntry(273, 4, 1, imageOffset)
      output.writeTiffEntry(277, 3, 1, 4)
      output.writeTiffEntry(278, 4, 1, height)
      output.writeTiffEntry(279, 4, 1, imageByteCount)
      output.writeTiffEntry(282, 5, 1, xResolutionOffset)
      output.writeTiffEntry(283, 5, 1, yResolutionOffset)
      output.writeTiffEntry(284, 3, 1, 1)
      output.writeTiffEntry(296, 3, 1, 2)
      output.writeIntLe(0)

      repeat(4) {
        output.writeShortLe(8)
      }
      output.writeIntLe(dpi)
      output.writeIntLe(1)
      output.writeIntLe(dpi)
      output.writeIntLe(1)

      val rowPixels = IntArray(width)
      val cmykRow = ByteArray(width * 4)
      for (y in 0 until height) {
        bitmap.getPixels(rowPixels, 0, width, 0, y, width, 1)
        var offset = 0
        for (x in 0 until width) {
          val color = rowPixels[x]
          val red = Color.red(color)
          val green = Color.green(color)
          val blue = Color.blue(color)
          val key = 255 - max(red, max(green, blue))
          val denominator = max(1, 255 - key)
          val cyan = if (key == 255) 0 else ((255 - red - key) * 255) / denominator
          val magenta = if (key == 255) 0 else ((255 - green - key) * 255) / denominator
          val yellow = if (key == 255) 0 else ((255 - blue - key) * 255) / denominator

          cmykRow[offset] = cyan.coerceIn(0, 255).toByte()
          cmykRow[offset + 1] = magenta.coerceIn(0, 255).toByte()
          cmykRow[offset + 2] = yellow.coerceIn(0, 255).toByte()
          cmykRow[offset + 3] = key.coerceIn(0, 255).toByte()
          offset += 4
        }
        output.write(cmykRow)
      }
    }
  }

  private fun BufferedOutputStream.writeShortLe(value: Int) {
    write(value and 0xff)
    write((value shr 8) and 0xff)
  }

  private fun BufferedOutputStream.writeIntLe(value: Int) {
    write(value and 0xff)
    write((value shr 8) and 0xff)
    write((value shr 16) and 0xff)
    write((value shr 24) and 0xff)
  }

  private fun BufferedOutputStream.writeTiffEntry(tag: Int, type: Int, count: Int, value: Int) {
    writeShortLe(tag)
    writeShortLe(type)
    writeIntLe(count)
    if (type == 3 && count == 1) {
      writeShortLe(value)
      writeShortLe(0)
    } else {
      writeIntLe(value)
    }
  }
}
