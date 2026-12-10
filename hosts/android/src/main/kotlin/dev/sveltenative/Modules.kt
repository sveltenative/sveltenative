package dev.sveltenative

import android.app.Activity
import android.content.Context
import android.util.Log
import android.view.View
import org.json.JSONArray
import org.json.JSONObject
import kotlin.reflect.KClass
import kotlin.reflect.KType
import kotlin.reflect.typeOf

abstract class Module {
  internal var natives: Natives? = null
  internal var name = ""

  val context: Context
    get() = natives?.context ?: error("$name is not attached to a SvelteNativeView")

  val activity: Activity?
    get() = natives?.activity

  abstract fun definition(): ModuleDefinition

  fun emit(event: String, detail: Map<String, Any?> = emptyMap()): Any? = natives?.emit(this, event, detail)
}

class ViewContext internal constructor(
  private val natives: Natives,
  private val handle: Int,
  private val events: Set<String>,
  private val viewName: String,
) {
  val context: Context get() = natives.context

  internal val root: SvelteNativeView get() = natives.owner

  fun invalidateSize() = natives.resize(handle)

  fun emit(event: String, detail: Map<String, Any?> = emptyMap()): Any? {
    if (event !in events) {
      Log.e(TAG, "$viewName emitted $event without declaring it in Events")
      return null
    }
    return natives.send(handle, event, JSONObject(detail).toString())
  }
}

class NativeException(message: String) : Exception(message)

internal class FunctionDefinition(
  val sync: ((JSONArray) -> String)?,
  val async: (suspend (JSONArray) -> String)?,
)

internal class ViewFunction(
  val sync: ((View, JSONArray) -> String)?,
  val async: (suspend (View, JSONArray) -> String)?,
)

class ViewDefinition internal constructor(val name: String, internal val create: (ViewContext) -> View) {
  internal val props = HashMap<String, (View, Any?) -> Unit>()
  internal val functions = HashMap<String, ViewFunction>()
  internal val events = HashSet<String>()
  internal val destroys = ArrayList<(View) -> Unit>()
}

class ViewDefinitionBuilder<V : View> internal constructor(private val definition: ViewDefinition) {
  fun Events(vararg names: String) {
    definition.events.addAll(names)
  }

  @PublishedApi
  internal fun prop(name: String, type: KType, set: (V, Any?) -> Unit) {
    definition.props[name] = { view, value ->
      @Suppress("UNCHECKED_CAST")
      set(view as V, convert(value, type))
    }
  }

  inline fun <reified T> Prop(name: String, noinline set: (V, T) -> Unit) =
    prop(name, typeOf<T>()) { view, value -> set(view, value as T) }

  fun OnDestroy(body: (V) -> Unit) {
    @Suppress("UNCHECKED_CAST")
    definition.destroys.add { body(it as V) }
  }

  @PublishedApi
  internal fun function(name: String, types: List<KType>, body: (V, List<Any?>) -> Any?) {
    @Suppress("UNCHECKED_CAST")
    definition.functions[name] = ViewFunction({ view, args -> encode(body(view as V, decode(args, types))) }, null)
  }

  @PublishedApi
  internal fun asyncFunction(name: String, types: List<KType>, body: suspend (V, List<Any?>) -> Any?) {
    @Suppress("UNCHECKED_CAST")
    definition.functions[name] = ViewFunction(null) { view, args -> encode(body(view as V, decode(args, types))) }
  }

  fun <R> Function(name: String, body: (V) -> R) = function(name, emptyList()) { view, _ -> body(view) }

  inline fun <reified A, R> Function(name: String, noinline body: (V, A) -> R) =
    function(name, listOf(typeOf<A>())) { view, args -> body(view, args[0] as A) }

  inline fun <reified A, reified B, R> Function(name: String, noinline body: (V, A, B) -> R) =
    function(name, listOf(typeOf<A>(), typeOf<B>())) { view, args -> body(view, args[0] as A, args[1] as B) }

  fun <R> AsyncFunction(name: String, body: suspend (V) -> R) = asyncFunction(name, emptyList()) { view, _ -> body(view) }

  inline fun <reified A, R> AsyncFunction(name: String, noinline body: suspend (V, A) -> R) =
    asyncFunction(name, listOf(typeOf<A>())) { view, args -> body(view, args[0] as A) }

  inline fun <reified A, reified B, R> AsyncFunction(name: String, noinline body: suspend (V, A, B) -> R) =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>())) { view, args -> body(view, args[0] as A, args[1] as B) }
}

class ModuleDefinition internal constructor() {
  internal var name = ""
  internal val functions = HashMap<String, FunctionDefinition>()
  internal val events = HashSet<String>()
  internal val starts = HashMap<String, () -> Unit>()
  internal val stops = HashMap<String, () -> Unit>()
  internal val creates = ArrayList<() -> Unit>()
  internal val destroys = ArrayList<() -> Unit>()
  internal val views = ArrayList<ViewDefinition>()
}

fun ModuleDefinition(body: ModuleDefinitionBuilder.() -> Unit): ModuleDefinition =
  ModuleDefinition().also { ModuleDefinitionBuilder(it).body() }

class ModuleDefinitionBuilder internal constructor(private val definition: ModuleDefinition) {
  fun Name(name: String) {
    definition.name = name
  }

  fun Events(vararg names: String) {
    definition.events.addAll(names)
  }

  fun OnStartObserving(event: String, body: () -> Unit) {
    definition.starts[event] = body
  }

  fun OnStopObserving(event: String, body: () -> Unit) {
    definition.stops[event] = body
  }

  fun OnCreate(body: () -> Unit) {
    definition.creates.add(body)
  }

  fun OnDestroy(body: () -> Unit) {
    definition.destroys.add(body)
  }

  @PublishedApi
  internal fun function(name: String, types: List<KType>, body: (List<Any?>) -> Any?) {
    definition.functions[name] = FunctionDefinition({ encode(body(decode(it, types))) }, null)
  }

  @PublishedApi
  internal fun asyncFunction(name: String, types: List<KType>, body: suspend (List<Any?>) -> Any?) {
    definition.functions[name] = FunctionDefinition(null) { encode(body(decode(it, types))) }
  }

  fun <R> Function(name: String, body: () -> R) = function(name, emptyList()) { body() }

  inline fun <reified A, R> Function(name: String, noinline body: (A) -> R) =
    function(name, listOf(typeOf<A>())) { body(it[0] as A) }

  inline fun <reified A, reified B, R> Function(name: String, noinline body: (A, B) -> R) =
    function(name, listOf(typeOf<A>(), typeOf<B>())) { body(it[0] as A, it[1] as B) }

  inline fun <reified A, reified B, reified C, R> Function(name: String, noinline body: (A, B, C) -> R) =
    function(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>())) { body(it[0] as A, it[1] as B, it[2] as C) }

  fun <R> AsyncFunction(name: String, body: suspend () -> R) = asyncFunction(name, emptyList()) { body() }

  inline fun <reified A, R> AsyncFunction(name: String, noinline body: suspend (A) -> R) =
    asyncFunction(name, listOf(typeOf<A>())) { body(it[0] as A) }

  inline fun <reified A, reified B, R> AsyncFunction(name: String, noinline body: suspend (A, B) -> R) =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>())) { body(it[0] as A, it[1] as B) }

  inline fun <reified A, reified B, reified C, R> AsyncFunction(name: String, noinline body: suspend (A, B, C) -> R) =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>())) { body(it[0] as A, it[1] as B, it[2] as C) }

  fun <V : View> View(name: String, create: (ViewContext) -> V, body: ViewDefinitionBuilder<V>.() -> Unit = {}) {
    val view = ViewDefinition(name, create)
    ViewDefinitionBuilder<V>(view).body()
    definition.views.add(view)
  }
}

private const val TAG = "SvelteNative"

internal fun decode(arguments: JSONArray, types: List<KType>): List<Any?> =
  types.mapIndexed { index, type ->
    try {
      convert(if (index < arguments.length()) arguments.opt(index) else null, type)
    } catch (error: NativeException) {
      throw NativeException("argument ${index + 1} ${error.message}")
    }
  }

@PublishedApi
internal fun convert(value: Any?, type: KType): Any? {
  val raw = if (value == JSONObject.NULL) null else value
  if (raw == null) {
    if (type.isMarkedNullable) return null
    throw NativeException("is missing; expected ${name(type)}")
  }
  val classifier = type.classifier as? KClass<*> ?: return raw
  val converted: Any? =
    when (classifier) {
      Any::class -> plain(raw)
      String::class -> raw as? String
      Boolean::class -> raw as? Boolean
      Int::class -> (raw as? Number)?.toDouble()?.takeIf { it % 1.0 == 0.0 }?.toInt()
      Long::class -> (raw as? Number)?.toDouble()?.takeIf { it % 1.0 == 0.0 }?.toLong()
      Double::class -> (raw as? Number)?.toDouble()
      Float::class -> (raw as? Number)?.toFloat()
      JSONObject::class -> raw as? JSONObject
      JSONArray::class -> raw as? JSONArray
      List::class, Collection::class, Iterable::class -> {
        val element = type.arguments.firstOrNull()?.type
        (raw as? JSONArray)?.let { array -> List(array.length()) { convert(array.opt(it), element ?: typeOf<Any?>()) } }
      }
      Map::class -> {
        val element = type.arguments.getOrNull(1)?.type
        (raw as? JSONObject)?.let { obj -> obj.keys().asSequence().associateWith { convert(obj.opt(it), element ?: typeOf<Any?>()) } }
      }
      else -> raw.takeIf { classifier.isInstance(it) }
    }
  return converted ?: throw NativeException("is not a ${name(type)}")
}

private fun name(type: KType) = (type.classifier as? KClass<*>)?.simpleName ?: type.toString()

internal fun plain(value: Any?): Any? =
  when (value) {
    null, JSONObject.NULL -> null
    is JSONObject -> value.keys().asSequence().associateWith { plain(value.opt(it)) }
    is JSONArray -> List(value.length()) { plain(value.opt(it)) }
    else -> value
  }

internal fun encode(value: Any?): String =
  when (val wrapped = if (value is Unit) null else JSONObject.wrap(value)) {
    null, JSONObject.NULL -> "null"
    is String -> JSONObject.quote(wrapped)
    is Number -> JSONObject.numberToString(wrapped)
    else -> wrapped.toString()
  }

internal fun decodeJSON(text: String): Any? =
  if (text.isEmpty()) null else plain(JSONArray("[$text]").opt(0))
