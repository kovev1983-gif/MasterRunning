import UIKit
import WebKit
import HealthKit
import CoreLocation
import CryptoKit

// The WebView gets connection status and a preview only when the runner picks
// one workout. Automatic imports go straight to the signed-in account.
@MainActor
final class AppleHealth {
    private let store = HKHealthStore()
    private let workouts = HKObjectType.workoutType()
    private let distance = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning)!
    private let routes = HKSeriesType.workoutRoute()
    private let defaults = UserDefaults.standard
    private static let key = "Virgin42.AppleHealth"
    private let endpoint: URL
    private var observer: HKObserverQuery?
    private var current: Task<Void, Never>?
    private var background = false
    private var available: Bool { HKHealthStore.isHealthDataAvailable() }
    private var state: [String: Any] {
        didSet { defaults.set(state, forKey: Self.key) }
    }
    private var connection: String? { state["connection"] as? String }
    var send: ((_ event: String, _ detail: [String: Any]) -> Void)?

    init(service: URL) {
        endpoint = service.appendingPathComponent("api/auth/health-runs")
        state = UserDefaults.standard.dictionary(forKey: Self.key) ?? [:]
    }

    func launch() {
        if available && connection != nil { observe() }
    }

    func visible() {
        publish()
        guard available, connection != nil else { return }
        Task { await synchronize(full: false) }
    }

    private func publish(_ error: String? = nil) {
        var info: [String: Any] = [
            "source": "apple-health", "available": available,
            "connected": connection != nil, "busy": current != nil, "background": background
        ]
        for field in ["accountId", "updatedAt", "inserted", "duplicates", "skipped"] {
            info[field] = state[field]
        }
        if let error { info["error"] = error }
        send?("virgin42-health-status", info)
    }

    func action(_ url: URL, presenter: UIViewController) {
        let items = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
        func value(_ key: String) -> String? { items.first(where: { $0.name == key })?.value }
        guard available, let action = value("nativeHealthSync"),
              let owner = value("accountId"), UUID(uuidString: owner) != nil,
              let nonce = value("nonce"), UUID(uuidString: nonce) != nil else { return }
        switch action {
        case "connect":
            let confirm = UIAlertController(title: mrText("Подключить Apple Health?", "Connect Apple Health?"),
                message: mrText("MasterRunning сохранит в твоём аккаунте пробежки за 29 дней и будет добавлять новые. Время и дистанция участвуют в рейтингах. Доступные маршруты сначала видишь только ты.", "MasterRunning will save 29 days of runs to your account and add new ones automatically. Time and distance count toward rankings. Routes start out private."),
                preferredStyle: .alert)
            confirm.addAction(UIAlertAction(title: mrText("Отмена", "Cancel"), style: .cancel))
            confirm.addAction(UIAlertAction(title: mrText("Подключить", "Connect"), style: .default) { [weak self] _ in
                Task { await self?.connect(owner: owner) }
            })
            presenter.present(confirm, animated: true)
        case "pick":
            Task { await choose(presenter: presenter, nonce: nonce) }
        case "sync" where state["accountId"] as? String == owner:
            Task { await synchronize(full: true) }
        case "disconnect" where state["accountId"] as? String == owner:
            disconnect()
        default: break
        }
    }

    private func authorize() async throws {
        let read: Set<HKObjectType> = [workouts, distance, routes]
        try await store.requestAuthorization(toShare: [], read: read)
    }

    private func session() async -> String? {
        let cookies: [HTTPCookie] = await withCheckedContinuation { continuation in
            WKWebsiteDataStore.default().httpCookieStore.getAllCookies { continuation.resume(returning: $0) }
        }
        guard let cookie = cookies.first(where: {
            $0.name == "virgin42_session" && $0.domain == endpoint.host && $0.path == "/api/auth/"
                && ($0.expiresDate ?? .distantFuture) > Date()
        }) else { return nil }
        return cookie.name + "=" + cookie.value
    }

    private func fingerprint(_ session: String) -> String {
        Data(SHA256.hash(data: Data(session.utf8))).base64EncodedString()
    }

    private func connect(owner: String) async {
        guard let cookie = await session() else { publish(mrText("Войди в MasterRunning и повтори подключение.", "Sign in to MasterRunning and try again.")); return }
        do {
            try await authorize()
            guard await session() == cookie else { publish(mrText("Аккаунт изменился. Повтори подключение.", "Account changed. Please reconnect.")); return }
            current?.cancel()
            current = nil
            state = ["accountId": owner, "connection": UUID().uuidString, "session": fingerprint(cookie)]
            observe()
            await synchronize(full: true)
        } catch {
            publish(mrText("Проверь доступ MasterRunning к тренировкам и дистанции в приложении «Здоровье».", "Check MasterRunning access to workouts and distance in Health."))
        }
    }

    private func disconnect(_ error: String? = nil) {
        current?.cancel()
        current = nil
        state = [:]
        background = false
        if let observer { store.stop(observer) }
        observer = nil
        store.disableBackgroundDelivery(for: workouts) { _, _ in }
        publish(error)
    }

    private func observe() {
        if let observer { store.stop(observer) }
        let query = HKObserverQuery(sampleType: workouts, predicate: nil) { [weak self] _, complete, error in
            Task { @MainActor in
                defer { complete() }
                guard let self, error == nil else { return }
                await self.synchronize(full: false, notification: true)
            }
        }
        observer = query
        store.execute(query)
        store.enableBackgroundDelivery(for: workouts, frequency: .immediate) { [weak self] success, _ in
            Task { @MainActor in
                guard let self, self.observer === query else { return }
                self.background = success
                self.publish()
            }
        }
    }

    private func synchronize(full: Bool, notification: Bool = false) async {
        guard let active = connection, let owner = state["accountId"] as? String else { return }
        if let current {
            await current.value
            guard notification, connection == active else { return }
            if let next = self.current { await next.value; return }
        }
        let task = Task { [weak self] in
            guard let self else { return }
            await self.performSync(active: active, owner: owner, full: full, notification: notification)
        }
        current = task
        publish()
        await task.value
    }

    private func performSync(active: String, owner: String, full: Bool, notification: Bool) async {
        var message: String?
        defer {
            if connection == active {
                current = nil
                publish(message)
            }
        }
        let now = Date()
        let last = Date(timeIntervalSince1970: (state["updatedAt"] as? Double ?? 0) / 1000)
        let saved = await session()
        guard connection == active else { return }
        guard let cookie = saved else {
            if UIApplication.shared.isProtectedDataAvailable && UIApplication.shared.applicationState == .active {
                disconnect(mrText("Войди в MasterRunning и подключи Apple Health снова.", "Sign in to MasterRunning and reconnect Apple Health."))
            }
            return
        }
        guard fingerprint(cookie) == (state["session"] as? String) else {
            disconnect(mrText("Сеанс сменился. Подключи Apple Health снова.", "Session changed. Reconnect Apple Health."))
            return
        }
        if !full && !notification && (0..<120).contains(now.timeIntervalSince(last)) { return }
        let oldest = now.addingTimeInterval(-29 * 86400)
        let since = full || last > now ? oldest : max(oldest, last.addingTimeInterval(-2 * 86400))
        do {
            let recent = try await runs(from: since, to: now)
            var batch: [[String: Any]] = []
            var added = 0, duplicates = 0, skipped = 0
            for (index, workout) in recent.enumerated() {
                try Task.checkCancellation()
                if let run = await record(workout) { batch.append(run) }
                else { skipped += 1 }
                guard !batch.isEmpty && (batch.count == 8 || index == recent.count - 1) else { continue }
                try Task.checkCancellation()
                guard connection == active, await session() == cookie else { return }
                let receipt = try await upload(batch, owner: owner, cookie: cookie)
                added += receipt.inserted
                duplicates += receipt.duplicates
                batch.removeAll()
            }
            guard connection == active else { return }
            state["updatedAt"] = now.timeIntervalSince1970 * 1000
            state["inserted"] = added
            state["duplicates"] = duplicates
            state["skipped"] = skipped
        } catch UploadError.sessionExpired {
            if connection == active { disconnect(mrText("Войди в MasterRunning и подключи Apple Health снова.", "Sign in to MasterRunning and reconnect Apple Health.")) }
        } catch is URLError {
            message = mrText("Не удалось связаться с сервером. Повторим при открытии MasterRunning.", "Server unavailable. We’ll retry when you open MasterRunning.")
        } catch {
            message = mrText("Не удалось обновить журнал. Разблокируй iPhone, проверь доступ в «Здоровье» и повтори.", "Couldn’t update the log. Unlock your iPhone, check Health permissions and try again.")
        }
    }

    private struct Receipt: Decodable { let inserted: Int; let duplicates: Int }
    private enum UploadError: Error { case sessionExpired }
    private func upload(_ batch: [[String: Any]], owner: String, cookie: String) async throws -> Receipt {
        var request = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        request.httpMethod = "POST"
        request.httpShouldHandleCookies = false
        request.setValue(cookie, forHTTPHeaderField: "Cookie")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: [
            "accountId": owner, "provider": "apple-health", "runs": batch
        ])
        let config = URLSessionConfiguration.ephemeral
        config.httpCookieStorage = nil
        let client = URLSession(configuration: config)
        defer { client.finishTasksAndInvalidate() }
        let (data, response) = try await client.data(for: request, delegate: NoHealthRedirects())
        let code = (response as? HTTPURLResponse)?.statusCode
        if code == 401 || code == 409 { throw UploadError.sessionExpired }
        guard code == 200 else { throw URLError(.badServerResponse) }
        return try JSONDecoder().decode(Receipt.self, from: data)
    }

    private func samples(_ type: HKSampleType, _ predicate: NSPredicate) async throws -> [HKSample] {
        try await withCheckedThrowingContinuation { continuation in
            let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)
            let query = HKSampleQuery(sampleType: type, predicate: predicate,
                                      limit: HKObjectQueryNoLimit, sortDescriptors: [sort]) { _, values, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: values ?? []) }
            }
            store.execute(query)
        }
    }

    private func runs(from start: Date, to end: Date) async throws -> [HKWorkout] {
        let window = HKQuery.predicateForSamples(withStart: start, end: end, options: [.strictStartDate, .strictEndDate])
        let running = HKQuery.predicateForWorkouts(with: .running)
        let results = try await samples(workouts, NSCompoundPredicate(andPredicateWithSubpredicates: [window, running]))
        return results.compactMap { $0 as? HKWorkout }
    }

    private func locations(for route: HKWorkoutRoute) async -> [CLLocation] {
        await withCheckedContinuation { completion in
            var points: [CLLocation] = []
            let query = HKWorkoutRouteQuery(route: route) { _, locations, done, error in
                if let locations { points.append(contentsOf: locations) }
                if done || error != nil { completion.resume(returning: error == nil ? points : []) }
            }
            store.execute(query)
        }
    }

    private func record(_ workout: HKWorkout) async -> [String: Any]? {
        let duration = workout.duration.rounded()
        guard (1...172800).contains(duration), workout.startDate.timeIntervalSince1970 >= 631065600 else { return nil }
        let measured = workout.statistics(for: distance)?.sumQuantity() ?? workout.totalDistance
        var metres = measured?.doubleValue(for: .meter()) ?? 0
        let predicate = HKQuery.predicateForObjects(from: workout)
        let tracks = (try? await samples(routes, predicate))?.compactMap { $0 as? HKWorkoutRoute } ?? []
        var segments: [[[Double]]] = []
        let budget = 512 / max(1, min(64, tracks.count))
        var gpsLength = 0.0
        for route in tracks.reversed().prefix(64) {
            let points = await locations(for: route).filter {
                $0.horizontalAccuracy >= 0 && CLLocationCoordinate2DIsValid($0.coordinate)
            }.sorted { $0.timestamp < $1.timestamp }
            guard points.count > 1 else { continue }
            if metres <= 0 {
                for (a, b) in zip(points, points.dropFirst()) { gpsLength += a.distance(from: b) }
            }
            let size = min(points.count, budget)
            let line = (0..<size).map { index -> [Double] in
                let point = points[index * (points.count - 1) / (size - 1)].coordinate
                return [point.latitude, point.longitude]
            }
            segments.append(line)
        }
        if metres <= 0 { metres = gpsLength }
        guard metres.isFinite && (1...1000000).contains(metres) else { return nil }
        var run: [String: Any] = [
            "vendor": "apple-health", "healthId": workout.uuid.uuidString, "mapAudience": "private",
            "start": Int(workout.startDate.timeIntervalSince1970), "durationSec": Int(duration),
            "distanceM": Int(metres.rounded())
        ]
        if !segments.isEmpty { run["route"] = segments }
        return run
    }

    private func choose(presenter: UIViewController, nonce: String) async {
        func fail(_ text: String) { send?("virgin42-health", ["nonce": nonce, "error": text]) }
        do {
            try await authorize()
            let now = Date()
            let choices = try await runs(from: now.addingTimeInterval(-29 * 86400), to: now)
            guard !choices.isEmpty else {
                fail(mrText("Нет доступных пробежек за 29 дней. Проверь разрешения MasterRunning в «Здоровье».", "No runs available for the last 29 days. Check MasterRunning access in Health."))
                return
            }
            let list = UIAlertController(title: mrText("Пробежки из Apple Health", "Apple Health runs"), message: nil, preferredStyle: .alert)
            let date = DateFormatter()
            date.locale = Locale(identifier: "ru_RU")
            date.dateFormat = "d MMM, HH:mm"
            for run in choices {
                let name = date.string(from: run.startDate) + " · " + String(Int(run.duration / 60)) + mrText(" мин", " min")
                list.addAction(UIAlertAction(title: name, style: .default) { [weak self] _ in
                    Task { @MainActor in
                        guard let self else { return }
                        if let record = await self.record(run) {
                            self.send?("virgin42-health", ["nonce": nonce, "run": record])
                        } else { fail(mrText("В этой пробежке отсутствует дистанция или время.", "Time or distance missing for this run.")) }
                    }
                })
            }
            list.addAction(UIAlertAction(title: mrText("Отмена", "Cancel"), style: .cancel))
            presenter.present(list, animated: true)
        } catch { fail(mrText("Проверь доступ к тренировкам в «Здоровье».", "Check workout permissions in Health.")) }
    }
}

private final class NoHealthRedirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask,
                    willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}
