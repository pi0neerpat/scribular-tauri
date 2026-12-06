public enum PickResult<T> {
    case found(T)
    case none
    case ambiguous(count: Int)
}

extension PickResult: Equatable where T: Equatable {}

/// `index` is 1-based, matching the `click ... index N` script syntax.
public func pick<T>(_ matches: [T], index: Int?) -> PickResult<T> {
    if let index {
        return matches.indices.contains(index - 1) ? .found(matches[index - 1]) : .none
    }
    switch matches.count {
    case 0: return .none
    case 1: return .found(matches[0])
    case let count: return .ambiguous(count: count)
    }
}

public func pickPress<T>(_ matches: [T], isEnabled: (T) -> Bool, supportsPress: (T) -> Bool) -> PickResult<T> {
    pick(matches.filter { isEnabled($0) && supportsPress($0) }, index: nil)
}

public func pickClick<T>(_ matches: [T], index: Int?, supportsPress: (T) -> Bool) -> PickResult<T> {
    let result = pick(matches, index: index)
    if case .ambiguous = result,
       case .found(let pressable) = pick(matches.filter(supportsPress), index: nil) {
        return .found(pressable)
    }
    return result
}
