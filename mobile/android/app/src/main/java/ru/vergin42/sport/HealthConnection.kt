package ru.vergin42.sport

import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.contracts.ExerciseRouteRequestContract
import androidx.health.connect.client.records.ExerciseRoute
import androidx.health.connect.client.records.ExerciseRouteResult
import androidx.health.connect.client.records.ExerciseSessionRecord
import java.text.DateFormat
import java.time.Instant
import java.time.temporal.ChronoUnit
import java.util.Date
import kotlinx.coroutines.*
import org.json.JSONObject

class HealthConnection(private val host: MainActivity) {
    private val scope = MainScope()
    private var pending: Pending? = null
    private var checking: Job? = null
    private var error: String? = null
    private val prefs get() = HealthSyncJob.prefs(host)
    private class Pending(val nonce: String, val owner: String?, val connecting: Boolean = false,
                          var workout: ExerciseSessionRecord? = null)
    private companion object {
        const val READ = 66
        const val BACKGROUND = 67
        const val ROUTE = 65
    }

    fun close() { scope.cancel() }

    private fun show() {
        if (!host.isHealthPage) return
        val data = HealthSyncJob.status(host)
        data.put("apiLevel",Build.VERSION.SDK_INT)
            .put("standalone",Build.VERSION.SDK_INT < 34)
            .put("settings",Build.VERSION.SDK_INT >= 34 || data.optBoolean("available"))
            .put("checking",pending != null)
        error?.let { data.put("error",it) }
        host.healthStatus(data.toString())
    }

    private fun finish(message: String? = null) {
        pending = null
        error = message
        show()
    }

    private fun work(block: suspend () -> Unit) {
        checking?.cancel()
        checking = scope.launch {
            try {
                block()
            } catch (_: TimeoutCancellationException) {
                finish(MasterLanguage.text("Health Connect не ответил. Открой его на телефоне, заверши настройку и повтори.", "Health Connect didn’t respond. Open it on your phone, finish setup and try again."))
            } catch (e: CancellationException) {
                throw e
            } catch (_: SecurityException) {
                finish(MasterLanguage.text("Проверь разрешения MasterRunning на тренировки и дистанцию в Health Connect.", "Check MasterRunning permissions for workouts and distance in Health Connect."))
            } catch (_: Exception) {
                finish(MasterLanguage.text("Нет связи с Health Connect. Проверь, что он открывается в том же профиле телефона, что и MasterRunning.", "Can’t connect to Health Connect. Open it in the same phone profile as MasterRunning."))
            }
        }
    }

    private fun sync(full: Boolean) {
        HealthSyncJob.sync(host,full,{false},{show()})
        show()
    }

    fun onVisible() {
        if (!host.isHealthPage || pending != null || checking?.isActive == true) return
        show()
        if (PhoneWorkouts.problem(host) != null) {
            HealthSyncJob.updateAccess(host,false,false)
            return
        }
        if (!prefs.contains("owner")) return
        work {
            val client = HealthConnectClient.getOrCreate(host.applicationContext)
            val granted = PhoneWorkouts.grants(client)
            if (!host.isHealthPage || pending != null || !prefs.contains("owner")) return@work
            val read = granted.containsAll(PhoneWorkouts.readAccess)
            HealthSyncJob.updateAccess(host,read,PhoneWorkouts.BACKGROUND in granted)
            if (read) { error = null; sync(false) } else show()
        }
    }

    fun action(url: Uri) {
        val owner = url.getQueryParameter("accountId") ?: return
        val nonce = url.getQueryParameter("nonce") ?: return
        if (!owner.matches(Regex("[a-zA-Z0-9_-]{10,85}")) ||
            !nonce.matches(Regex("[a-f0-9-]{36}")) || !host.isHealthPage) return
        val action = url.getQueryParameter("nativeHealthSync")
        if (action == "disconnect" && owner == prefs.getString("owner",null)) {
            checking?.cancel()
            HealthSyncJob.disconnect(host)
            finish()
            return
        }
        if (pending != null) return
        checking?.cancel()
        error = null
        when (action) {
            "settings" -> { settings(); return }
            "install" -> {
                if (Build.VERSION.SDK_INT in 28..33) {
                    val market = Uri.parse("https://play.google.com/store/apps/details?id="+PhoneWorkouts.PROVIDER)
                    try { host.startActivity(Intent(Intent.ACTION_VIEW,market)) }
                    catch (_: Exception) { finish(MasterLanguage.text("Открой Google Play и найди «Здоровье и спорт» от Google.", "Search Google Play for Health Connect by Google.")) }
                }
                return
            }
            "retry" -> { onVisible(); return }
        }
        if (PhoneWorkouts.problem(host) != null) { show(); return }
        when (action) {
            "pick" -> pick(nonce)
            "sync" -> if (owner == prefs.getString("owner",null)) {
                pending = Pending(nonce,owner)
                checkAccess(0)
            } else show()
            "connect" -> {
                pending = Pending(nonce,owner, connecting = true)
                AlertDialog.Builder(host).setTitle(MasterLanguage.text("Подключить Health Connect?", "Connect Health Connect?"))
                    .setMessage(MasterLanguage.text("MasterRunning сохранит в твоём аккаунте пробежки за 29 дней и будет добавлять новые. Время и дистанция участвуют в рейтингах. Доступные маршруты сначала видишь только ты. Фоновое чтение можно разрешить отдельно.", "MasterRunning will save 29 days of runs to your account and add new ones automatically. Time and distance count toward rankings. Routes start out private. Background access is optional."))
                    .setNegativeButton(MasterLanguage.text("Отмена", "Cancel")) { _,_ -> finish() }
                    .setOnCancelListener { finish() }
                    .setPositiveButton(MasterLanguage.text("Подключить", "Connect")) { _,_ -> checkAccess(0) }.show()
            }
        }
    }

    fun pick(nonce: String) {
        if (!host.isHealthPage || pending != null || PhoneWorkouts.problem(host) != null) { show(); return }
        pending = Pending(nonce,null)
        checkAccess(0)
    }

    private fun settings() {
        if (Build.VERSION.SDK_INT >= 34) {
            try {
                host.startActivity(Intent("android.health.connect.action.SHOW_HEALTH_PERMISSIONS")
                    .putExtra(Intent.EXTRA_PACKAGE_NAME,host.packageName))
                return
            } catch (_: Exception) { /* Only available on newer modules. */ }
        }
        try {
            val intent = Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
            if (Build.VERSION.SDK_INT < 34) intent.setPackage(PhoneWorkouts.PROVIDER)
            host.startActivity(intent)
        } catch (_: Exception) {
            finish(MasterLanguage.text("Открой «Здоровье и спорт» → «Разрешения для приложений» → MasterRunning.", "Open Health Connect → App permissions → MasterRunning."))
        }
    }

    private fun request(access: Set<String>, request: Int) {
        if (Build.VERSION.SDK_INT >= 34) {
            host.requestPermissions(access.toTypedArray(),request)
        } else {
            // Before API 34 Android's runtime permissions dialog does not know health permissions.
            val contract = PermissionController.createRequestPermissionResultContract()
            host.startActivityForResult(contract.createIntent(host,access),request)
        }
    }

    fun permissionResult(request: Int) {
        if (Build.VERSION.SDK_INT >= 34 && (request == READ || request == BACKGROUND)) checkAccess(request)
    }

    fun activityResult(request: Int, result: Int, data: Intent?) {
        if (Build.VERSION.SDK_INT < 34 && (request == READ || request == BACKGROUND)) {
            // The state reported by the service is authoritative, including partial grants.
            checkAccess(request)
        } else if (request == ROUTE) {
            val session = pending?.workout ?: return
            val route = runCatching { ExerciseRouteRequestContract().parseResult(result,data) }.getOrNull()
            preview(session,route)
        }
    }

    private fun checkAccess(after: Int) {
        val choice = pending ?: return
        error = null
        show()
        work {
            val client = HealthConnectClient.getOrCreate(host.applicationContext)
            val granted = PhoneWorkouts.grants(client)
            if (pending !== choice || !host.isHealthPage) { finish(); return@work }
            val read = granted.containsAll(PhoneWorkouts.readAccess)
            val background = PhoneWorkouts.BACKGROUND in granted
            if (!read) {
                if (after == 0) request(PhoneWorkouts.readAccess,READ)
                else {
                    HealthSyncJob.updateAccess(host,false,false)
                    finish(MasterLanguage.text("Разреши чтение тренировок и дистанции в настройках Health Connect.", "Allow workout and distance access in Health Connect settings."))
                }
                return@work
            }
            if (choice.owner == null) {
                choose(client)
                return@work
            }
            if (choice.connecting && after != BACKGROUND && !background && PhoneWorkouts.supportsBackground(client)) {
                request(setOf(PhoneWorkouts.BACKGROUND),BACKGROUND)
                return@work
            }
            if (choice.connecting) {
                if (!HealthSyncJob.enable(host,choice.owner,background)) {
                    finish(MasterLanguage.text("Войди в MasterRunning и повтори подключение.", "Sign in to MasterRunning and try again."))
                    return@work
                }
            } else {
                HealthSyncJob.updateAccess(host,true,background)
            }
            pending = null
            sync(true)
        }
    }

    private suspend fun choose(client: HealthConnectClient) {
        val choices = mutableListOf<ExerciseSessionRecord>()
        val now = Instant.now()
        PhoneWorkouts.sessions(client,now.minus(29,ChronoUnit.DAYS),now,{ choices.size >= 50 }) {
            choices.add(it)
        }
        if (choices.isEmpty()) {
            finish(MasterLanguage.text("За 29 дней нет записей о пробежках. Проверь, передаёт ли их приложение часов в Health Connect.", "No runs found in the last 29 days. Check that your watch app shares runs with Health Connect."))
            return
        }
        if (!host.isHealthPage) { finish(); return }
        val date = DateFormat.getDateTimeInstance(DateFormat.MEDIUM,DateFormat.SHORT)
        val labels = choices.map { s ->
            date.format(Date.from(s.startTime))+" · "+maxOf(1L,(s.endTime.epochSecond-s.startTime.epochSecond)/60)+MasterLanguage.text(" мин", " min")
        }.toTypedArray()
        AlertDialog.Builder(host).setTitle(MasterLanguage.text("Пробежка из Health Connect", "Health Connect run"))
            .setItems(labels) { _,i -> select(choices[i]) }
            .setNegativeButton(MasterLanguage.text("Отмена", "Cancel")) { _,_ -> finish() }
            .setOnCancelListener { finish() }.show()
    }

    private fun select(record: ExerciseSessionRecord) {
        val route = record.exerciseRouteResult
        if (route !is ExerciseRouteResult.ConsentRequired) {
            preview(record,(route as? ExerciseRouteResult.Data)?.exerciseRoute)
            return
        }
        pending?.workout = record
        AlertDialog.Builder(host).setTitle(MasterLanguage.text("Приложить GPS-маршрут?", "Include GPS route?"))
            .setMessage(MasterLanguage.text("Android отдельно запросит доступ к маршруту этой пробежки.", "Android will ask for permission to read this run’s route."))
            .setPositiveButton(MasterLanguage.text("С маршрутом", "Include route")) { _,_ ->
                try {
                    val intent = ExerciseRouteRequestContract().createIntent(host,record.metadata.id)
                    host.startActivityForResult(intent,ROUTE)
                } catch (_: Exception) { preview(record,null) }
            }
            .setNegativeButton(MasterLanguage.text("Без маршрута", "Skip route")) { _,_ -> preview(record,null) }
            .setOnCancelListener { finish() }.show()
    }

    private fun preview(record: ExerciseSessionRecord, route: ExerciseRoute?) {
        val nonce = pending?.nonce ?: return
        work {
            val client = HealthConnectClient.getOrCreate(host.applicationContext)
            val run = PhoneWorkouts.workout(client,record,route)
            if (run == null) finish(MasterLanguage.text("В записи нет дистанции или времени. Можно импортировать FIT из приложения часов.", "Time or distance missing. Import a FIT file from your watch app."))
            else {
                finish()
                host.healthResult(JSONObject().put("nonce",nonce).put("run",run))
            }
        }
    }
}
