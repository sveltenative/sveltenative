import AVFoundation
import AVKit
import Accelerate
import SvelteNativeCore
import UIKit

final class Media: Module {
  func definition() -> ModuleDefinition {
    Name("#media-views")

    View("#media", MediaView.init) {
      Events("metadata", "ready", "buffered", "time", "seeked", "ended", "error", "user", "volume", "seek", "fullscreen", "poster")
      Prop("kind") { (view: MediaView, kind: String) in view.kind = kind }
      Prop("src") { (view: MediaView, src: String) in view.load(src) }
      Prop("controls") { (view: MediaView, isShown: Bool) in view.showsControls = isShown }
      Prop("poster") { (view: MediaView, poster: String) in view.poster = poster }
      Prop("showPoster") { (view: MediaView, isShown: Bool) in view.showsPoster = isShown }
      Prop("playing") { (view: MediaView, isPlaying: Bool) in view.wantsPlaying = isPlaying }
      Prop("muted") { (view: MediaView, isMuted: Bool) in view.player.isMuted = isMuted }
      Prop("volume") { (view: MediaView, volume: Double) in view.player.volume = Float(volume) }
      Prop("rate") { (view: MediaView, rate: Double) in view.rate = Float(rate) }
      Prop("fit") { (view: MediaView, fit: String) in view.fit = fit }
      Function("seek") { (view: MediaView, time: Double) in view.seek(time) }
      Function("fullscreen") { (view: MediaView, isActive: Bool) in view.fullscreen(isActive) }
      Function("frame") { (view: MediaView, id: Double) -> MediaFrame? in view.frame(UInt32(id)) }
      OnDestroy { (view: MediaView) in view.close() }
    }
  }
}

struct MediaFrame: Encodable {
  let id: UInt32
  let width: Int
  let height: Int
}

private final class FullscreenPlayer: AVPlayerViewController {
  var onClose: () -> Void = {}

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    if isBeingDismissed || presentingViewController == nil { onClose() }
  }
}

final class MediaView: UIView, @MainActor AVPlayerViewControllerDelegate {
  let player = AVPlayer()
  private let context: ViewContext
  private let screen = AVPlayerViewController()
  private let posterView = UIImageView()
  private let bar = UIStackView()
  private let toggle = UIButton(type: .system)
  private let slider = UISlider()
  private let clock = UILabel()
  private var output: AVPlayerItemVideoOutput?
  private var lastBuffer: CVPixelBuffer?
  private var source = ""
  private var blobLoader: BlobResourceLoader?
  private var posterTask: URLSessionDataTask?
  private var timeObserver: Any?
  private var observations: Array<NSKeyValueObservation> = []
  private var itemObservations: Array<NSKeyValueObservation> = []
  private var notices: Array<NSObjectProtocol> = []
  private var hasMetadata = false
  private var isSeeking = false
  private var isScrubbing = false
  private var reported = (time: 0.0, stamp: CACurrentMediaTime(), rate: 0.0)
  private var level = 0
  private weak var presented: FullscreenPlayer?

  var kind = "video" {
    didSet { layoutKind() }
  }

  var showsControls = false {
    didSet {
      screen.showsPlaybackControls = showsControls
      bar.isHidden = !showsControls || kind != "audio"
    }
  }

  var poster = "" {
    didSet {
      if poster != oldValue { loadPoster() }
    }
  }

  var showsPoster = true {
    didSet { posterView.isHidden = !showsPoster || posterView.image == nil }
  }

  var wantsPlaying = false {
    didSet {
      guard wantsPlaying != oldValue else { return }
      apply()
    }
  }

  var rate: Float = 1 {
    didSet {
      player.defaultRate = rate
      if wantsPlaying { player.rate = rate }
    }
  }

  var fit = "contain" {
    didSet {
      let gravity: AVLayerVideoGravity = fit == "fill" ? .resize : fit == "cover" ? .resizeAspectFill : .resizeAspect
      screen.videoGravity = gravity
      posterView.contentMode = fit == "fill" ? .scaleToFill : fit == "cover" ? .scaleAspectFill : .scaleAspectFit
    }
  }

  init(context: ViewContext) {
    self.context = context
    super.init(frame: .zero)
    clipsToBounds = true
    backgroundColor = .clear
    player.automaticallyWaitsToMinimizeStalling = true
    screen.player = player
    screen.delegate = self
    screen.showsPlaybackControls = false
    screen.allowsPictureInPicturePlayback = false
    screen.view.backgroundColor = .clear
    screen.view.frame = bounds
    screen.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    addSubview(screen.view)
    posterView.frame = bounds
    posterView.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    posterView.contentMode = .scaleAspectFit
    posterView.isHidden = true
    posterView.isUserInteractionEnabled = false
    addSubview(posterView)
    buildBar()
    observePlayer()
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) {
    fatalError("init(coder:) is not supported")
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window != nil, screen.parent == nil, let parent = context.natives?.presenter() else { return }
    parent.addChild(screen)
    screen.didMove(toParent: parent)
  }

  private func buildBar() {
    toggle.setImage(UIImage(systemName: "play.fill"), for: .normal)
    toggle.addAction(UIAction { [weak self] _ in self?.togglePressed() }, for: .touchUpInside)
    slider.addAction(UIAction { [weak self] _ in self?.sliderMoved() }, for: .valueChanged)
    slider.addAction(UIAction { [weak self] _ in self?.sliderReleased() }, for: [.touchUpInside, .touchUpOutside])
    clock.font = .monospacedDigitSystemFont(ofSize: 12, weight: .regular)
    clock.text = "0:00 / 0:00"
    bar.axis = .horizontal
    bar.spacing = 8
    bar.alignment = .center
    bar.isLayoutMarginsRelativeArrangement = true
    bar.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 12)
    bar.backgroundColor = .secondarySystemBackground
    bar.layer.cornerRadius = 27
    for item in [toggle, slider, clock] as Array<UIView> { bar.addArrangedSubview(item) }
    bar.frame = bounds
    bar.autoresizingMask = [.flexibleWidth, .flexibleHeight]
    bar.isHidden = true
    addSubview(bar)
  }

  private func layoutKind() {
    screen.view.isHidden = kind == "audio"
    bar.isHidden = !showsControls || kind != "audio"
  }

  private func observePlayer() {
    observations = [
      player.observe(\.rate, options: [.new]) { [weak self] _, _ in
        Task { @MainActor in self?.rateChanged() }
      },
      player.observe(\.volume, options: [.new]) { [weak self] _, _ in
        Task { @MainActor in self?.volumeChanged() }
      },
      player.observe(\.isMuted, options: [.new]) { [weak self] _, _ in
        Task { @MainActor in self?.volumeChanged() }
      },
    ]
    timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 4), queue: .main) {
      [weak self] time in
      MainActor.assumeIsolated { self?.tick(time) }
    }
  }

  private func observe(_ item: AVPlayerItem) {
    itemObservations = [
      item.observe(\.status, options: [.new]) { [weak self] _, _ in
        Task { @MainActor in self?.statusChanged() }
      },
      item.observe(\.loadedTimeRanges, options: [.new]) { [weak self] _, _ in
        Task { @MainActor in self?.rangesChanged() }
      },
      item.observe(\.isPlaybackLikelyToKeepUp, options: [.new]) { [weak self] _, _ in
        Task { @MainActor in self?.bufferChanged() }
      },
      item.observe(\.isPlaybackBufferEmpty, options: [.new]) { [weak self] _, _ in
        Task { @MainActor in self?.bufferChanged() }
      },
    ]
    let center = NotificationCenter.default
    for notice in notices { center.removeObserver(notice) }
    notices = [
      center.addObserver(forName: AVPlayerItem.didPlayToEndTimeNotification, object: item, queue: .main) {
        [weak self] _ in
        MainActor.assumeIsolated { self?.reachedEnd() }
      },
      center.addObserver(forName: AVPlayerItem.timeJumpedNotification, object: item, queue: .main) { [weak self] _ in
        MainActor.assumeIsolated { self?.jumped() }
      },
      center.addObserver(forName: AVPlayerItem.failedToPlayToEndTimeNotification, object: item, queue: .main) {
        [weak self] _ in
        MainActor.assumeIsolated { self?.failedToEnd() }
      },
    ]
  }

  private func failedToEnd() {
    context.emit("error", ["code": 2, "message": "MEDIA_ERR_NETWORK"])
  }

  func load(_ src: String) {
    guard src != source else { return }
    source = src
    hasMetadata = false
    reported = (0, CACurrentMediaTime(), 0)
    level = 0
    lastBuffer = nil
    itemObservations = []
    guard !src.isEmpty, let url = URL(string: src) else {
      player.replaceCurrentItem(with: nil)
      return
    }
    let item: AVPlayerItem
    if let entry = Blobs.read(url) {
      let asset = AVURLAsset(url: url)
      let loader = BlobResourceLoader(entry: entry)
      asset.resourceLoader.setDelegate(loader, queue: loader.queue)
      blobLoader = loader
      item = AVPlayerItem(asset: asset)
    } else {
      blobLoader = nil
      item = AVPlayerItem(url: context.resolved(url))
    }
    let video = AVPlayerItemVideoOutput(pixelBufferAttributes: [
      kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA
    ])
    item.add(video)
    output = video
    observe(item)
    player.replaceCurrentItem(with: item)
  }

  private func statusChanged() {
    guard let item = player.currentItem else { return }
    switch item.status {
    case .readyToPlay:
      guard !hasMetadata else { return }
      hasMetadata = true
      let duration = item.duration
      let size = item.presentationSize
      context.emit("metadata", [
        "duration": duration.isIndefinite ? 0 : duration.seconds,
        "live": duration.isIndefinite,
        "width": size.width,
        "height": size.height,
      ])
      rangesChanged()
      bufferChanged()
      apply()
    case .failed:
      let error = item.error as NSError?
      let code = hasMetadata ? (error?.domain == NSURLErrorDomain ? 2 : 3) : 4
      context.emit("error", ["code": code, "message": error?.localizedDescription ?? "MEDIA_ELEMENT_ERROR: Format error"])
    default:
      break
    }
  }

  private func ranges(_ list: Array<NSValue>) -> Array<Array<Double>> {
    list.map { value in
      let range = value.timeRangeValue
      return [range.start.seconds, range.end.seconds]
    }
  }

  private func rangesChanged() {
    guard let item = player.currentItem, hasMetadata else { return }
    let loaded = ranges(item.loadedTimeRanges)
    let duration = item.duration.seconds
    let isDone = loaded.contains { $0[0] <= 0.05 && $0[1] >= duration - 0.05 }
    context.emit("buffered", ["buffered": loaded, "seekable": ranges(item.seekableTimeRanges), "done": isDone])
  }

  private func bufferChanged() {
    guard let item = player.currentItem, hasMetadata else { return }
    let next = item.isPlaybackLikelyToKeepUp || item.isPlaybackBufferFull ? 4 : item.isPlaybackBufferEmpty ? 2 : 3
    guard next != level else { return }
    level = next
    context.emit("ready", ["level": next])
  }

  private func apply() {
    guard hasMetadata else { return }
    if wantsPlaying {
      try? AVAudioSession.sharedInstance().setCategory(.playback, mode: kind == "video" ? .moviePlayback : .default)
      try? AVAudioSession.sharedInstance().setActive(true)
      player.playImmediately(atRate: rate)
    } else {
      player.pause()
    }
    updateBar()
  }

  private var isAtEnd: Bool {
    guard let item = player.currentItem, item.duration.isNumeric else { return false }
    return item.currentTime().seconds >= item.duration.seconds - 0.05
  }

  private func rateChanged() {
    updateBar()
    guard hasMetadata, !isSeeking else { return }
    if player.rate == 0, wantsPlaying, !isAtEnd, player.timeControlStatus == .paused {
      wantsPlaying = false
      context.emit("user", ["action": "pause"])
    } else if player.rate > 0, !wantsPlaying {
      wantsPlaying = true
      context.emit("user", ["action": "play"])
    }
  }

  private func volumeChanged() {
    context.emit("volume", ["volume": Double(player.volume), "muted": player.isMuted])
  }

  private func tick(_ time: CMTime) {
    guard hasMetadata, !isSeeking else { return }
    reported = (time.seconds, CACurrentMediaTime(), Double(player.rate))
    context.emit("time", ["time": time.seconds])
    updateBar()
  }

  private func reachedEnd() {
    context.emit("ended")
  }

  private func jumped() {
    guard hasMetadata, !isSeeking else { return }
    let time = player.currentTime().seconds
    let expected = reported.time + (CACurrentMediaTime() - reported.stamp) * reported.rate
    reported = (time, CACurrentMediaTime(), Double(player.rate))
    guard abs(time - expected) > 0.5 else { return }
    context.emit("seek", ["time": time])
    context.emit("seeked", ["time": time])
  }

  func seek(_ time: Double) {
    isSeeking = true
    let target = CMTime(seconds: time, preferredTimescale: 600)
    player.seek(to: target, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] isFinished in
      Task { @MainActor in
        guard let self, isFinished else { return }
        self.isSeeking = false
        self.reported = (self.player.currentTime().seconds, CACurrentMediaTime(), Double(self.player.rate))
        self.context.emit("seeked", ["time": self.player.currentTime().seconds])
        self.level = 0
        self.bufferChanged()
        self.apply()
      }
    }
  }

  func fullscreen(_ isActive: Bool) {
    if !isActive {
      presented?.dismiss(animated: true)
      return
    }
    guard presented == nil, kind == "video", let parent = context.natives?.presenter() else { return }
    let full = FullscreenPlayer()
    full.player = player
    full.modalPresentationStyle = .fullScreen
    full.onClose = { [weak self] in
      self?.screen.player = self?.player
      self?.context.emit("fullscreen", ["active": false])
    }
    presented = full
    parent.present(full, animated: true) { [weak self] in
      self?.context.emit("fullscreen", ["active": true])
    }
  }

  func frame(_ id: UInt32) -> MediaFrame? {
    guard let output, let item = player.currentItem else { return nil }
    let time = item.currentTime()
    if output.hasNewPixelBuffer(forItemTime: time), let buffer = output.copyPixelBuffer(forItemTime: time, itemTimeForDisplay: nil) {
      lastBuffer = buffer
    }
    guard let buffer = lastBuffer else { return nil }
    CVPixelBufferLockBaseAddress(buffer, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(buffer, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(buffer) else { return nil }
    let width = CVPixelBufferGetWidth(buffer)
    let height = CVPixelBufferGetHeight(buffer)
    let stride = CVPixelBufferGetBytesPerRow(buffer)
    var pixels = Array<UInt8>(repeating: 0, count: width * height * 4)
    let stored = pixels.withUnsafeMutableBytes { target -> UInt32 in
      var source = vImage_Buffer(data: base, height: vImagePixelCount(height), width: vImagePixelCount(width), rowBytes: stride)
      var destination = vImage_Buffer(
        data: target.baseAddress, height: vImagePixelCount(height), width: vImagePixelCount(width), rowBytes: width * 4)
      let order: Array<UInt8> = [2, 1, 0, 3]
      vImagePermuteChannels_ARGB8888(&source, &destination, order, vImage_Flags(kvImageNoFlags))
      return sn_canvas_put_image(id, UInt32(width), UInt32(height), target.baseAddress, width * 4)
    }
    return stored == 0 ? nil : MediaFrame(id: stored, width: width, height: height)
  }

  private func loadPoster() {
    posterTask?.cancel()
    posterView.image = nil
    posterView.isHidden = true
    guard !poster.isEmpty, let url = URL(string: poster) else { return }
    let scale = traitCollection.displayScale
    let task = URLSession.shared.dataTask(with: context.resolved(url)) { [weak self] data, _, _ in
      guard let data, let picture = Self.picture(data, scale: scale) else { return }
      Task { @MainActor in
        guard let self, self.poster == url.absoluteString else { return }
        self.posterView.image = picture.image
        self.posterView.isHidden = !self.showsPoster
        self.context.emit("poster", ["width": picture.natural.width, "height": picture.natural.height])
      }
    }
    posterTask = task
    task.resume()
  }

  private nonisolated static func picture(_ data: Data, scale: CGFloat) -> (image: UIImage, natural: CGSize)? {
    if let image = UIImage(data: data) {
      return (image, CGSize(width: image.size.width * image.scale, height: image.size.height * image.scale))
    }
    guard let vector = Vector(data),
      let image = vector.render(
        vector.natural, pixels: CGSize(width: vector.natural.width * scale, height: vector.natural.height * scale))
    else { return nil }
    return (UIImage(cgImage: image, scale: scale, orientation: .up), vector.natural)
  }

  private func togglePressed() {
    wantsPlaying.toggle()
    context.emit("user", ["action": wantsPlaying ? "play" : "pause"])
  }

  private func sliderMoved() {
    guard let item = player.currentItem, item.duration.isNumeric else { return }
    isScrubbing = true
    let time = Double(slider.value) * item.duration.seconds
    clock.text = "\(Self.format(time)) / \(Self.format(item.duration.seconds))"
  }

  private func sliderReleased() {
    guard let item = player.currentItem, item.duration.isNumeric else { return }
    isScrubbing = false
    let time = Double(slider.value) * item.duration.seconds
    context.emit("seek", ["time": time])
    seek(time)
  }

  private func updateBar() {
    guard kind == "audio" else { return }
    toggle.setImage(UIImage(systemName: wantsPlaying ? "pause.fill" : "play.fill"), for: .normal)
    guard !isScrubbing, let item = player.currentItem, item.duration.isNumeric, item.duration.seconds > 0 else { return }
    let time = player.currentTime().seconds
    slider.value = Float(time / item.duration.seconds)
    clock.text = "\(Self.format(time)) / \(Self.format(item.duration.seconds))"
  }

  private static func format(_ seconds: Double) -> String {
    let whole = Int(max(0, seconds.isFinite ? seconds : 0))
    return String(format: "%d:%02d", whole / 60, whole % 60)
  }

  func playerViewController(
    _ playerViewController: AVPlayerViewController,
    willBeginFullScreenPresentationWithAnimationCoordinator coordinator: any UIViewControllerTransitionCoordinator
  ) {
    context.emit("fullscreen", ["active": true])
  }

  func playerViewController(
    _ playerViewController: AVPlayerViewController,
    willEndFullScreenPresentationWithAnimationCoordinator coordinator: any UIViewControllerTransitionCoordinator
  ) {
    coordinator.animate(alongsideTransition: nil) { [weak self] context in
      guard !context.isCancelled else { return }
      self?.context.emit("fullscreen", ["active": false])
    }
  }

  func close() {
    posterTask?.cancel()
    presented?.dismiss(animated: false)
    player.pause()
    player.replaceCurrentItem(with: nil)
    if let timeObserver { player.removeTimeObserver(timeObserver) }
    timeObserver = nil
    observations = []
    itemObservations = []
    for notice in notices { NotificationCenter.default.removeObserver(notice) }
    notices = []
    screen.willMove(toParent: nil)
    screen.removeFromParent()
  }
}
