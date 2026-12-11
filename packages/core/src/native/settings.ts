import host from "./permissions.native.ts";
import { permissionControls } from "./permissions.ts";

export async function openPermissionSettings(): Promise<void> {
  const controls = permissionControls();
  if (controls == null) await host.openSettings();
  else controls.openSettings();
}
