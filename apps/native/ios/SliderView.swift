import SvelteNative
import SwiftUI

@MainActor
@Observable
final class SliderModel {
  var value = 0.0
  var min = 0.0
  var max = 100.0
  var step = 1.0
  var label = ""
  @ObservationIgnored var onChange: (Double) -> Void = { _ in }
}

struct SliderContent: View {
  let model: SliderModel

  var body: some View {
    let value = Binding(
      get: { model.value },
      set: { next in
        model.value = next
        model.onChange(next)
      })
    let range = model.min...Swift.max(model.min, model.max)
    Group {
      if model.step > 0 {
        Slider(value: value, in: range, step: model.step)
      } else {
        Slider(value: value, in: range)
      }
    }
    .accessibilityLabel(model.label)
  }
}

final class SliderView: UIView {
  let model: SliderModel
  private let hosting: HostingView<SliderContent>

  init(context: ViewContext) {
    let model = SliderModel()
    self.model = model
    hosting = HostingView(SliderContent(model: model))
    super.init(frame: .zero)
    model.onChange = { value in context.emit("change", ["value": value]) }
    addSubview(hosting)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override var intrinsicContentSize: CGSize {
    hosting.intrinsicContentSize
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    hosting.frame = bounds
  }

  func reset() {
    model.value = model.min
    model.onChange(model.min)
  }
}
