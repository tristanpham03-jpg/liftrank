import Foundation
#if canImport(ActivityKit)
import ActivityKit

/// The workout shown on the Lock Screen and in the Dynamic Island. Shared by the app (which starts, updates and
/// ends it) and the widget extension (which draws it).
@available(iOS 16.1, *)
public struct SBLiftWorkoutAttributes: ActivityAttributes {
    /// What changes during a workout. Elapsed time isn't here: the widget draws it from `startedAt` with a
    /// system timer, so it stays accurate without updates while the app is suspended.
    public struct ContentState: Codable, Hashable {
        /// The exercise being worked on now (empty before the first one).
        public var exercise: String
        public var setsDone: Int
        public var setsTotal: Int

        public init(exercise: String, setsDone: Int, setsTotal: Int) {
            self.exercise = exercise
            self.setsDone = setsDone
            self.setsTotal = setsTotal
        }
    }

    /// The SBLift training session id: one Live Activity per session.
    public var sessionId: String
    public var workoutName: String
    /// When the session started on the server, so the timer matches the website.
    public var startedAt: Date

    public init(sessionId: String, workoutName: String, startedAt: Date) {
        self.sessionId = sessionId
        self.workoutName = workoutName
        self.startedAt = startedAt
    }
}
#endif
