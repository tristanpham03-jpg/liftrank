import Foundation
import Capacitor
#if canImport(ActivityKit)
import ActivityKit
#endif

/// The active workout as a Live Activity (Lock Screen and Dynamic Island). The website calls this through the
/// Capacitor bridge (src/lib/live-activity.ts); nothing here talks to a server, and there are no push updates:
/// the activity changes only while SBLift is open, and its timer runs by itself.
///
/// - `sync`: start or update the activity for a session. Ends activities left over from other sessions and any
///   duplicate for the same session, so there is never more than one.
/// - `end`: end the session's activity (saved or discarded).
/// - `reconcile`: end every activity except the given active session's (or all of them when there's none).
/// - `status`: whether Live Activities are available and enabled, and the sessions that currently have one.
@objc(SBLiftLiveActivityPlugin)
public class SBLiftLiveActivityPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "SBLiftLiveActivityPlugin"
    public let jsName = "SBLiftLiveActivity"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "end", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "reconcile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise)
    ]

    /// Calls run one after another, so two quick updates can't both request a new activity.
    @MainActor private static var queue: Task<Void, Never>?

    @MainActor private static func enqueue(_ work: @escaping @MainActor () async -> Void) {
        let previous = queue
        queue = Task { @MainActor in
            await previous?.value
            await work()
        }
    }

    @objc func sync(_ call: CAPPluginCall) {
        guard let sessionId = call.getString("sessionId"), !sessionId.isEmpty, sessionId.count <= 100,
              let startedAtMs = call.getDouble("startedAt") else {
            call.reject("Missing sessionId or startedAt")
            return
        }
        let name = String((call.getString("name") ?? "Workout").prefix(60))
        let exercise = String((call.getString("exercise") ?? "").prefix(80))
        let setsDone = max(0, call.getInt("setsDone") ?? 0)
        let setsTotal = max(setsDone, call.getInt("setsTotal") ?? 0)
        let startedAt = Date(timeIntervalSince1970: startedAtMs / 1000)
        let lastSetMs = call.getDouble("lastSetAt") ?? 0
        let lastSetAt: Date? = lastSetMs > 0 ? Date(timeIntervalSince1970: lastSetMs / 1000) : nil

        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task { @MainActor in
                Self.enqueue {
                    let result = await LiveWorkout.sync(
                        sessionId: sessionId, name: name, startedAt: startedAt,
                        state: .init(exercise: exercise, setsDone: setsDone, setsTotal: setsTotal, lastSetAt: lastSetAt))
                    call.resolve(result)
                }
            }
            return
        }
        #endif
        call.resolve(["supported": false, "active": false])
    }

    @objc func end(_ call: CAPPluginCall) {
        let sessionId = call.getString("sessionId")
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task { @MainActor in
                Self.enqueue {
                    await LiveWorkout.end(where: { sessionId == nil || $0 == sessionId })
                    call.resolve(["ended": true])
                }
            }
            return
        }
        #endif
        call.resolve(["ended": false])
    }

    @objc func reconcile(_ call: CAPPluginCall) {
        let keep = call.getString("activeSessionId")
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task { @MainActor in
                Self.enqueue {
                    await LiveWorkout.end(where: { $0 != keep })
                    call.resolve(["sessions": LiveWorkout.sessions()])
                }
            }
            return
        }
        #endif
        call.resolve(["sessions": []])
    }

    @objc func status(_ call: CAPPluginCall) {
        #if canImport(ActivityKit)
        if #available(iOS 16.2, *) {
            Task { @MainActor in
                call.resolve([
                    "supported": true,
                    "enabled": ActivityAuthorizationInfo().areActivitiesEnabled,
                    "sessions": LiveWorkout.sessions()
                ])
            }
            return
        }
        #endif
        call.resolve(["supported": false, "enabled": false, "sessions": []])
    }
}

#if canImport(ActivityKit)
@available(iOS 16.2, *)
@MainActor
enum LiveWorkout {
    typealias Workout = Activity<SBLiftWorkoutAttributes>

    /// Activities that are still on screen (active, or stale because the app hasn't updated them in a while).
    static func live() -> [Workout] {
        Workout.activities.filter { $0.activityState == .active || $0.activityState == .stale }
    }

    static func sessions() -> [String] {
        live().map { $0.attributes.sessionId }
    }

    static func sync(sessionId: String, name: String, startedAt: Date,
                     state: SBLiftWorkoutAttributes.ContentState) async -> [String: Any] {
        // One workout at a time: anything from another session is left over (ended elsewhere, or a crash).
        await end(where: { $0 != sessionId })

        let content = ActivityContent(state: state, staleDate: nil)
        let mine = live().filter { $0.attributes.sessionId == sessionId }
        if let current = mine.first {
            for duplicate in mine.dropFirst() {
                await duplicate.end(nil, dismissalPolicy: .immediate)
            }
            await current.update(content)
            return ["supported": true, "active": true, "started": false]
        }

        // Turned off in Settings (for SBLift, or Live Activities in general): nothing to show, and that's fine.
        guard ActivityAuthorizationInfo().areActivitiesEnabled else {
            return ["supported": true, "active": false, "enabled": false]
        }
        do {
            let attributes = SBLiftWorkoutAttributes(sessionId: sessionId, workoutName: name, startedAt: startedAt)
            _ = try Workout.request(attributes: attributes, content: content, pushType: nil)
            return ["supported": true, "active": true, "started": true]
        } catch {
            // e.g. too many activities, or the app isn't in the foreground: the workout itself is unaffected.
            return ["supported": true, "active": false, "error": error.localizedDescription]
        }
    }

    static func end(where shouldEnd: (String) -> Bool) async {
        for activity in Workout.activities where shouldEnd(activity.attributes.sessionId) {
            await activity.end(nil, dismissalPolicy: .immediate)
        }
    }
}
#endif
