package dev.sveltenative.example

import androidx.compose.material3.Slider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.AbstractComposeView
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import dev.sveltenative.ViewContext
import kotlin.math.roundToInt

class SliderView(private val events: ViewContext) : AbstractComposeView(events.context) {
  var value by mutableFloatStateOf(0f)
  var min by mutableFloatStateOf(0f)
  var max by mutableFloatStateOf(100f)
  var step by mutableFloatStateOf(1f)
  var label by mutableStateOf("")

  fun reset() {
    value = min
    events.emit("change", mapOf("value" to min.toDouble()))
  }

  @Composable
  override fun Content() {
    val upper = maxOf(min, max)
    val steps = if (step > 0f) ((upper - min) / step).roundToInt() - 1 else 0
    Slider(
      value = value.coerceIn(min, upper),
      onValueChange = {
        value = it
        events.emit("change", mapOf("value" to it.toDouble()))
      },
      valueRange = min..upper,
      steps = steps.coerceAtLeast(0),
      modifier = Modifier.semantics { contentDescription = label },
    )
  }
}
