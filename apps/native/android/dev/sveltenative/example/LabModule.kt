package dev.sveltenative.example

import dev.sveltenative.specs.LabSpec
import dev.sveltenative.specs.ProbeSpec

class LabModule : LabSpec() {
  override fun spawn(label: String): ProbeSpec = Probe(label)

  override fun weigh(probes: List<ProbeSpec>): Int = probes.sumOf { it.hits }
}
