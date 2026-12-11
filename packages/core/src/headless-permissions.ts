import type {
  PermissionControls,
  PermissionState,
} from "./native/permissions.ts";

export class HeadlessPermissions implements PermissionControls {
  readonly #states = new Map<string, PermissionState>();
  readonly prompted: Array<string> = [];
  settingsOpened = 0;
  changed: ((name: string | null) => void) | null = null;

  set(name: string, state: PermissionState): void {
    this.#states.set(name, state);
    this.changed?.(name);
  }

  state(name: string, fallback: PermissionState): PermissionState {
    return this.#states.get(name) ?? fallback;
  }

  request(name: string, fallback: PermissionState): PermissionState {
    this.prompted.push(name);
    return this.state(name, fallback);
  }

  openSettings(): void {
    this.settingsOpened += 1;
  }
}
