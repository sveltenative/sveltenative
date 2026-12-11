import type {
  Descriptor,
  NativeView,
  ViewAttachment,
  ViewComponentModule,
  ViewMethods,
  ViewOptions,
  ViewSpec,
} from "./native/types.ts";
import { createRef } from "./native-types.ts";
import { webView } from "./native/web-view.ts";

export { NativeObject } from "./native/object.ts";
export type {
  PermissionDetails,
  PermissionState,
} from "./native/permissions.ts";
export type {
  Bindable,
  Event,
  Int,
  Latest,
  ModuleOptions,
  NativeModule,
  NativeView,
  Observed,
  ViewAttachment,
  ViewMethods,
  ViewOptions,
  ViewProps,
  ViewSpec,
  WebModule,
  WebValue,
} from "./native/types.ts";
export { defineModule } from "./native/web-module.ts";
export {
  openPermissionSettings,
  permissionDetails,
  requestPermission,
} from "./native/web-permissions.ts";

export function defineView<Spec extends ViewSpec>(
  name: string,
  options: ViewOptions<Spec>,
): NativeView<Spec>;
export function defineView<Spec extends ViewSpec>(
  name: string,
  options: ViewOptions<Spec>,
  _descriptor?: Descriptor,
  component?: ViewComponentModule<Spec>,
): NativeView<Spec> {
  if (component == null)
    throw new Error(
      `defineView("${name}") must be called in a *.native.ts file, which the Svelte Native Vite plugin compiles`,
    );
  const show = webView<Spec>(name, options.web);
  const attach: ViewAttachment<Spec> = Object.assign(show, {
    ref: () => createRef<ViewMethods<Spec>>(name),
    supported: true,
  });
  component.connect$(attach);
  return { attach, Component: component.default };
}
