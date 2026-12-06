import Testing
@testable import UITestCore

@Test func pickSingle() {
    #expect(pick([7], index: nil) == .found(7))
}

@Test func pickNone() {
    #expect(pick([Int](), index: nil) == .none)
}

@Test func pickAmbiguousFails() {
    #expect(pick([1, 2], index: nil) == .ambiguous(count: 2))
}

@Test func pickByIndex() {
    #expect(pick([1, 2], index: 2) == .found(2))
    #expect(pick([1, 2], index: 3) == .none)
}

@Test func clickPrefersASinglePressableMatchWithoutChangingIndices() {
    let supportsPress: (Int) -> Bool = { $0 == 2 }
    #expect(pickClick([1, 2, 3], index: nil, supportsPress: supportsPress) == .found(2))
    #expect(pickClick([1, 2, 3], index: 3, supportsPress: supportsPress) == .found(3))
    #expect(pickClick([1], index: nil, supportsPress: supportsPress) == .found(1))
    #expect(pickClick([1, 2], index: nil, supportsPress: { _ in true }) == .ambiguous(count: 2))
}
