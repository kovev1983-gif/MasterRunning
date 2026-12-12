package ru.vergin42.sport

import android.content.Context
import android.location.Location
import android.os.Build
import android.os.UserManager
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.ExerciseRoute
import androidx.health.connect.client.records.ExerciseRouteResult
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.util.function.BooleanSupplier
import kotlin.math.roundToInt

// The Jetpack client selects the standalone app through Android 13 and the
// platform provider from Android 14 onward. Both must see the same user profile.
object PhoneWorkouts {
    const val PROVIDER = "com.google.android.apps.healthdata"
    const val BACKGROUND = HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND
    val readAccess = setOf(
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getReadPermission(DistanceRecord::class)
    )

    @Suppress("DEPRECATION")
    private fun installed(context: Context, name: String) = runCatching {
        context.packageManager.getApplicationInfo(name, 0).enabled
    }.getOrDefault(false)

    @JvmStatic fun problem(context: Context): String? {
        if (Build.VERSION.SDK_INT < 28) return "android"
        if (context.getSystemService(UserManager::class.java)?.isManagedProfile == true) return "profile"
        if (Build.VERSION.SDK_INT < 34 && !installed(context, "com.google.android.gms")) return "services"
        val status = runCatching { HealthConnectClient.getSdkStatus(context) }.getOrNull()
        if (status == HealthConnectClient.SDK_AVAILABLE) return null
        if (Build.VERSION.SDK_INT >= 34) return "system"
        return if (installed(context, PROVIDER)) "update" else "install"
    }

    fun supportsBackground(client: HealthConnectClient): Boolean = runCatching {
        client.features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND) ==
            HealthConnectFeatures.FEATURE_STATUS_AVAILABLE
    }.getOrDefault(false)

    suspend fun grants(client: HealthConnectClient): Set<String> =
        withTimeout(12000) { client.permissionController.getGrantedPermissions() }

    suspend fun sessions(client: HealthConnectClient, start: Instant, end: Instant,
                         stopped: () -> Boolean = { false },
                         visit: suspend (ExerciseSessionRecord) -> Unit) {
        var next: String? = null
        do {
            if (stopped()) return
            val page = withTimeout(15000) {
                client.readRecords(ReadRecordsRequest(
                    ExerciseSessionRecord::class, TimeRangeFilter.between(start,end),
                    ascendingOrder = false, pageSize = 100, pageToken = next
                ))
            }
            for (record in page.records) {
                if (stopped()) return
                if (record.exerciseType != ExerciseSessionRecord.EXERCISE_TYPE_RUNNING &&
                    record.exerciseType != ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL) continue
                if (record.endTime <= end && record.startTime >= start) visit(record)
            }
            next = page.pageToken
        } while (!next.isNullOrEmpty())
    }

    // Only the writer of this session may contribute distance, even if a second
    // device recorded it too. Some writers have no entry in aggregate priority.
    private suspend fun metres(client: HealthConnectClient, session: ExerciseSessionRecord): Double {
        val window = TimeRangeFilter.between(session.startTime,session.endTime)
        val writers = setOf(session.metadata.dataOrigin)
        val metric = DistanceRecord.DISTANCE_TOTAL
        val aggregate = client.aggregate(AggregateRequest(setOf(metric),window,writers))[metric]?.inMeters
        if (aggregate != null && aggregate > 0) return aggregate
        var token: String? = null
        var sum = 0.0
        var until = session.startTime
        do {
            val page = client.readRecords(ReadRecordsRequest(
                DistanceRecord::class,window,dataOriginFilter = writers,pageToken = token
            ))
            for (part in page.records) {
                val a = part.startTime
                val b = part.endTime
                if (b <= until || a < session.startTime || b > session.endTime) continue
                val span = b.toEpochMilli() - a.toEpochMilli()
                val fraction = if (a < until && span > 0)
                    (b.toEpochMilli()-until.toEpochMilli()).toDouble()/span else 1.0
                sum += part.distance.inMeters * fraction
                until = b
            }
            token = page.pageToken
        } while (until < session.endTime && !token.isNullOrEmpty())
        return sum
    }

    suspend fun workout(client: HealthConnectClient, session: ExerciseSessionRecord,
                        route: ExerciseRoute? = (session.exerciseRouteResult as? ExerciseRouteResult.Data)?.exerciseRoute): JSONObject? {
        val start = session.startTime.epochSecond
        val duration = session.endTime.epochSecond - start
        if (start < 631065600L || duration !in 1L..172800L || session.metadata.id.isBlank()) return null
        var metres = withTimeout(20000) { metres(client,session) }
        val points = route?.route.orEmpty().sortedBy { it.time }
        if (metres <= 0 && points.size >= 2) {
            val result = FloatArray(1)
            metres = 0.0
            for (i in 1 until points.size) {
                val a = points[i-1]
                val b = points[i]
                Location.distanceBetween(a.latitude,a.longitude,b.latitude,b.longitude,result)
                metres += result[0]
            }
        }
        if (!metres.isFinite() || metres !in 1.0..1000000.0) return null
        val run = JSONObject().put("vendor","health-connect").put("mapAudience","private")
            .put("healthId",session.metadata.id).put("start",start)
            .put("durationSec",duration).put("distanceM",metres.roundToInt())
        val size = minOf(points.size,512)
        if (size >= 2) {
            val line = JSONArray()
            for (i in 0 until size) {
                val p = points[(i.toDouble()*(points.size-1)/(size-1)).roundToInt()]
                line.put(JSONArray().put(p.latitude).put(p.longitude))
            }
            run.put("route",JSONArray().put(line))
        }
        return run
    }

    fun interface Receiver {
        @Throws(Exception::class)
        fun accept(workout: JSONObject?)
    }

    // Only called on the serial upload worker. Cached grants schedule jobs,
    // but actual permissions are checked again before each export.
    @JvmStatic fun read(context: Context, start: Instant, end: Instant, background: Boolean,
                        cancelled: BooleanSupplier, receiver: Receiver) = runBlocking {
        val client = HealthConnectClient.getOrCreate(context)
        val grants = grants(client)
        if (!grants.containsAll(readAccess) || (background && BACKGROUND !in grants)) {
            throw SecurityException("Health Connect permissions changed")
        }
        sessions(client,start,end,{cancelled.asBoolean}) { record ->
            val run = workout(client,record)
            if (!cancelled.asBoolean) receiver.accept(run)
        }
    }
}
