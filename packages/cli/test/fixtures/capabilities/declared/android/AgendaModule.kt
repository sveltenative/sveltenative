package dev.sveltenative.declared

import dev.sveltenative.specs.AgendaPermission
import dev.sveltenative.specs.AgendaPermissionState
import dev.sveltenative.specs.AgendaSpec

class AgendaModule : AgendaSpec() {
  override suspend fun people(): Double = 0.0

  override suspend fun events(): Double = 0.0

  override suspend fun permissionState(name: AgendaPermission) = AgendaPermissionState.Granted

  override suspend fun requestPermission(name: AgendaPermission) = AgendaPermissionState.Granted
}
