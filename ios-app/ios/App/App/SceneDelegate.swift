import UIKit
import WebKit
import Capacitor

/// SBLift's web view: Capacitor's bridge plus the native touches the site can't do itself.
class MainViewController: CAPBridgeViewController {
    /// A link that arrived before the web view was ready (cold start from a Universal Link or sblift:// URL).
    var pendingURL: URL?

    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        bridge?.registerPluginInstance(SBLiftNativePlugin())
        bridge?.registerPluginInstance(SBLiftLiveActivityPlugin())
        guard let webView = webView else { return }
        // Edge-swipe back/forward through the site's own history, like Safari.
        webView.allowsBackForwardNavigationGestures = true
        // The site is dark-only: never show a white frame while a page paints.
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 15 / 255, green: 19 / 255, blue: 29 / 255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        showLaunchCover(over: webView)
    }

    /// True once Capacitor has started loading its start page (super.viewDidLoad).
    private var started = false

    override func viewDidLoad() {
        super.viewDidLoad() // Capacitor loads the start page (server.url) here.
        started = true
        // Cold start from a link: load it instead, unless it is the start page (e.g. the workout Live Activity opens
        // /training, which is already loading). Loading it again would throw away the first load and start over.
        if let url = pendingURL {
            pendingURL = nil
            if let start = bridge?.config.appStartServerURL, Self.samePage(url, start) { return }
            webView?.load(URLRequest(url: url))
        }
    }

    // MARK: Launch cover
    // The launch screen (SBLift mark on navy) stays up until the first page has loaded, instead of a fixed timer
    // that either cuts away to an empty frame on a slow connection or holds the user up on a fast one.
    private var launchCover: UIView?
    private var loadingObservation: NSKeyValueObservation?

    private func showLaunchCover(over webView: WKWebView) {
        guard launchCover == nil,
              let cover = UIStoryboard(name: "LaunchScreen", bundle: nil).instantiateInitialViewController()?.view else { return }
        cover.frame = view.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(cover)
        launchCover = cover
        loadingObservation = webView.observe(\.isLoading, options: [.new]) { [weak self] webView, _ in
            guard !webView.isLoading, webView.url != nil else { return }
            // A beat for the first paint after the load event.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { self?.hideLaunchCover() }
        }
        // Never hold the app behind the cover: offline and error pages show by then too.
        DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in self?.hideLaunchCover() }
    }

    private func hideLaunchCover() {
        loadingObservation?.invalidate()
        loadingObservation = nil
        guard let cover = launchCover else { return }
        launchCover = nil
        UIView.animate(withDuration: 0.2, animations: { cover.alpha = 0 }, completion: { _ in cover.removeFromSuperview() })
    }

    /// Show a page of the site in the app (only ever the site's own origin; see SceneDelegate.siteURL).
    /// While the app is running (e.g. a tap on the workout Live Activity): already on that page, nothing happens;
    /// otherwise the site switches pages in place (its `sblift:open` listener, like tapping a link), and only a
    /// site without that listener (or one that is still loading) gets a full page load.
    func open(_ url: URL) {
        guard started, let webView = webView else {
            pendingURL = url
            return
        }
        if let current = webView.url, Self.samePage(current, url) { return }
        var target = url.path.isEmpty ? "/" : url.path
        if let query = url.query, !query.isEmpty { target += "?" + query }
        guard let data = try? JSONSerialization.data(withJSONObject: target, options: .fragmentsAllowed),
              let literal = String(data: data, encoding: .utf8) else {
            webView.load(URLRequest(url: url))
            return
        }
        let js = "(function(){var e=new CustomEvent('sblift:open',{detail:\(literal),cancelable:true});return !window.dispatchEvent(e);})()"
        webView.evaluateJavaScript(js) { [weak webView] result, _ in
            if (result as? Bool) != true { webView?.load(URLRequest(url: url)) }
        }
    }

    /// Same path and query (scheme and host are always the site's own here).
    static func samePage(_ a: URL, _ b: URL) -> Bool {
        let pa = a.path.isEmpty ? "/" : a.path, pb = b.path.isEmpty ? "/" : b.path
        return pa == pb && (a.query ?? "") == (b.query ?? "")
    }
}

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    private var main: MainViewController? { window?.rootViewController as? MainViewController }

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        // Main.storyboard creates the window and its MainViewController before this runs.
        window?.backgroundColor = UIColor(red: 15 / 255, green: 19 / 255, blue: 29 / 255, alpha: 1)
        // Cold start from a link: remember it and open it once the web view exists.
        if let activity = connectionOptions.userActivities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb }),
           let url = siteURL(from: activity.webpageURL) {
            main?.pendingURL = url
        } else if let context = connectionOptions.urlContexts.first, let url = siteURL(from: context.url) {
            main?.pendingURL = url
        }

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    // sblift://training/sessions → the site's /training/sessions (used for testing and future in-app links).
    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        if let context = URLContexts.first, let url = siteURL(from: context.url) {
            main?.open(url)
        }
        SceneDelegateProxy.shared.scene(scene, openURLContexts: URLContexts)
    }

    // Universal Links (https://<site>/auth/confirm?…, /invite/…, /f/…) open in the app's web view, where the
    // sign-in cookies (and the PKCE verifier from a sign-up started in the app) live.
    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        if userActivity.activityType == NSUserActivityTypeBrowsingWeb, let url = siteURL(from: userActivity.webpageURL) {
            main?.open(url)
        }
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }

    /// The site's own URL for an incoming link, or nil. Only the configured site is ever loaded in the app;
    /// anything else (another host, an odd scheme) is ignored, so a crafted link can't point the app elsewhere.
    func siteURL(from incoming: URL?) -> URL? {
        guard let incoming = incoming,
              let site = SceneDelegate.siteOrigin,
              var parts = URLComponents(url: site, resolvingAgainstBaseURL: false) else { return nil }
        switch incoming.scheme?.lowercased() {
        case "https", "http":
            guard incoming.host?.lowercased() == site.host?.lowercased() else { return nil }
            return incoming
        case "sblift":
            // sblift://<path>?<query> (host is the first path segment)
            let path = "/" + [incoming.host ?? "", incoming.path].joined().trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            parts.path = path
            parts.percentEncodedQuery = URLComponents(url: incoming, resolvingAgainstBaseURL: false)?.percentEncodedQuery
            return parts.url
        default:
            return nil
        }
    }

    /// The site's origin, from capacitor.config.json's server.url.
    static var siteOrigin: URL? = {
        guard let path = Bundle.main.path(forResource: "capacitor.config", ofType: "json"),
              let data = FileManager.default.contents(atPath: path),
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let server = json["server"] as? [String: Any],
              let raw = server["url"] as? String,
              let url = URL(string: raw),
              var parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        parts.path = ""
        parts.query = nil
        return parts.url
    }()
}
