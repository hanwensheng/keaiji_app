package com.keaiji.factorytiff

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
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
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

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

        val bitmap = Bitmap.createBitmap(knifeBitmap.width, knifeBitmap.height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG or Paint.DITHER_FLAG)

        // 出血图水平垂直居中,不铺满,四周留白可接受。
        val left = ((knifeBitmap.width - designBitmap.width) / 2f).coerceAtLeast(0f)
        val top = ((knifeBitmap.height - designBitmap.height) / 2f).coerceAtLeast(0f)
        canvas.drawBitmap(
          designBitmap,
          null,
          RectF(left, top, left + designBitmap.width, top + designBitmap.height),
          paint
        )
        designBitmap.recycle()

        // 定位图覆盖在最上层(透明底,只露出四个定位点)。
        canvas.drawBitmap(
          knifeBitmap,
          null,
          RectF(0f, 0f, knifeBitmap.width.toFloat(), knifeBitmap.height.toFloat()),
          paint
        )
        knifeBitmap.recycle()

        Log.i(tag, "write png start output=${outputFile.absolutePath}")
        val success = FileOutputStream(outputFile).use { stream ->
          bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)
        }
        bitmap.recycle()
        if (!success) {
          throw IOException("工厂图 PNG 编码失败。")
        }
        Log.i(tag, "compose success bytes=${outputFile.length()} output=${outputFile.absolutePath}")

        val result = Arguments.createMap()
        result.putString("uri", Uri.fromFile(outputFile).toString())
        result.putInt("width", knifeBitmap.width)
        result.putInt("height", knifeBitmap.height)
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
}
