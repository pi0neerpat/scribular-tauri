import AppKit
import Foundation
import WebKit

struct Job: Decodable {
  let id: String
  let url: String
  let outPng: String
  let outStylesJson: String?
  let width: Double
  let height: Double
  let scale: Double?
  let pageZoom: Double?
  let waitReadyExpr: String?
  let cropSelector: String?
  let styleSelectors: [String: String]?
  let timeoutMs: Int?
  let settleMs: Int?
}

struct JobBatch: Decodable {
  let jobs: [Job]
}

struct JobReport: Encodable {
  let id: String
  let ok: Bool
  let outPng: String
  let pixelWidth: Int?
  let pixelHeight: Int?
  let elapsedMs: Int
  let error: String?
}

final class Runner: NSObject, WKNavigationDelegate {
  private let jobs: [Job]
  private let window: NSWindow
  private var webView: WKWebView?
  private var index = 0
  private var currentJob: Job?
  private var jobStart = Date()
  private var reports: [JobReport] = []
  private var finishedNav = false

  init(jobs: [Job]) {
    self.jobs = jobs
    self.window = NSWindow(
      contentRect: NSRect(x: -12000, y: -12000, width: 1000, height: 1000),
      styleMask: [.borderless],
      backing: .buffered,
      defer: false
    )
    self.window.isOpaque = false
    self.window.hasShadow = false
    self.window.backgroundColor = .clear
    super.init()
  }

  func start() {
    window.orderBack(nil)
    runNext()
  }

  private func runNext() {
    if index >= jobs.count {
      let encoder = JSONEncoder()
      encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
      if let data = try? encoder.encode(reports), let text = String(data: data, encoding: .utf8) {
        print(text)
      }
      let allOk = reports.allSatisfy(\.ok)
      exit(allOk ? 0 : 1)
    }

    let job = jobs[index]
    index += 1
    currentJob = job
    jobStart = Date()
    finishedNav = false

    // Give cropped pages (such as mockup.html) enough viewport width/height so
    // responsive scale wrappers render at 1:1 and the target element is fully visible.
    let viewWidth = job.cropSelector != nil ? max(job.width + 160, 1040) : job.width
    let viewHeight = job.cropSelector != nil ? max(job.height + 520, 1100) : job.height
    let frame = NSRect(x: 0, y: 0, width: viewWidth, height: viewHeight)
    window.setFrame(NSRect(x: -12000, y: -12000, width: viewWidth, height: viewHeight), display: false)

    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    let wv = WKWebView(frame: frame, configuration: config)
    if let zoom = job.pageZoom { wv.pageZoom = zoom }
    wv.navigationDelegate = self
    wv.setValue(false, forKey: "drawsBackground")
    window.contentView = wv
    self.webView = wv

    guard let url = URL(string: job.url) else {
      finishJob(ok: false, width: nil, height: nil, error: "Invalid URL: \(job.url)")
      return
    }

    if url.isFileURL {
      let readAccess = url.deletingLastPathComponent().deletingLastPathComponent()
      wv.loadFileURL(url, allowingReadAccessTo: readAccess)
    } else {
      wv.load(URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15))
    }
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    guard webView === self.webView, let job = currentJob, !finishedNav else { return }
    finishedNav = true
    waitUntilReady(job: job, deadline: Date().addingTimeInterval(Double(job.timeoutMs ?? 8000) / 1000.0))
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    guard webView === self.webView else { return }
    finishJob(ok: false, width: nil, height: nil, error: "Navigation failed: \(error.localizedDescription)")
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    guard webView === self.webView else { return }
    finishJob(ok: false, width: nil, height: nil, error: "Provisional navigation failed: \(error.localizedDescription)")
  }

  private func waitUntilReady(job: Job, deadline: Date) {
    guard let wv = self.webView else { return }
    guard let expr = job.waitReadyExpr, !expr.isEmpty else {
      settleAndCapture(job: job)
      return
    }

    let js = "({ ready: Boolean(\(expr)), error: window.__PREVIEW_ERROR__ ? String(window.__PREVIEW_ERROR__) : '' })"
    wv.evaluateJavaScript(js) { [weak self] result, error in
      guard let self = self, self.currentJob?.id == job.id else { return }
      if let error = error {
        self.finishJob(ok: false, width: nil, height: nil, error: "waitReadyExpr JS failed (\(expr)): \(error.localizedDescription)")
        return
      }
      if let dict = result as? [String: Any] {
        if let errStr = dict["error"] as? String, !errStr.isEmpty {
          self.finishJob(ok: false, width: nil, height: nil, error: "Preview error: \(errStr)")
          return
        }
        if let ready = dict["ready"] as? Bool, ready {
          self.settleAndCapture(job: job)
          return
        }
      }
      if Date() >= deadline {
        self.finishJob(ok: false, width: nil, height: nil, error: "Timed out waiting for ready expression: \(expr)")
      } else {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.025) {
          self.waitUntilReady(job: job, deadline: deadline)
        }
      }
    }
  }

  private func settleAndCapture(job: Job) {
    let settle = Double(job.settleMs ?? 60) / 1000.0
    DispatchQueue.main.asyncAfter(deadline: .now() + settle) { [weak self] in
      guard let self = self, self.currentJob?.id == job.id, let wv = self.webView else { return }
      wv.evaluateJavaScript("window.__PREVIEW_ERROR__ || ''") { [weak self] errVal, _ in
        guard let self = self, self.currentJob?.id == job.id else { return }
        if let errStr = errVal as? String, !errStr.isEmpty {
          self.finishJob(ok: false, width: nil, height: nil, error: "Preview error: \(errStr)")
          return
        }
        self.extractStylesIfRequested(job: job) { styleError in
          guard self.currentJob?.id == job.id else { return }
          if let styleError = styleError {
            self.finishJob(ok: false, width: nil, height: nil, error: styleError)
            return
          }
          self.resolveCropRect(job: job) { rect, rectError in
            guard self.currentJob?.id == job.id else { return }
            if let rectError = rectError {
              self.finishJob(ok: false, width: nil, height: nil, error: rectError)
              return
            }
            self.captureSnapshot(job: job, rect: rect)
          }
        }
      }
    }
  }

  private func extractStylesIfRequested(job: Job, completion: @escaping (String?) -> Void) {
    guard let outPath = job.outStylesJson, let wv = self.webView else {
      completion(nil)
      return
    }
    let selectors = job.styleSelectors ?? [:]
    guard let selData = try? JSONSerialization.data(withJSONObject: selectors),
          let selJson = String(data: selData, encoding: .utf8) else {
      completion("Failed to encode styleSelectors")
      return
    }

    let js = """
    (() => {
      const selectors = \(selJson);
      const props = [
        'fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'color',
        'backgroundColor', 'borderColor', 'padding', 'margin', 'borderRadius', 'border', 'boxShadow'
      ];
      const out = {};
      for (const [role, selector] of Object.entries(selectors)) {
        const el = document.querySelector(selector);
        if (!el) { out[role] = null; continue; }
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const entry = {
          selector,
          tag: el.tagName.toLowerCase(),
          text: (el.textContent || '').trim().slice(0, 80),
          width: Math.round(r.width * 10) / 10,
          height: Math.round(r.height * 10) / 10,
          rect: {
            x: Math.round(r.x * 10) / 10,
            y: Math.round(r.y * 10) / 10,
            width: Math.round(r.width * 10) / 10,
            height: Math.round(r.height * 10) / 10
          }
        };
        for (const p of props) entry[p] = cs[p];
        out[role] = entry;
      }
      return JSON.stringify(out, null, 2);
    })()
    """

    wv.evaluateJavaScript(js) { result, error in
      if let error = error {
        completion("Style extraction JS failed: \(error.localizedDescription)")
        return
      }
      guard let jsonText = result as? String else {
        completion("Style extraction returned non-string result")
        return
      }
      let url = URL(fileURLWithPath: outPath)
      do {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try jsonText.write(to: url, atomically: true, encoding: .utf8)
        completion(nil)
      } catch {
        completion("Failed to write styles JSON (\(outPath)): \(error.localizedDescription)")
      }
    }
  }

  private func resolveCropRect(job: Job, completion: @escaping (CGRect, String?) -> Void) {
    let defaultRect = CGRect(x: 0, y: 0, width: job.width, height: job.height)
    guard let selector = job.cropSelector, !selector.isEmpty, let wv = self.webView else {
      completion(defaultRect, nil)
      return
    }
    guard let encoded = try? JSONEncoder().encode(selector),
          let selLiteral = String(data: encoded, encoding: .utf8) else {
      completion(defaultRect, "Failed to encode cropSelector")
      return
    }
    let js = """
    (() => {
      const el = document.querySelector(\(selLiteral));
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })()
    """
    wv.evaluateJavaScript(js) { result, error in
      if let error = error {
        completion(defaultRect, "cropSelector JS failed: \(error.localizedDescription)")
        return
      }
      guard let dict = result as? [String: Any],
            let x = dict["x"] as? Double,
            let y = dict["y"] as? Double,
            let w = dict["width"] as? Double,
            let h = dict["height"] as? Double,
            w > 0, h > 0 else {
        completion(defaultRect, "cropSelector matched no visible element: \(selector)")
        return
      }
      completion(CGRect(x: x, y: y, width: w, height: h), nil)
    }
  }

  private func captureSnapshot(job: Job, rect: CGRect) {
    guard let wv = self.webView else { return }
    let scale = job.scale ?? 2.0
    let backing = max(1.0, Double(window.backingScaleFactor))
    let snapConfig = WKSnapshotConfiguration()
    snapConfig.rect = rect
    snapConfig.snapshotWidth = NSNumber(value: Double(rect.width) * max(1.0, scale / backing))

    wv.takeSnapshot(with: snapConfig) { [weak self] image, error in
      guard let self = self, self.currentJob?.id == job.id else { return }
      if let error = error {
        self.finishJob(ok: false, width: nil, height: nil, error: "takeSnapshot failed: \(error.localizedDescription)")
        return
      }
      guard let image = image else {
        self.finishJob(ok: false, width: nil, height: nil, error: "takeSnapshot returned nil image")
        return
      }

      let pxW = max(1, Int(round(rect.width * scale)))
      let pxH = max(1, Int(round(rect.height * scale)))
      guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: pxW,
        pixelsHigh: pxH,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
      ) else {
        self.finishJob(ok: false, width: nil, height: nil, error: "Failed to allocate bitmap")
        return
      }
      rep.size = NSSize(width: rect.width, height: rect.height)

      NSGraphicsContext.saveGraphicsState()
      NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
      NSGraphicsContext.current?.imageInterpolation = .high
      image.draw(
        in: NSRect(x: 0, y: 0, width: rect.width, height: rect.height),
        from: .zero,
        operation: .copy,
        fraction: 1.0
      )
      NSGraphicsContext.restoreGraphicsState()

      guard let png = rep.representation(using: .png, properties: [:]) else {
        self.finishJob(ok: false, width: nil, height: nil, error: "PNG encoding failed")
        return
      }

      let outUrl = URL(fileURLWithPath: job.outPng)
      do {
        try FileManager.default.createDirectory(at: outUrl.deletingLastPathComponent(), withIntermediateDirectories: true)
        try png.write(to: outUrl, options: .atomic)
        self.finishJob(ok: true, width: pxW, height: pxH, error: nil)
      } catch {
        self.finishJob(ok: false, width: nil, height: nil, error: "Failed to write PNG: \(error.localizedDescription)")
      }
    }
  }

  private func finishJob(ok: Bool, width: Int?, height: Int?, error: String?) {
    if let job = currentJob {
      let elapsedMs = Int(round(Date().timeIntervalSince(jobStart) * 1000))
      reports.append(JobReport(
        id: job.id,
        ok: ok,
        outPng: job.outPng,
        pixelWidth: width,
        pixelHeight: height,
        elapsedMs: elapsedMs,
        error: error
      ))
    }
    webView?.navigationDelegate = nil
    webView = nil
    currentJob = nil
    DispatchQueue.main.async { self.runNext() }
  }
}

func main() {
  let args = CommandLine.arguments
  guard let flagIdx = args.firstIndex(of: "--jobs"), flagIdx + 1 < args.count else {
    fputs("Usage: wkshot --jobs <jobs.json>\n", stderr)
    exit(2)
  }
  let jobsPath = args[flagIdx + 1]
  guard let data = try? Data(contentsOf: URL(fileURLWithPath: jobsPath)),
        let batch = try? JSONDecoder().decode(JobBatch.self, from: data) else {
    fputs("Failed to read or parse jobs JSON at \(jobsPath)\n", stderr)
    exit(2)
  }

  let app = NSApplication.shared
  app.setActivationPolicy(.prohibited)

  let runner = Runner(jobs: batch.jobs)
  DispatchQueue.main.async { runner.start() }
  withExtendedLifetime(runner) {
    app.run()
  }
}

main()
