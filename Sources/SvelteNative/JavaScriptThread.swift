import Foundation
import Synchronization

nonisolated final class JavaScriptThread: SerialExecutor {
    private final class Call<Value: Sendable>: Sendable {
        private let body: Mutex<(@Sendable () -> Value)?>
        let value = Mutex<Value?>(nil)

        init(_ body: @escaping @Sendable () -> Value) {
            self.body = Mutex(body)
        }

        func run() {
            guard let body = body.withLock({ $0.take() }) else { return }
            let result = body()
            value.withLock { $0 = result }
        }
    }

    private let runLoop = Mutex<CFRunLoop?>(nil)
    private let stopped = DispatchQueue(label: "SvelteNative.JavaScript.stopped", attributes: .initiallyInactive)
    let waits = Atomic(0)

    init(name: String) {
        let ready = DispatchSemaphore(value: 0)
        let thread = Thread { [self] in
            runLoop.withLock { $0 = CFRunLoopGetCurrent() }
            RunLoop.current.add(Port(), forMode: .default)
            ready.signal()
            CFRunLoopRun()
        }
        thread.name = name
        thread.qualityOfService = .userInteractive
        thread.stackSize = 8 << 20
        thread.start()
        ready.wait()
    }

    var isCurrent: Bool {
        runLoop.withLock { loop in loop.map { CFEqual($0, CFRunLoopGetCurrent()) } ?? false }
    }

    @discardableResult
    func perform(_ block: @escaping @Sendable () -> Void) -> Bool {
        runLoop.withLock { loop in
            guard let loop else { return false }
            CFRunLoopPerformBlock(loop, CFRunLoopMode.commonModes.rawValue) { autoreleasepool(invoking: block) }
            CFRunLoopWakeUp(loop)
            return true
        }
    }

    func performAndWait<T: Sendable>(_ body: @Sendable () -> T) -> T {
        if isCurrent { return body() }
        waits.add(1, ordering: .relaxed)
        return withoutActuallyEscaping(body) { body in
            let call = Call(body)
            let done = DispatchSemaphore(value: 0)
            let isScheduled = perform {
                call.run()
                done.signal()
            }
            guard isScheduled else { preconditionFailure("The JavaScript thread stopped before it ran a call.") }
            done.wait()
            guard let value = call.value.withLock({ $0.take() }) else {
                preconditionFailure("The JavaScript thread finished a call without a result.")
            }
            return value
        }
    }

    func performAndWait<T: Sendable>(within limit: Duration, _ body: @escaping @Sendable () -> T) -> T? {
        if isCurrent { return body() }
        waits.add(1, ordering: .relaxed)
        let call = Call(body)
        let alarm = Alarm()
        let isScheduled = perform {
            call.run()
            alarm.ring()
        }
        guard isScheduled else { preconditionFailure("The JavaScript thread stopped before it ran a call.") }
        guard alarm.wait(within: limit) else { return nil }
        return call.value.withLock { $0.take() }
    }

    func stop() {
        runLoop.withLock { loop in
            guard let current = loop else { return }
            loop = nil
            CFRunLoopPerformBlock(current, CFRunLoopMode.commonModes.rawValue) { [stopped] in
                CFRunLoopStop(current)
                stopped.activate()
            }
            CFRunLoopWakeUp(current)
        }
    }

    func enqueue(_ job: consuming ExecutorJob) {
        let job = UnownedJob(job)
        let executor = asUnownedSerialExecutor()
        guard !perform({ job.runSynchronously(on: executor) }) else { return }
        stopped.async { job.runSynchronously(on: executor) }
    }

    func checkIsolated() {
        precondition(isCurrent, "Expected to be on the JavaScript thread.")
    }
}

nonisolated private final class Alarm: Sendable {
    private static let rung: UInt64 = 1
    private static let timeUp: UInt64 = 2
    private let queue = kqueue()
    private let isOpen = Mutex(true)
    private let fallback = DispatchSemaphore(value: 0)

    init() {
        guard queue >= 0 else { return }
        var event = kevent64_s(
            ident: Self.rung, filter: Int16(EVFILT_USER), flags: UInt16(EV_ADD | EV_CLEAR), fflags: 0, data: 0, udata: 0,
            ext: (0, 0))
        _ = kevent64(queue, &event, 1, nil, 0, 0, nil)
    }

    func ring() {
        isOpen.withLock { isOpen in
            guard isOpen else { return }
            guard queue >= 0 else {
                fallback.signal()
                return
            }
            var event = kevent64_s(
                ident: Self.rung, filter: Int16(EVFILT_USER), flags: 0, fflags: UInt32(NOTE_TRIGGER), data: 0, udata: 0,
                ext: (0, 0))
            _ = kevent64(queue, &event, 1, nil, 0, 0, nil)
        }
    }

    func wait(within limit: Duration) -> Bool {
        defer {
            isOpen.withLock { isOpen in
                isOpen = false
                if queue >= 0 { close(queue) }
            }
        }
        let nanoseconds = max(0, Int64(limit / .nanoseconds(1)))
        guard queue >= 0 else { return fallback.wait(timeout: .now() + .nanoseconds(Int(nanoseconds))) == .success }
        var timer = kevent64_s(
            ident: Self.timeUp, filter: Int16(EVFILT_TIMER), flags: UInt16(EV_ADD | EV_ONESHOT),
            fflags: UInt32(NOTE_NSECONDS | NOTE_CRITICAL), data: nanoseconds, udata: 0, ext: (0, 0))
        var fired = kevent64_s()
        var count = kevent64(queue, &timer, 1, &fired, 1, 0, nil)
        while count < 0, errno == EINTR { count = kevent64(queue, nil, 0, &fired, 1, 0, nil) }
        return count > 0 && fired.ident == Self.rung
    }
}
