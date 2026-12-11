final class AgendaModule: AgendaSpec {
  func people() async throws -> Double { 0 }
  func events() async throws -> Double { 0 }
  func permissionState(name: AgendaPermission) async throws -> AgendaPermissionState { .granted }
  func requestPermission(name: AgendaPermission) async throws -> AgendaPermissionState { .granted }
}
