import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?
    ) -> Bool {
        let window = UIWindow(frame: UIScreen.main.bounds)
        let controller = RunningController()
        window.rootViewController = controller
        controller.health.launch()
        window.makeKeyAndVisible()
        self.window = window
        return true
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        (window?.rootViewController as? RunningController)?.health.visible()
    }
}

final class BundledPages: NSObject, WKURLSchemeHandler {
    private let mimeTypes = [
        "html": "text/html", "js": "text/javascript", "css": "text/css",
        "svg": "image/svg+xml", "woff2": "font/woff2", "png": "image/png"
    ]

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, url.host == "app" else {
            task.didFailWithError(URLError(.badURL))
            return
        }
        let name = url.path == "/" || url.path.isEmpty ? "index.html" : String(url.path.dropFirst())
        let isAsset = name.range(
            of: #"^assets/[A-Za-z0-9_.-]+\.(js|css|woff2|png)$"#,
            options: .regularExpression
        ) != nil
        guard name == "index.html" || name == "favicon.svg" || name == "favicon-winter.svg" || isAsset,
              let base = Bundle.main.resourceURL,
              let data = try? Data(contentsOf: base.appendingPathComponent("Web").appendingPathComponent(name)),
              let mime = mimeTypes[(name as NSString).pathExtension],
              let response = HTTPURLResponse(
                  url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                  headerFields: ["Content-Type": mime, "Access-Control-Allow-Origin": "*"]
              ) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

final class RunningController: UIViewController, WKNavigationDelegate {
    #if DEBUG && targetEnvironment(simulator)
    private let service = URL(string: "http://localhost:4187/")!
    #else
    private let service = URL(string: "https://master-running.com/")!
    #endif
    lazy var health = AppleHealth(service: service)
    private let demoURL = URL(string: "virgin42-demo://app/")!
    private let stack = UIStackView()
    private var page: WKWebView?
    private var demo = false

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.09, green: 0.11, blue: 0.19, alpha: 1)
        stack.axis = .vertical
        stack.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(stack)
        let area = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            stack.topAnchor.constraint(equalTo: area.topAnchor),
            stack.leadingAnchor.constraint(equalTo: area.leadingAnchor),
            stack.trailingAnchor.constraint(equalTo: area.trailingAnchor),
            stack.bottomAnchor.constraint(equalTo: area.bottomAnchor)
        ])
        health.send = { [weak self] event, detail in
            guard let self, !self.demo, let web = self.page, let active = web.url,
                  self.isService(active), JSONSerialization.isValidJSONObject(detail),
                  let data = try? JSONSerialization.data(withJSONObject: detail),
                  let json = String(data: data, encoding: .utf8) else { return }
            if event == "virgin42-health-status" {
                web.evaluateJavaScript("window.virgin42HealthStatus=\(json);window.dispatchEvent(new Event('virgin42-health-status'))")
            } else {
                web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('virgin42-health',{detail:\(json)}))")
            }
        }
        load(demonstration: false)
    }

    private func isService(_ url: URL) -> Bool {
        url.scheme == service.scheme && url.host == service.host && url.port == service.port
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === page && !demo, let url = webView.url, isService(url) {
            webView.evaluateJavaScript("window.masterRunningLanguage=true;document.documentElement.lang") { result, _ in
                if let value = result as? String { setMasterLanguage(value) }
            }
            health.visible()
        }
    }

    private func clear() {
        page?.navigationDelegate = nil
        page?.stopLoading()
        page = nil
        for child in stack.arrangedSubviews {
            stack.removeArrangedSubview(child)
            child.removeFromSuperview()
        }
    }

    private func button(_ text: String, action: @escaping () -> Void) -> UIButton {
        let button = UIButton(type: .system)
        button.configuration = .filled()
        button.setTitle(text, for: .normal)
        button.addAction(UIAction { _ in action() }, for: .touchUpInside)
        return button
    }

    private func load(demonstration: Bool) {
        clear()
        demo = demonstration
        if demo {
            stack.addArrangedSubview(button(mrText("К аккаунту MasterRunning", "Go to MasterRunning account")) { [weak self] in
                self?.load(demonstration: false)
            })
        }
        let config = WKWebViewConfiguration()
        let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
        config.applicationNameForUserAgent = "Virgin42-iOS/" + version
        config.setURLSchemeHandler(BundledPages(), forURLScheme: "virgin42-demo")
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        stack.addArrangedSubview(web)
        page = web
        web.load(URLRequest(url: demo ? demoURL : service))
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if let link = action.request.url,
           let value = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "nativeLanguage" })?.value {
            decisionHandler(.cancel)
            guard !demo, webView === page, action.sourceFrame.isMainFrame, action.targetFrame?.isMainFrame == true,
                  let active = webView.url, isService(active), isService(link) else { return }
            setMasterLanguage(value)
            return
        }
        if let link = action.request.url, let items = URLComponents(url: link, resolvingAgainstBaseURL: false)?.queryItems,
           items.contains(where: { $0.name == "nativeHealthSync" }) {
            decisionHandler(.cancel)
            guard !demo, webView === page, action.navigationType == .linkActivated,
                  action.sourceFrame.isMainFrame, action.targetFrame?.isMainFrame == true,
                  let active = webView.url, isService(active), isService(link) else { return }
            health.action(link, presenter: self)
            return
        }
        let root = demo ? demoURL : service
        let base = root.path.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        if !demo, action.navigationType == .linkActivated, action.sourceFrame.securityOrigin.host == root.host, let link=action.request.url, link.scheme == "https", let h=link.host, (["yandex.ru","2gis.ru","www.openstreetmap.org","runc.run","goldenringrun.ru","www.strava.com"].contains(h) || h.hasSuffix(".runc.run") || h.hasSuffix(".coros.com") || (h==root.host && URLComponents(url:link,resolvingAgainstBaseURL:false)?.queryItems?.contains(where:{$0.name=="externalSync" && $0.value=="1"})==true)) { UIApplication.shared.open(link);decisionHandler(.cancel);return }
        if !demo, root.host == "master-running.com", action.targetFrame?.isMainFrame == true,
           action.request.httpMethod == "GET", let link = action.request.url,
           link.absoluteString.range(of: #"^https://vergin42\.ru/api/auth/move/check\?k=[a-zA-Z0-9_-]{43}$"#, options: .regularExpression) != nil {
            decisionHandler(.allow); return
        }
        guard let url = action.request.url, url.scheme == root.scheme,
              url.host == root.host, url.port == root.port,
              base.isEmpty || url.path == "/" + base || url.path.hasPrefix("/" + base + "/")
        else { decisionHandler(.cancel); return }
        decisionHandler(.allow)
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if !demo, webView === page, response.isForMainFrame,
           let http = response.response as? HTTPURLResponse, http.statusCode >= 400 {
            decisionHandler(.cancel)
            showFailure()
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        handleFailure(in: webView, error: error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        handleFailure(in: webView, error: error)
    }

    private func handleFailure(in webView: WKWebView, error: Error) {
        if webView === page, !demo, (error as NSError).code != NSURLErrorCancelled {
            showFailure()
        }
    }

    private func showFailure() {
        clear()
        let panel = UIStackView()
        panel.axis = .vertical
        panel.spacing = 15
        panel.alignment = .center
        let top = UIView()
        let bottom = UIView()
        let title = UILabel()
        title.text = mrText("Сервер MasterRunning недоступен", "MasterRunning server unavailable")
        title.textColor = .white
        panel.addArrangedSubview(top)
        panel.addArrangedSubview(title)
        panel.addArrangedSubview(button(mrText("Повторить подключение", "Retry connection")) { [weak self] in
            self?.load(demonstration: false)
        })
        panel.addArrangedSubview(button(mrText("Открыть демонстрацию", "Open demo")) { [weak self] in
            self?.load(demonstration: true)
        })
        panel.addArrangedSubview(bottom)
        top.heightAnchor.constraint(equalTo: bottom.heightAnchor).isActive = true
        stack.addArrangedSubview(panel)
    }
}

private func setMasterLanguage(_ language: String) {
    if language == "ru" || language == "en" { UserDefaults.standard.set(language, forKey: "masterrunning.language") }
}

func mrText(_ russian: String, _ english: String) -> String {
    UserDefaults.standard.string(forKey: "masterrunning.language") == "en" ? english : russian
}
