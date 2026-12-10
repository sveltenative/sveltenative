package dev.sveltenative

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.util.Log
import android.view.View
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

private const val TAG = "SvelteNative"
private const val SETTLE = "#settle"
private const val SIZE = "#size"

internal class Natives(private val owner: SvelteNativeView) {
  private class Loaded(val instance: Module, val definition: ModuleDefinition) {
    val handles = HashSet<Int>()
    val observers = HashMap<String, Int>()
  }

  private class Hosted(val view: View, val node: Int, val definition: ViewDefinition)

  val context: Context get() = owner.context

  val activity: Activity?
    get() {
      var current: Context? = owner.context
      while (current is ContextWrapper) {
        if (current is Activity) return current
        current = current.baseContext
      }
      return null
    }

  private var loaded: List<Loaded>? = null
  private val modules = HashMap<String, Loaded>()
  private val bound = HashMap<Int, Loaded>()
  private val definitions = HashMap<String, ViewDefinition>()
  private val hosted = HashMap<Int, Hosted>()
  private val nodes = HashMap<Int, Int>()
  private var scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

  private fun load() {
    if (loaded != null) return
    val all = ArrayList<Loaded>()
    for (factory in listOf<() -> Module>(::Frames, ::Canvases, ::Media) + registered) {
      val instance = factory()
      instance.natives = this
      val definition = instance.definition()
      instance.name = definition.name
      val entry = Loaded(instance, definition)
      all.add(entry)
      if (modules.put(definition.name, entry) != null) Log.e(TAG, "two modules are named ${definition.name}")
      for (view in definition.views) definitions[view.name] = view
    }
    loaded = all
    for (entry in all) for (body in entry.definition.creates) body()
  }

  fun call(handle: Int, name: String, method: String, json: String): String {
    load()
    return when (method) {
      "has" -> (name in definitions).toString()
      "hasModule" -> (name in modules).toString()
      "module" -> {
        val entry = modules[name] ?: return ""
        entry.handles.add(handle)
        bound[handle] = entry
        "true"
      }
      "call" -> {
        hosted[handle]?.let { return invoke(it, handle, JSONObject(json)) }
        val entry = bound[handle] ?: return error("$name is not connected")
        invoke(entry, handle, JSONObject(json))
      }
      "observe", "unobserve" -> {
        val entry = bound[handle] ?: return ""
        observe(entry, JSONObject(json).optString("event"), method == "observe")
        ""
      }
      "create" -> create(handle, name, JSONObject(json))
      "update" -> {
        val entry = hosted[handle] ?: return ""
        apply(JSONObject(json), entry)
        measure(entry.view)
      }
      "destroy" -> {
        destroy(handle)
        ""
      }
      else -> ""
    }
  }

  private fun error(message: String) = JSONObject().put("error", message).toString()

  private fun invoke(entry: Loaded, handle: Int, request: JSONObject): String {
    val fn = request.optString("fn")
    val label = "${entry.definition.name}.$fn"
    val function = entry.definition.functions[fn] ?: return error("${entry.definition.name} has no function $fn")
    val arguments = request.optJSONArray("args") ?: JSONArray()
    function.sync?.let { return run(label) { it(arguments) } }
    val async = function.async ?: return error("$label could not start")
    return track(handle, request, label, Dispatchers.Default) { async(arguments) }
  }

  private fun invoke(entry: Hosted, handle: Int, request: JSONObject): String {
    val fn = request.optString("fn")
    val label = "${entry.definition.name}.$fn"
    val function = entry.definition.functions[fn] ?: return error("${entry.definition.name} has no function $fn")
    val arguments = request.optJSONArray("args") ?: JSONArray()
    function.sync?.let { return run(label) { it(entry.view, arguments) } }
    val async = function.async ?: return error("$label could not start")
    return track(handle, request, label, Dispatchers.Main) { async(entry.view, arguments) }
  }

  private fun run(label: String, body: () -> String): String =
    try {
      "{\"value\":${body()}}"
    } catch (failure: Exception) {
      error("$label: ${failure.message}")
    }

  private fun track(
    handle: Int,
    request: JSONObject,
    label: String,
    dispatcher: CoroutineDispatcher,
    work: suspend () -> String,
  ): String {
    val id = request.opt("id")
    scope.launch(dispatcher) {
      val detail = JSONObject().put("id", id)
      try {
        detail.put("value", JSONArray("[${work()}]").opt(0))
      } catch (failure: Exception) {
        detail.put("error", "$label: ${failure.message}")
      }
      withContext(Dispatchers.Main) { send(handle, SETTLE, detail.toString()) }
    }
    return "{\"pending\":true}"
  }

  private fun observe(entry: Loaded, event: String, starting: Boolean) {
    val count = entry.observers[event] ?: 0
    val next = maxOf(0, count + if (starting) 1 else -1)
    entry.observers[event] = next
    if (count == 0 && next == 1) entry.definition.starts[event]?.invoke()
    if (count == 1 && next == 0) entry.definition.stops[event]?.invoke()
  }

  private fun create(handle: Int, name: String, request: JSONObject): String {
    val definition = definitions[name]
    if (definition == null || !request.has("node")) {
      Log.e(TAG, "no native view is named $name")
      return ""
    }
    val node = request.getInt("node")
    val view = definition.create(ViewContext(this, handle, definition.events, name))
    val entry = Hosted(view, node, definition)
    hosted[handle] = entry
    nodes[node] = handle
    apply(request.optJSONObject("props") ?: JSONObject(), entry)
    owner.embed(node)
    if (view.isAttachedToWindow) return measure(view)
    view.addOnAttachStateChangeListener(
      object : View.OnAttachStateChangeListener {
        override fun onViewAttachedToWindow(attached: View) {
          attached.removeOnAttachStateChangeListener(this)
          attached.post { resize(handle) }
        }

        override fun onViewDetachedFromWindow(detached: View) = Unit
      },
    )
    return ""
  }

  private fun measure(view: View): String {
    if (!view.isAttachedToWindow) return ""
    val unspecified = View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED)
    view.measure(unspecified, unspecified)
    view.requestLayout()
    val density = view.resources.displayMetrics.density
    return JSONObject()
      .put("width", view.measuredWidth / density.toDouble())
      .put("height", view.measuredHeight / density.toDouble())
      .toString()
  }

  fun resize(handle: Int) {
    val entry = hosted[handle] ?: return
    val size = measure(entry.view)
    if (size.isNotEmpty()) send(handle, SIZE, size)
  }

  private fun apply(props: JSONObject, entry: Hosted) {
    for (key in props.keys()) {
      val set = entry.definition.props[key] ?: continue
      try {
        set(entry.view, props.opt(key))
      } catch (failure: Exception) {
        Log.e(TAG, "${entry.definition.name}.$key: ${failure.message}")
      }
    }
  }

  private fun destroy(handle: Int) {
    val entry = hosted.remove(handle) ?: return
    if (nodes[entry.node] == handle) nodes.remove(entry.node)
    owner.embed(entry.node)
    (entry.view.parent as? android.view.ViewGroup)?.removeView(entry.view)
    for (body in entry.definition.destroys) body(entry.view)
  }

  fun view(node: Int): View? = nodes[node]?.let { hosted[it]?.view }

  fun send(handle: Int, event: String, json: String): Any? = decodeJSON(owner.nativeEvent(handle, event, json))

  fun emit(module: Module, event: String, detail: Map<String, Any?>): Any? {
    val entry = modules[module.name]?.takeIf { it.instance === module } ?: return null
    if (event !in entry.definition.events) {
      Log.e(TAG, "${module.name} emitted $event without declaring it in Events")
      return null
    }
    val json = JSONObject(detail).toString()
    var result: Any? = null
    for (handle in entry.handles.toList()) result = send(handle, event, json) ?: result
    return result
  }

  fun destroy() {
    scope.cancel()
    scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    for (handle in hosted.keys.toList()) destroy(handle)
    for (entry in loaded ?: emptyList()) {
      for ((event, count) in entry.observers) if (count > 0) entry.definition.stops[event]?.invoke()
      for (body in entry.definition.destroys) body()
      entry.instance.natives = null
    }
    loaded = null
    modules.clear()
    bound.clear()
    definitions.clear()
  }

  companion object {
    val registered = ArrayList<() -> Module>()
  }
}
