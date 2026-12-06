import Foundation
import Testing

@_spi(Diagnostics) @testable import SvelteNative

#if canImport(UIKit)
    import UIKit
#endif

struct RuntimeTests {
    @Test func runsOnTheEngineThatTheEnvironmentSelects() throws {
        let runtime = try runtime(mountScript)
        let kind = runtime.evaluate { $0.evaluateScript("typeof HermesInternal")?.toString() }.flatMap(\.self)
        #expect(kind == (JavaScriptEngine.default == .hermes ? "object" : "undefined"))
    }

    @Test func runsTheTeardownChainOfALongListWithBindThisOnEveryRow() throws {
        let runtime = try runtime(mountScript)
        let depth = runtime.evaluate {
            $0.evaluateScript(
                """
                (() => {
                  let depth = 0;
                  let teardown = () => {};
                  for (let row = 0; row < 30000; row++) {
                    const original = teardown;
                    teardown = () => {
                      depth++;
                      original();
                    };
                  }
                  teardown();
                  return depth;
                })()
                """)?.toInt32()
        }
        #expect(depth == 30000)
        #expect(runtime.error == nil)
    }

    @Test func appliesCommitsFromTheBundle() throws {
        let runtime = try runtime(mountScript)
        #expect(runtime.store.root?.children.first?.name == "span")
        #expect(runtime.error == nil)
    }

    @Test func appliesAnimatedCommitsWhateverTheAnimationSays() throws {
        let runtime = try runtime(
            mountScript + """
                __nativeCommit(JSON.stringify([7, "a", 4, 2, names++, 1]), JSON.stringify({ type: "bouncy", duration: 300 }));
                __nativeCommit(JSON.stringify([7, "b", 4, 2, names++, 2]), "false");
                __nativeCommit(JSON.stringify([7, "c", 4, 2, names++, 3]), "{not json");
                __nativeCommit(JSON.stringify([7, "d", 4, 2, names++, 4]), 42);
                """)
        let attributes = runtime.store.node(2)?.attributes
        #expect(attributes?["a"] == .number(1))
        #expect(attributes?["b"] == .number(2))
        #expect(attributes?["c"] == .number(3))
        #expect(attributes?["d"] == .number(4))
        #expect(runtime.error == nil)
    }

    @Test func passesMemoryWarningsToJavaScript() throws {
        let runtime = try runtime(
            mountScript + """
                globalThis.__svelteAppEvent = (type) => attr(2, type, true);
                """)
        runtime.receiveMemoryWarning()
        runtime.settle()
        #expect(runtime.store.node(2)?.attributes["memorywarning"] == .bool(true))
    }

    @MainActor @Test func idlesOnlyOnceAQueuedCallHasRunAndItsCommitsApply() async throws {
        let runtime = try runtime(
            mountScript + """
                globalThis.__svelteAppEvent = (type) => attr(2, type, true);
                """)
        runtime.receiveMemoryWarning()
        #expect(runtime.store.node(2)?.attributes["memorywarning"] == nil)
        await runtime.idle()
        #expect(runtime.store.node(2)?.attributes["memorywarning"] == .bool(true))
        #expect(runtime.error == nil)
    }

    #if canImport(UIKit)
        @Test func listensForSystemMemoryWarnings() throws {
            let runtime = try runtime(
                mountScript + """
                    globalThis.__svelteAppEvent = (type) => attr(2, type, true);
                    """)
            NotificationCenter.default.post(name: UIApplication.didReceiveMemoryWarningNotification, object: nil)
            runtime.settle()
            #expect(runtime.store.node(2)?.attributes["memorywarning"] == .bool(true))
        }
    #endif

    @Test func holdsURLsThatArriveBeforeTheRuntimeStarts() throws {
        let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).js")
        try
            (mountScript + """
                let opened = 0;
                globalThis.__svelteAppEvent = (type, payload) => attr(2, type, [++opened, payload]);
                """).write(to: url, atomically: true, encoding: .utf8)
        let runtime = SvelteRuntime(source: .bundle(url))
        let link = try #require(URL(string: "sveltehost://todos/2"))
        runtime.open(link)
        runtime.open(link)
        runtime.start()
        runtime.settle()
        #expect(runtime.store.node(2)?.attributes["openurl"] == .array([.number(1), .string("sveltehost://todos/2")]))
    }

    @Test func reportsATrackedElementsFrameAfterLayout() throws {
        let runtime = try runtime(mountScript + #"__nativeInvoke(2, "track", "{}");"#)
        runtime.settle()
        let node = try #require(runtime.store.node(2))
        #expect(node.isMeasured)
        #expect(runtime.evaluate { $0.evaluateScript("__nativeFrame(2).length")?.toInt32() } == 0)
        runtime.measured(node, frame: CGRect(x: 16, y: 120, width: 370, height: 44))
        let frame = runtime.evaluate { $0.evaluateScript("JSON.stringify(__nativeFrame(2))")?.toString() }.flatMap(\.self)
        #expect(frame == "[16,120,370,44]")
    }

    @Test func turnsFocusAndScrollCallsIntoRequests() throws {
        let runtime = try runtime(
            mountScript + """
                __nativeCommit(JSON.stringify([1, 2, 0, 8, 0, 0, 0, 1, 2, 0, 9, 0, 0, 0]));
                __nativeInvoke(2, "focus", "{}");
                """)
        runtime.settle()
        let node = try #require(runtime.store.node(2))
        #expect(node.focusRequest.isFocused)
        runtime.evaluate {
            _ = $0.evaluateScript(
                #"__nativeInvoke(2, "blur", "{}"); __nativeInvoke(9, "scrollIntoView", JSON.stringify({ anchor: "bottom", animated: false }))"#
            )
        }
        runtime.settle()
        #expect(!node.focusRequest.isFocused)
        #expect(runtime.scrollRequest?.target == 9)
        #expect(runtime.scrollRequest?.anchor == .bottom)
        #expect(runtime.scrollRequest?.isAnimated == false)
        #expect(node.pickerRequest == 0)
        runtime.evaluate { _ = $0.evaluateScript(#"__nativeInvoke(2, "showPicker", "{}")"#) }
        runtime.settle()
        #expect(node.pickerRequest > 0)
        runtime.evaluate { _ = $0.evaluateScript(#"__nativeInvoke(8, "scrollIntoView", JSON.stringify({ anchor: "center" }))"#) }
        runtime.settle()
        #expect(runtime.scrollRequest?.target == 8)
        #expect(runtime.scrollRequest?.anchor == .center)
        #expect(runtime.scrollRequest?.isAnimated == true)
    }

    @Test func dispatchesEventsWithPayloads() throws {
        let runtime = try runtime(mountScript)
        runtime.dispatch(2, "input", "hello")
        runtime.dispatch(2, "change", 3.5)
        runtime.dispatch(2, "toggle", true)
        runtime.settle()
        let attributes = runtime.store.node(2)?.attributes
        #expect(attributes?["input"] == .string("hello"))
        #expect(attributes?["change"] == .number(3.5))
        #expect(attributes?["toggle"] == .bool(true))
    }

    @Test func appliesMessagesInOrderWhenAnActionCallsBackIntoJavaScript() throws {
        let runtime = try runtime(
            mountScript + """
                globalThis.__svelteMount = (mountId) => {
                  __nativeAction(mountId, "save", "null");
                  attr(2, "after", "B");
                };
                globalThis.__svelteNativeEvent = () => attr(2, "after", "C");
                """)
        var order: Array<String> = []
        _ = runtime.mount(
            "default", props: "{}",
            actions: [
                "save": { _ in
                    order.append(runtime.store.node(2)?.attributes["after"]?.string ?? "none")
                    runtime.emit("saved", from: "store")
                }
            ])
        #expect(order == ["none"])
        #expect(runtime.store.node(2)?.attributes["after"] == .string("C"))
        #expect(runtime.error == nil)
    }

    @Test func settlesAnEditOnTheValueThatJavaScriptKeepsWithoutShowingTheEdit() async throws {
        let runtime = try runtime(
            mountScript + """
                globalThis.__svelteDispatch = (id) => attr(id, "value", "kept");
                """)
        let node = try #require(runtime.store.node(2))
        var seen: Array<JSONValue?> = []
        runtime.edit(node, "value", to: .string("typed"), event: "input")
        seen.append(node.attributes["value"])
        for _ in 0..<5 {
            await Task.yield()
            pumpRunLoop()
            seen.append(node.attributes["value"])
        }
        #expect(seen == Array(repeating: .string("kept"), count: 6))
    }

    @Test func remembersEachUnknownInvocationMethodOnceAndIgnoresIt() throws {
        let runtime = try runtime(
            mountScript + """
                __nativeInvoke(0, "frobnicate", "{}");
                __nativeInvoke(2, "wiggle", "{}");
                __nativeInvoke(0, "frobnicate", "{}");
                __nativeInvoke(99, "wiggle", "{}");
                """)
        #expect(runtime.unknownMethods == ["frobnicate", "wiggle"])
        #expect(runtime.error == nil)
        #expect(runtime.store.node(2) != nil)
    }

    @Test func keepsAnEditThatJavaScriptAccepts() throws {
        let runtime = try runtime(mountScript)
        let node = try #require(runtime.store.node(2))
        runtime.edit(node, "input", to: .string("typed"), event: "input")
        #expect(node.attributes["input"] == .string("typed"))
    }

    @Test func callsBackOnceForEachRequestedFrame() async throws {
        let runtime = try runtime(
            mountScript + """
                let frames = 0;
                globalThis.__svelteFrame = (time) => {
                  frames++;
                  if (frames < 3) __nativeRequestFrame();
                  else attr(2, "frames", typeof time === "number" && time > 0 ? frames : -1);
                };
                __nativeRequestFrame();
                __nativeRequestFrame();
                """)
        try await eventually { runtime.store.node(2)?.attributes["frames"] == .number(3) }
    }

    @Test func runsTheDisplayLinkOnlyWhileFramesAreRequested() async throws {
        let runtime = try runtime(
            mountScript + """
                let frames = 0;
                globalThis.__svelteFrame = () => attr(2, "frames", ++frames);
                """)
        #expect(!runtime.frames.isRunning)
        runtime.evaluate { _ = $0.evaluateScript("__nativeRequestFrame()") }
        #expect(runtime.frames.isRunning)
        try await eventually { runtime.store.node(2)?.attributes["frames"] == .number(1) }
        try await eventually { !runtime.frames.isRunning }
        runtime.evaluate { _ = $0.evaluateScript("__nativeRequestFrame()") }
        try await eventually { runtime.store.node(2)?.attributes["frames"] == .number(2) }
    }

    @Test func watchesFrameGapsOnlyWhenAsked() async throws {
        let runtime = try runtime(mountScript)
        runtime.evaluate { _ = $0.evaluateScript("__nativeStats()") }
        runtime.settle()
        #expect(!runtime.frames.isRunning)
        runtime.evaluate { _ = $0.evaluateScript("__nativeWatchFrames(1000)") }
        runtime.settle()
        #expect(runtime.frames.isRunning)
        var gap = 0.0
        try await eventually {
            gap = max(gap, runtime.evaluate { $0.evaluateScript("__nativeStats().maxFrameGapMs")?.toDouble() ?? 0 } ?? 0)
            return gap > 0
        }
    }

    @Test func waitsForAnAwaitedDispatchToSettle() async throws {
        let runtime = try runtime(
            mountScript + """
                globalThis.__svelteDispatch = (id, type, payload, request) => {
                  attr(id, type, request ?? null);
                  setTimeout(() => {
                    attr(id, "done", true);
                    __nativeInvoke(id, "settled", JSON.stringify({ request }));
                  }, 30);
                };
                """)
        let start = ContinuousClock.now
        await runtime.dispatchAndWait(2, "refresh")
        #expect(ContinuousClock.now - start >= .milliseconds(25))
        #expect(runtime.store.node(2)?.attributes["done"] == .bool(true))
        #expect(runtime.store.node(2)?.attributes["refresh"]?.number != nil)
    }

    @Test func cancelsARefreshInJavaScriptWhenSwiftUICancelsIt() async throws {
        let runtime = try runtime(
            mountScript + """
                globalThis.__svelteDispatch = (id, type, payload, request) => {
                  if (type === "taskcancel") attr(id, "canceled", payload);
                  else attr(id, "started", request);
                };
                """)
        var isDone = false
        let task = Task {
            await runtime.dispatchAndWait(2, "refresh")
            isDone = true
        }
        try await eventually { runtime.store.node(2)?.attributes["started"] != nil }
        #expect(!isDone)
        task.cancel()
        await task.value
        #expect(isDone)
        #expect(runtime.store.node(2)?.attributes["canceled"] == runtime.store.node(2)?.attributes["started"])
    }

    @Test func endsAwaitedDispatchesWhenTheBundleRestarts() async throws {
        let runtime = try runtime(mountScript + "globalThis.__svelteDispatch = () => {};")
        var isDone = false
        let task = Task {
            await runtime.dispatchAndWait(2, "refresh")
            isDone = true
        }
        try await Task.sleep(for: .milliseconds(20))
        #expect(!isDone)
        runtime.reload()
        await task.value
        #expect(isDone)
    }

    @Test func runsSlowHandlersWithoutBlockingTheMainThread() throws {
        let runtime = try runtime(
            mountScript + """
                globalThis.__svelteDispatch = (id, type) => {
                  const end = __nativeNow() + 300;
                  while (__nativeNow() < end) {}
                  attr(id, type, true);
                };
                """)
        runtime.dispatch(2, "click", waits: false)
        #expect(runtime.store.node(2)?.attributes["click"] == nil)
        runtime.settle()
        #expect(runtime.store.node(2)?.attributes["click"] == .bool(true))
    }

    @Test func scrollsTheContainerToAnOffset() throws {
        let runtime = try runtime(
            mountScript + """
                __nativeCommit(JSON.stringify([1, 2, 0, 8, 0, 0, 0, 1, 2, 0, 9, 0, 0, 0]));
                """)
        runtime.settle()
        runtime.evaluate {
            _ = $0.evaluateScript(#"__nativeInvoke(2, "scrollTo", JSON.stringify({ y: 120, animated: false }))"#)
        }
        runtime.settle()
        #expect(runtime.scrollOffsetRequest?.container == 2)
        #expect(runtime.scrollOffsetRequest?.x == nil)
        #expect(runtime.scrollOffsetRequest?.y == 120)
        #expect(runtime.scrollOffsetRequest?.isAnimated == false)
    }
}
