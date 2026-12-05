struct PendingInputs {
    private var queue: Array<(id: Int, text: String)> = []
    private var sent: [Int: String] = [:]

    mutating func hold(_ text: String, for id: Int) {
        if let index = queue.firstIndex(where: { $0.id == id }) {
            queue[index].text = text
        } else {
            queue.append((id, text))
        }
    }

    func contains(_ id: Int) -> Bool {
        queue.contains { $0.id == id }
    }

    mutating func discard(_ id: Int) {
        queue.removeAll { $0.id == id }
    }

    mutating func forget(_ id: Int) {
        discard(id)
        sent[id] = nil
    }

    func isStaleEcho(_ value: String, of id: Int) -> Bool {
        contains(id) && sent[id] == value
    }

    mutating func next(skipping isHeld: (Int) -> Bool) -> (id: Int, text: String)? {
        guard let index = queue.firstIndex(where: { !isHeld($0.id) }) else { return nil }
        let input = queue.remove(at: index)
        sent[input.id] = input.text
        return input
    }

    mutating func keep(where isKept: (Int) -> Bool) {
        queue.removeAll { !isKept($0.id) }
        sent = sent.filter { isKept($0.key) }
    }
}

extension SvelteRuntime {
    func edit(_ node: Node, _ name: String, to value: JSONValue, event: String, payload: ScriptArgument? = nil) {
        guard node.attributes[name] != value else { return }
        node.setOwnAttribute(name, value)
        store.markEdited(node.id, name)
        dispatch(node.id, event, argument: payload ?? .json(value), waits: true)
    }

    func commit(_ node: Node, _ name: String, to value: JSONValue) {
        guard node.attributes[name] != value else { return }
        node.setOwnAttribute(name, value)
        for event in ["input", "change"] { dispatch(node.id, event, argument: .json(value), waits: true) }
    }

    func deferInput(_ id: Int, _ text: String) {
        holdInput(id, text)
    }

    func sendInput(_ id: Int, _ text: String) {
        holdInput(id, text)
        flushInputs()
    }

    private func holdInput(_ id: Int, _ text: String) {
        inputs.hold(text, for: id)
        guard store.isPrerendered(id) else { return }
        store.markEdited(id, "value")
        heldInputs.insert(id)
    }

    func flushInput(_ id: Int) {
        if inputs.contains(id) { flushInputs() }
    }

    func queueInputs() {
        guard isCurrent else {
            inputs.keep(where: store.isPrerendered)
            return
        }
        while let (id, text) = inputs.next(skipping: store.isPrerendered) {
            call("__svelteDispatch", [JSONValue(id), "input", .string(text)], waits: false)
        }
    }

    func flushInputs() {
        queueInputs()
        sendQueuedCalls(within: Self.typingLimit)
    }
}
