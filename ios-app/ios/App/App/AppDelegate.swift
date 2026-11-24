import UIKit
import Capacitor

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate {

    var window: UIWindow?
    /// Extra time iOS grants after the app goes to the background.
    private var backgroundTask: UIBackgroundTaskIdentifier = .invalid

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        return true
    }

    // Leaving the app mid-upload or mid-save: ask iOS for its usual grace period (about 30 seconds) so the
    // web view's in-flight requests (a recording upload, a workout autosave, finishing a workout) can complete.
    // Longer uploads stop here, as in Safari; the upload tray then offers Retry (docs/ios-app.md).
    func applicationDidEnterBackground(_ application: UIApplication) {
        endBackgroundTask(application)
        backgroundTask = application.beginBackgroundTask(withName: "SBLiftFinishRequests") { [weak self] in
            self?.endBackgroundTask(application)
        }
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        endBackgroundTask(application)
    }

    private func endBackgroundTask(_ application: UIApplication) {
        guard backgroundTask != .invalid else { return }
        application.endBackgroundTask(backgroundTask)
        backgroundTask = .invalid
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }

    func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
    }

    func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
        return ApplicationDelegateProxy.shared.application(application, continue: userActivity, restorationHandler: restorationHandler)
    }
}
