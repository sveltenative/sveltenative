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

public abstract class Module {
  internal var natives: Natives? = null
  internal var name = ""

  public val context: Context
    get() = natives?.context ?: error("$name is not attached to an app")

  public val activity: Activity?
    get() = natives?.activity

  public abstract fun definition(): ModuleDefinition

  public fun emit(event: String, detail: Map<String, Any?> = emptyMap()): Any? = natives?.emit(this, event, detail)
}

public class ViewContext internal constructor(
  private val natives: Natives,
  private val handle: Int,
  private val events: Set<String>,
  private val viewName: String,
) {
  public val context: Context get() = natives.context

  internal val root: SvelteNativeView get() = natives.owner

  public fun invalidateSize() {
    natives.resize(handle)
  }

  public fun emit(event: String, detail: Map<String, Any?> = emptyMap()): Any? {
    if (event !in events) {
      Log.e(TAG, "$viewName emitted $event without declaring it in Events")
      return null
    }
    return natives.send(handle, event, JSONObject(detail).toString())
  }
}

internal class NativeException(message: String) : Exception(message)

internal class FunctionDefinition(
  val sync: ((JSONArray) -> String)?,
  val async: (suspend (JSONArray) -> String)?,
)

internal class ViewFunction(
  val sync: ((View, JSONArray) -> String)?,
  val async: (suspend (View, JSONArray) -> String)?,
)

internal class ViewDefinition(val name: String, val create: (ViewContext) -> View) {
  internal val props = HashMap<String, (View, Any?) -> Unit>()
  internal val functions = HashMap<String, ViewFunction>()
  internal val events = HashSet<String>()
  internal val destroys = ArrayList<(View) -> Unit>()
}

public class ViewDefinitionBuilder<V : View> internal constructor(private val definition: ViewDefinition) {
  public fun Events(vararg names: String) {
    definition.events.addAll(names)
  }

  @PublishedApi
  internal fun prop(name: String, type: KType, set: (V, Any?) -> Unit) {
    definition.props[name] = { view, value ->
      @Suppress("UNCHECKED_CAST")
      set(view as V, convert(value, type))
    }
  }

  public inline fun <reified T> Prop(name: String, noinline set: (V, T) -> Unit): Unit =
    prop(name, typeOf<T>()) { view, value -> set(view, value as T) }

  public fun OnDestroy(body: (V) -> Unit) {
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

  public fun <R> Function(name: String, body: (V) -> R): Unit =
    function(name, emptyList()) { view, _ -> body(view) }

  public inline fun <reified A, R> Function(name: String, noinline body: (V, A) -> R): Unit =
    function(name, listOf(typeOf<A>())) { view, args -> body(view, args[0] as A) }

  public inline fun <reified A, reified B, R> Function(name: String, noinline body: (V, A, B) -> R): Unit =
    function(name, listOf(typeOf<A>(), typeOf<B>())) { view, args -> body(view, args[0] as A, args[1] as B) }

  public inline fun <reified A, reified B, reified C, R> Function(name: String, noinline body: (V, A, B, C) -> R): Unit =
    function(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>())) { view, args -> body(view, args[0] as A, args[1] as B, args[2] as C) }

  public inline fun <reified A, reified B, reified C, reified D, R> Function(name: String, noinline body: (V, A, B, C, D) -> R): Unit =
    function(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>(), typeOf<D>())) { view, args -> body(view, args[0] as A, args[1] as B, args[2] as C, args[3] as D) }

  public fun <R> AsyncFunction(name: String, body: suspend (V) -> R): Unit =
    asyncFunction(name, emptyList()) { view, _ -> body(view) }

  public inline fun <reified A, R> AsyncFunction(name: String, noinline body: suspend (V, A) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>())) { view, args -> body(view, args[0] as A) }

  public inline fun <reified A, reified B, R> AsyncFunction(name: String, noinline body: suspend (V, A, B) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>())) { view, args -> body(view, args[0] as A, args[1] as B) }

  public inline fun <reified A, reified B, reified C, R> AsyncFunction(name: String, noinline body: suspend (V, A, B, C) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>())) { view, args -> body(view, args[0] as A, args[1] as B, args[2] as C) }

  public inline fun <reified A, reified B, reified C, reified D, R> AsyncFunction(name: String, noinline body: suspend (V, A, B, C, D) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>(), typeOf<D>())) { view, args -> body(view, args[0] as A, args[1] as B, args[2] as C, args[3] as D) }
}

public class ModuleDefinition internal constructor() {
  internal var name = ""
  internal val functions = HashMap<String, FunctionDefinition>()
  internal val events = HashSet<String>()
  internal val starts = HashMap<String, () -> Unit>()
  internal val stops = HashMap<String, () -> Unit>()
  internal val creates = ArrayList<() -> Unit>()
  internal val destroys = ArrayList<() -> Unit>()
  internal val views = ArrayList<ViewDefinition>()
}

public fun ModuleDefinition(body: ModuleDefinitionBuilder.() -> Unit): ModuleDefinition =
  ModuleDefinition().also { ModuleDefinitionBuilder(it).body() }

public class ModuleDefinitionBuilder internal constructor(private val definition: ModuleDefinition) {
  public fun Name(name: String) {
    definition.name = name
  }

  public fun Events(vararg names: String) {
    definition.events.addAll(names)
  }

  public fun OnStartObserving(event: String, body: () -> Unit) {
    definition.starts[event] = body
  }

  public fun OnStopObserving(event: String, body: () -> Unit) {
    definition.stops[event] = body
  }

  public fun OnCreate(body: () -> Unit) {
    definition.creates.add(body)
  }

  public fun OnDestroy(body: () -> Unit) {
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

  public fun <R> Function(name: String, body: () -> R): Unit =
    function(name, emptyList()) { body() }

  public inline fun <reified A, R> Function(name: String, noinline body: (A) -> R): Unit =
    function(name, listOf(typeOf<A>())) { body(it[0] as A) }

  public inline fun <reified A, reified B, R> Function(name: String, noinline body: (A, B) -> R): Unit =
    function(name, listOf(typeOf<A>(), typeOf<B>())) { body(it[0] as A, it[1] as B) }

  public inline fun <reified A, reified B, reified C, R> Function(name: String, noinline body: (A, B, C) -> R): Unit =
    function(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>())) { body(it[0] as A, it[1] as B, it[2] as C) }

  public inline fun <reified A, reified B, reified C, reified D, R> Function(name: String, noinline body: (A, B, C, D) -> R): Unit =
    function(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>(), typeOf<D>())) { body(it[0] as A, it[1] as B, it[2] as C, it[3] as D) }

  public fun <R> AsyncFunction(name: String, body: suspend () -> R): Unit =
    asyncFunction(name, emptyList()) { body() }

  public inline fun <reified A, R> AsyncFunction(name: String, noinline body: suspend (A) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>())) { body(it[0] as A) }

  public inline fun <reified A, reified B, R> AsyncFunction(name: String, noinline body: suspend (A, B) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>())) { body(it[0] as A, it[1] as B) }

  public inline fun <reified A, reified B, reified C, R> AsyncFunction(name: String, noinline body: suspend (A, B, C) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>())) { body(it[0] as A, it[1] as B, it[2] as C) }

  public inline fun <reified A, reified B, reified C, reified D, R> AsyncFunction(name: String, noinline body: suspend (A, B, C, D) -> R): Unit =
    asyncFunction(name, listOf(typeOf<A>(), typeOf<B>(), typeOf<C>(), typeOf<D>())) { body(it[0] as A, it[1] as B, it[2] as C, it[3] as D) }

  public fun <V : View> View(name: String, create: (ViewContext) -> V, body: ViewDefinitionBuilder<V>.() -> Unit = {}) {
    val view = ViewDefinition(name, create)
    ViewDefinitionBuilder<V>(view).body()
    definition.views.add(view)
  }
}

private const val TAG = "SvelteNative"

public fun registerModules(vararg modules: () -> Module) {
  Natives.registered.addAll(modules)
}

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
