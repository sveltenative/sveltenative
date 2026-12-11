import {
  CompositionEvent,
  ContentVisibilityAutoStateChangeEvent,
  FocusEvent,
  FormDataEvent,
  HashChangeEvent,
  InputEvent,
  KeyboardEvent,
  MediaQueryListEvent,
  MouseEvent,
  PageTransitionEvent,
  PointerEvent,
  PopStateEvent,
  SnapEvent,
  SubmitEvent,
  ToggleEvent,
  Touch,
  TouchEvent,
  TouchList,
  UIEvent,
  WheelEvent,
} from "./events.ts";
import { idl } from "./idl.ts";

for (const type of [
  UIEvent,
  MouseEvent,
  PointerEvent,
  Touch,
  TouchList,
  TouchEvent,
  FocusEvent,
  InputEvent,
  CompositionEvent,
  ContentVisibilityAutoStateChangeEvent,
  SnapEvent,
  SubmitEvent,
  FormDataEvent,
  ToggleEvent,
  PopStateEvent,
  HashChangeEvent,
  MediaQueryListEvent,
  PageTransitionEvent,
])
  idl(type);
idl(KeyboardEvent, {
  DOM_KEY_LOCATION_STANDARD: 0,
  DOM_KEY_LOCATION_LEFT: 1,
  DOM_KEY_LOCATION_RIGHT: 2,
  DOM_KEY_LOCATION_NUMPAD: 3,
});
idl(WheelEvent, { DOM_DELTA_PIXEL: 0, DOM_DELTA_LINE: 1, DOM_DELTA_PAGE: 2 });
