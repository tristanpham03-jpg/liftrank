import ActivityKit
import SwiftUI
import WidgetKit

/// SBLift's palette: dark navy, near-white text, a quiet blue for progress.
private enum Palette {
    static let navy = Color(red: 15 / 255, green: 19 / 255, blue: 29 / 255)
    static let text = Color(red: 243 / 255, green: 244 / 255, blue: 248 / 255)
    static let secondary = Color(red: 156 / 255, green: 163 / 255, blue: 179 / 255)
    static let blue = Color(red: 143 / 255, green: 176 / 255, blue: 255 / 255)
    static let track = Color.white.opacity(0.12)
}

/// Tapping the activity opens the active workout (SceneDelegate maps sblift://training to /training).
private let workoutURL = URL(string: "sblift://training")

struct WorkoutLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: SBLiftWorkoutAttributes.self) { context in
            LockScreenView(context: context)
                .activityBackgroundTint(Palette.navy)
                .activitySystemActionForegroundColor(Palette.text)
                .widgetURL(workoutURL)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    HStack(spacing: 6) {
                        Mark(height: 14)
                        Text(context.attributes.workoutName)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(Palette.text)
                            .lineLimit(1)
                    }
                    .padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    ElapsedTime(since: context.attributes.startedAt)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.text)
                        .padding(.trailing, 4)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(alignment: .leading, spacing: 6) {
                        HStack {
                            Text(context.state.exercise.isEmpty ? "Ready to start" : context.state.exercise)
                                .font(.footnote)
                                .foregroundStyle(Palette.secondary)
                                .lineLimit(1)
                            Spacer(minLength: 8)
                            SetCount(state: context.state)
                                .font(.footnote.weight(.semibold))
                                .foregroundStyle(Palette.text)
                        }
                        SetProgress(state: context.state)
                        SinceLastSet(state: context.state)
                            .font(.footnote)
                    }
                    .padding(.horizontal, 4)
                }
            } compactLeading: {
                Mark(height: 12)
            } compactTrailing: {
                ElapsedTime(since: context.attributes.startedAt)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(Palette.text)
                    .frame(maxWidth: 52)
            } minimal: {
                Mark(height: 12)
            }
            .widgetURL(workoutURL)
            .keylineTint(Palette.blue)
        }
    }
}

private struct LockScreenView: View {
    let context: ActivityViewContext<SBLiftWorkoutAttributes>

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(alignment: .center, spacing: 6) {
                Mark(height: 13)
                Text("SBLift")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Palette.secondary)
                Spacer()
                Text("Workout in progress")
                    .font(.caption)
                    .foregroundStyle(Palette.secondary)
            }
            HStack(alignment: .firstTextBaseline) {
                Text(context.attributes.workoutName)
                    .font(.title3.weight(.bold))
                    .foregroundStyle(Palette.text)
                    .lineLimit(1)
                Spacer(minLength: 12)
                ElapsedTime(since: context.attributes.startedAt)
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Palette.text)
                    .frame(maxWidth: 96, alignment: .trailing)
            }
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text(context.state.exercise.isEmpty ? "Ready to start" : context.state.exercise)
                        .font(.subheadline)
                        .foregroundStyle(Palette.secondary)
                        .lineLimit(1)
                    Spacer(minLength: 8)
                    SetCount(state: context.state)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.text)
                }
                SetProgress(state: context.state)
                SinceLastSet(state: context.state)
                    .font(.subheadline)
            }
        }
        .padding(16)
    }
}

/// Elapsed time from the real start, drawn by the system: it keeps counting while SBLift is suspended.
private struct ElapsedTime: View {
    let since: Date
    var body: some View {
        Text(timerInterval: since...Date.distantFuture, countsDown: false)
            .monospacedDigit()
            .multilineTextAlignment(.trailing)
    }
}

/// "1:23 since last set": counts up from the last set with weight and reps, drawn by the system timer.
private struct SinceLastSet: View {
    let state: SBLiftWorkoutAttributes.ContentState
    var body: some View {
        if let since = state.lastSetAt {
            HStack(spacing: 5) {
                Image(systemName: "timer")
                    .foregroundStyle(Palette.blue)
                Text(timerInterval: since...Date.distantFuture, countsDown: false)
                    .monospacedDigit()
                    .fontWeight(.semibold)
                    .foregroundStyle(Palette.text)
                    .frame(maxWidth: 64, alignment: .leading)
                Text("since last set")
                    .foregroundStyle(Palette.secondary)
                Spacer(minLength: 0)
            }
            .accessibilityElement(children: .combine)
        }
    }
}

private struct SetCount: View {
    let state: SBLiftWorkoutAttributes.ContentState
    var body: some View {
        if state.setsTotal > 0 {
            Text("\(state.setsDone)/\(state.setsTotal) sets")
        } else {
            Text("\(state.setsDone) sets")
        }
    }
}

private struct SetProgress: View {
    let state: SBLiftWorkoutAttributes.ContentState
    var body: some View {
        GeometryReader { geo in
            let fraction = state.setsTotal > 0 ? min(1, Double(state.setsDone) / Double(state.setsTotal)) : 0
            ZStack(alignment: .leading) {
                Capsule().fill(Palette.track)
                Capsule().fill(Palette.blue).frame(width: max(fraction > 0 ? 6 : 0, geo.size.width * fraction))
            }
        }
        .frame(height: 5)
        .accessibilityLabel("\(state.setsDone) of \(state.setsTotal) sets done")
    }
}

/// SBLift's three-bar mark.
private struct Mark: View {
    let height: CGFloat
    var body: some View {
        HStack(alignment: .bottom, spacing: height * 0.12) {
            RoundedRectangle(cornerRadius: height * 0.08).fill(Palette.secondary).frame(width: height * 0.26, height: height * 0.54)
            RoundedRectangle(cornerRadius: height * 0.08).fill(Palette.text).frame(width: height * 0.26, height: height)
            RoundedRectangle(cornerRadius: height * 0.08).fill(Palette.blue).frame(width: height * 0.26, height: height * 0.73)
        }
        .frame(height: height)
        .accessibilityHidden(true)
    }
}
