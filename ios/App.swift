// Fierbinte, joc creat de Vlad Medrea. © 2026 Vlad Medrea. Toate drepturile rezervate. Condițiile sunt în LICENSE.
import UIKit
import WebKit
import CoreLocation
import AVFoundation
import AudioToolbox

let site = URL(string: "https://vmgamingcompany.github.io/fierbinte/")!

/// Pagina jocului într-o aplicație. Partea nativă dă GPS-ul (și în fundal), vocea, vibrația și ecranul mereu aprins.
@main
final class AppDelegate: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ app: UIApplication, didFinishLaunchingWithOptions o: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        app.isIdleTimerDisabled = true
        window = UIWindow(frame: UIScreen.main.bounds)
        window?.rootViewController = GameController()
        window?.makeKeyAndVisible()
        return true
    }
}

final class GameController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, CLLocationManagerDelegate {
    private var web: WKWebView!
    private let gps = CLLocationManager()
    private let voice = AVSpeechSynthesizer()
    private var wantGps = false, dark = false

    override var preferredStatusBarStyle: UIStatusBarStyle { dark ? .lightContent : .darkContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .systemBackground
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
        try? AVAudioSession.sharedInstance().setActive(true)

        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true
        c.mediaTypesRequiringUserActionForPlayback = []
        let bridge = "window.FBNative={};for(const f of ['speak','hush','share','night','track','buzz'])FBNative[f]=a=>webkit.messageHandlers.fb.postMessage([f,a===undefined?null:a]);"
        c.userContentController.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        c.userContentController.add(self, name: "fb")
        web = WKWebView(frame: .zero, configuration: c)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.isOpaque = false
        web.backgroundColor = .clear
        web.scrollView.bounces = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.topAnchor), web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor), web.trailingAnchor.constraint(equalTo: view.trailingAnchor)
        ])

        gps.delegate = self
        gps.desiredAccuracy = kCLLocationAccuracyBestForNavigation
        gps.activityType = .automotiveNavigation
        gps.pausesLocationUpdatesAutomatically = false
        gps.showsBackgroundLocationIndicator = true

        let n = NotificationCenter.default
        n.addObserver(self, selector: #selector(front), name: UIApplication.willEnterForegroundNotification, object: nil)
        n.addObserver(self, selector: #selector(behind), name: UIApplication.didEnterBackgroundNotification, object: nil)
        web.load(URLRequest(url: site))
    }

    private func js(_ s: String) { web.evaluateJavaScript(s, completionHandler: nil) }
    @objc private func front() { js("window.fbBg&&fbBg(false)") }
    @objc private func behind() { js("window.fbBg&&fbBg(true)") }

    // MARK: punte
    func userContentController(_ u: WKUserContentController, didReceive m: WKScriptMessage) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == site.host, let a = m.body as? [Any], let f = a.first as? String else { return }
        let v = a.count > 1 ? a[1] : NSNull()
        switch f {
        case "speak":
            guard let t = v as? String else { return }
            voice.stopSpeaking(at: .immediate)
            let u = AVSpeechUtterance(string: t)
            u.voice = AVSpeechSynthesisVoice(language: "ro-RO")
            voice.speak(u)
        case "hush": voice.stopSpeaking(at: .immediate)
        case "buzz": AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
        case "night":
            dark = (v as? Bool) ?? false
            view.backgroundColor = dark ? UIColor(red: 0.133, green: 0.153, blue: 0.165, alpha: 1) : .white
            setNeedsStatusBarAppearanceUpdate()
        case "share":
            guard let t = v as? String else { return }
            let s = UIActivityViewController(activityItems: [t], applicationActivities: nil)
            s.popoverPresentationController?.sourceView = view
            s.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
            present(s, animated: true)
        case "track":
            wantGps = (v as? Bool) ?? false
            wantGps ? start() : gps.stopUpdatingLocation()
        default: break
        }
    }

    // MARK: GPS
    private func start() {
        switch gps.authorizationStatus {
        case .notDetermined: gps.requestWhenInUseAuthorization()
        case .authorizedAlways, .authorizedWhenInUse:
            gps.allowsBackgroundLocationUpdates = true // merge mai departe și când intri în altă aplicație
            gps.startUpdatingLocation()
            js("window.fbGps&&fbGps('ok')")
        default: js("window.fbGps&&fbGps('deny')")
        }
    }
    func locationManagerDidChangeAuthorization(_ m: CLLocationManager) { if wantGps, m.authorizationStatus != .notDetermined { start() } }
    func locationManager(_ m: CLLocationManager, didUpdateLocations l: [CLLocation]) {
        guard let p = l.last, p.horizontalAccuracy >= 0 else { return }
        js("window.fbFix&&fbFix(\(p.coordinate.latitude),\(p.coordinate.longitude),\(p.horizontalAccuracy),\(p.speed),\(p.speed > 1 ? p.course : -1))")
    }
    func locationManager(_ m: CLLocationManager, didFailWithError e: Error) { if (e as? CLError)?.code == .denied { js("window.fbGps&&fbGps('deny')") } }

    // MARK: pagină
    func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.load(URLRequest(url: site)) } // jocul reintră singur în cameră
    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
        let a = UIAlertController(title: "Nu pot deschide jocul", message: "Verifică internetul și încearcă din nou.", preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "Încearcă din nou", style: .default) { _ in w.load(URLRequest(url: site)) })
        if presentedViewController == nil { present(a, animated: true) }
    }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url, a.targetFrame?.isMainFrame ?? true else { return d(.allow) }
        if u.host == site.host || u.scheme == "about" { return d(.allow) }
        if u.scheme == "https" { UIApplication.shared.open(u) }
        d(.cancel)
    }
    @available(iOS 15.0, *)
    func webView(_ w: WKWebView, requestDeviceOrientationAndMotionPermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, decisionHandler d: @escaping (WKPermissionDecision) -> Void) { d(o.host == site.host ? .grant : .deny) }
}
