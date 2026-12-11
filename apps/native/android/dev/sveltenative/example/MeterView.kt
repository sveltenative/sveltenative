package dev.sveltenative.example

import android.annotation.SuppressLint
import android.content.Context
import android.widget.ProgressBar
import dev.sveltenative.specs.MeterChanges
import dev.sveltenative.specs.MeterEvents
import dev.sveltenative.specs.MeterPing
import dev.sveltenative.specs.MeterProps
import dev.sveltenative.specs.MeterViewSpec
import kotlin.math.roundToInt

@SuppressLint("ViewConstructor")
class MeterView(context: Context, private val events: MeterEvents) :
  ProgressBar(context, null, android.R.attr.progressBarStyleHorizontal),
  MeterViewSpec {
  init {
    max = 100
  }

  override fun update(props: MeterProps, changed: MeterChanges) {
    if (changed.level) progress = props.level.roundToInt()
    if (changed.label) contentDescription = props.label
  }

  override fun ping(): Int = events.pinged(MeterPing(progress.toDouble())) ?: -1

  override suspend fun currentWidth(): Double = width / resources.displayMetrics.density.toDouble()
}
