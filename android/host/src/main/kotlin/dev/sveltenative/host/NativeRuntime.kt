package dev.sveltenative.host

import com.facebook.soloader.nativeloader.NativeLoader
import com.facebook.soloader.nativeloader.SystemDelegate

internal interface NativeHost {
    fun onCommit(json: ByteArray, animation: ByteArray?, hasCompletion: Boolean, completion: Int)
    fun onInvoke(id: Int, method: ByteArray, json: ByteArray)
    fun onAction(mountId: Int, name: ByteArray, json: ByteArray)
    fun onLog(level: ByteArray, message: ByteArray)
    fun onRequestFrame()
    fun onReportError(message: ByteArray)
    fun onEnvironment(): ByteArray
    fun onStorageLoad(): ByteArray
    fun onStorageSave(json: ByteArray)
    fun onSchedule(id: Int, delayMs: Double)
}

internal object NativeRuntime {
    init {
        if (!NativeLoader.isInitialized()) NativeLoader.init(SystemDelegate())
        System.loadLibrary("svelte_native")
    }

    external fun create(host: NativeHost, protocol: Int): Long
    external fun destroy(handle: Long)
    external fun now(handle: Long): Double
    external fun evaluate(handle: Long, bytecode: ByteArray): ByteArray?
    external fun mount(handle: Long, argumentsJson: ByteArray): ByteArray?
    external fun call(handle: Long, name: ByteArray, argumentsJson: ByteArray): ByteArray?
    external fun fireTimer(handle: Long, id: Int): ByteArray?
    external fun bundle(handle: Long): ByteArray
    external fun counters(handle: Long): ByteArray
    external fun threadInstructions(): Long
}

public fun threadInstructions(): Long = NativeRuntime.threadInstructions()
