"""Patches the freshly-generated AndroidManifest.xml with everything
this app's real, actual capabilities need - permissions the manifest
doesn't have yet, and the CallbackActivity flutter_web_auth_2 requires
to catch the theoffice:// OAuth redirect. Kept as a real, separate,
readable script rather than a growing inline python -c command.

Also bumps the Kotlin Gradle plugin version in settings.gradle - a
real, known, active Flutter framework issue (flutter/flutter#179253):
the default, bundled Kotlin plugin version is too old for dependencies
compiled with newer Kotlin (found live: jni-1.0.1's own build.gradle
requires a newer Kotlin DSL feature than the generated project's
default plugin version supports).
"""
import os
import re

MANIFEST_PATH = "android/app/src/main/AndroidManifest.xml"

PERMISSIONS = [
    "android.permission.INTERNET",
    "android.permission.RECORD_AUDIO",
    "android.permission.CAMERA",
    "android.permission.READ_CALENDAR",
    "android.permission.WRITE_CALENDAR",
    "android.permission.POST_NOTIFICATIONS",   # the daily summary notification (Android 13 and later ask the person)
    "android.permission.SCHEDULE_EXACT_ALARM",   # a reminder with a time rings on the minute (the person can switch exact alarms off in Android settings; the alert then comes a little late)
    "android.permission.USE_EXACT_ALARM",   # granted at install for an app whose job is reminders: without it Android 14 leaves exact alarms OFF, and a reminder only came when the app was opened
    "android.permission.RECEIVE_BOOT_COMPLETED",   # phone alerts survive a restart of the phone
    "android.permission.VIBRATE",
    "android.permission.ACCESS_COARSE_LOCATION",   # "I'm there now" on the business details: where the phone is, once, when the owner taps it; never in the background
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.DETECT_SCREEN_CAPTURE",   # Android 14 and later: told that a picture was taken of this app, never given the picture ("Something wrong here? Report it", docs/decisions/reliability.md, section 4)
]

# Real, exact XML required by flutter_web_auth_2 to catch the
# theoffice:// redirect on Android - confirmed against the package's
# own documented setup instructions, not guessed at.
CALLBACK_ACTIVITY = """    <activity android:name="com.linusu.flutter_web_auth_2.CallbackActivity" android:exported="true">
        <intent-filter android:label="flutter_web_auth_2">
            <action android:name="android.intent.action.VIEW" />
            <category android:name="android.intent.category.DEFAULT" />
            <category android:name="android.intent.category.BROWSABLE" />
            <data android:scheme="theoffice" />
        </intent-filter>
    </activity>
"""

# Real, explicit Impeller-enabling flag - Impeller is already the
# default on modern Android per current Flutter docs, but is
# conditionally disabled on older/lower-end devices. Setting this
# explicitly removes any ambiguity rather than relying on an assumed
# default, per the direct instruction to target it as the real
# rendering engine for the native build.
IMPELLER_FLAG = '    <meta-data android:name="io.flutter.embedding.android.EnableImpeller" android:value="true" />\n'

content = open(MANIFEST_PATH).read()

for permission in PERMISSIONS:
    if permission not in content:
        content = re.sub(
            r"(<manifest [^>]*>)",
            rf'\1\n    <uses-permission android:name="{permission}" />',
            content,
            count=1,
        )

# Phone alerts for reminders with a time (flutter_local_notifications scheduled notifications): the plugin's own documented receivers, so an alert rings with the app closed and is set again after a restart.
ALERT_RECEIVERS = """    <receiver android:exported="false" android:name="com.dexterous.flutterlocalnotifications.ScheduledNotificationReceiver" />
    <receiver android:exported="false" android:name="com.dexterous.flutterlocalnotifications.ScheduledNotificationBootReceiver">
        <intent-filter>
            <action android:name="android.intent.action.BOOT_COMPLETED" />
            <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
            <action android:name="android.intent.action.QUICKBOOT_POWERON" />
            <action android:name="com.htc.intent.action.QUICKBOOT_POWERON" />
        </intent-filter>
    </receiver>
"""
if "ScheduledNotificationReceiver" not in content:
    content = re.sub(r"(\s*)(</application>)", rf"\1{ALERT_RECEIVERS}\1\2", content, count=1)

if "com.linusu.flutter_web_auth_2.CallbackActivity" not in content:
    content = re.sub(r"(\s*)(</application>)", rf"\1{CALLBACK_ACTIVITY}\1\2", content, count=1)

# Real requirement for on-device speech recognition (speech_to_text
# package) added 2026-08-06: Android 11+ (API 30+) restricts package
# visibility by default, so without this <queries> block the OS's own
# speech recognition service becomes invisible to the app and
# SpeechToText.initialize() silently reports unavailable. Confirmed
# against the plugin's own documented Android SDK 30+ setup
# requirement, not guessed at — this project already compiles against
# SDK 36, well above that threshold, so this genuinely applies here.
QUERIES_BLOCK = """    <queries>
        <intent>
            <action android:name="android.speech.RecognitionService" />
        </intent>
        <intent>
            <action android:name="android.intent.action.TTS_SERVICE" />
        </intent>
    </queries>
"""

if "android.speech.RecognitionService" not in content:
    content = re.sub(r"(\s*)(<application)", rf"\1{QUERIES_BLOCK}\1\2", content, count=1)

if "EnableImpeller" not in content:
    content = re.sub(r"(\s*)(</application>)", rf"\1{IMPELLER_FLAG}\1\2", content, count=1)

open(MANIFEST_PATH, "w").write(content)

final = open(MANIFEST_PATH).read()
for permission in PERMISSIONS:
    assert permission in final, f"missing permission after patch: {permission}"
assert "com.linusu.flutter_web_auth_2.CallbackActivity" in final, "missing CallbackActivity after patch"
assert "ScheduledNotificationReceiver" in final and "ScheduledNotificationBootReceiver" in final, "missing the phone alert receivers after patch"
assert "android.speech.RecognitionService" in final, "missing speech recognition queries block after patch"
assert "android.intent.action.TTS_SERVICE" in final, "missing the speaking service (voice mode) after patch"
assert "EnableImpeller" in final, "missing Impeller flag after patch"
print("All permissions, the CallbackActivity, and the Impeller flag confirmed present in manifest.")

# Real Kotlin Gradle plugin version bump - the actual root cause of a
# real jni/build.gradle failure found live on the first native build.
# Real fix, found live: this Flutter version generates settings.gradle
# as Kotlin DSL (.kts), not the Groovy (.gradle) this originally
# assumed - checking both real paths rather than hardcoding one.
# Told when a picture is taken of the app (lib/data/screen_taken.dart listens). The phone tells the activity, so this replaces the empty MainActivity that flutter create makes. What needs Android 14 stands in a class of its own, so an older phone never looks at it.
MAIN_ACTIVITY = """package PACKAGE

import android.annotation.TargetApi
import android.app.Activity
import android.os.Build
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var watch: ScreenWatch? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "za.co.websitehub.the_office/screen")
    }

    override fun onStart() {
        super.onStart()
        if (Build.VERSION.SDK_INT >= 34) watch = ScreenWatch(this) { channel?.invokeMethod("taken", null) }.also { it.start() }
    }

    override fun onStop() {
        if (Build.VERSION.SDK_INT >= 34) watch?.stop()
        watch = null
        super.onStop()
    }
}

@TargetApi(34)
class ScreenWatch(private val of: Activity, taken: () -> Unit) {
    private val told = Activity.ScreenCaptureCallback { taken() }
    fun start() = of.registerScreenCaptureCallback(of.mainExecutor, told)
    fun stop() = of.unregisterScreenCaptureCallback(told)
}
"""
import glob
activities = glob.glob("android/app/src/main/kotlin/**/MainActivity.kt", recursive=True)
assert len(activities) == 1, f"expected one MainActivity.kt, found {activities}"
package = re.search(r"^package\s+([\w.]+)", open(activities[0]).read(), re.M).group(1)
open(activities[0], "w").write(MAIN_ACTIVITY.replace("PACKAGE", package, 1))
print(f"MainActivity tells the app when a picture was taken of it ({package}).")

KOTLIN_VERSION = "2.1.0"
SETTINGS_GRADLE_CANDIDATES = ["android/settings.gradle.kts", "android/settings.gradle"]
settings_path = next((p for p in SETTINGS_GRADLE_CANDIDATES if os.path.exists(p)), None)

if settings_path is None:
    print(f"WARNING: no settings.gradle(.kts) found at {SETTINGS_GRADLE_CANDIDATES} — nothing patched.")
else:
    settings = open(settings_path).read()
    # Handles both real syntax forms: Groovy's id "x" version "y" and
    # Kotlin DSL's id("x") version "y" - either could be what a given
    # Flutter version actually generates.
    new_settings, count = re.subn(
        r'(id\(?\s*["\']org\.jetbrains\.kotlin\.android["\']\s*\)?\s+version\s+["\'])[^"\']+(["\'])',
        rf"\g<1>{KOTLIN_VERSION}\g<2>",
        settings,
    )
    if count == 0:
        print(f"WARNING: no Kotlin plugin version line found in {settings_path} — nothing patched.")
    else:
        open(settings_path, "w").write(new_settings)
        assert KOTLIN_VERSION in open(settings_path).read()
        print(f"Kotlin Gradle plugin version bumped to {KOTLIN_VERSION} in {settings_path}.")

# Real, genuinely different issue found live on the next build after
# the jni fix worked: a transitive dependency (flutter_plugin_android_
# lifecycle) now requires compileSdk 36+, but this project compiles
# against whatever flutter.compileSdkVersion currently resolves to
# (34, per the real build error). Overriding to a hardcoded, higher
# value directly, since Flutter's own bundled default is lagging.
COMPILE_SDK_VERSION = 36
APP_BUILD_GRADLE_CANDIDATES = ["android/app/build.gradle.kts", "android/app/build.gradle"]
app_gradle_path = next((p for p in APP_BUILD_GRADLE_CANDIDATES if os.path.exists(p)), None)

if app_gradle_path is None:
    print(f"WARNING: no app/build.gradle(.kts) found at {APP_BUILD_GRADLE_CANDIDATES} — nothing patched.")
else:
    app_gradle = open(app_gradle_path).read()
    # Handles both real syntax forms: Kotlin DSL's compileSdk =
    # flutter.compileSdkVersion and Groovy's compileSdk
    # flutter.compileSdkVersion (with or without the equals sign).
    new_app_gradle, count = re.subn(
        r"(compileSdk\s*=?\s*)flutter\.compileSdkVersion",
        rf"\g<1>{COMPILE_SDK_VERSION}",
        app_gradle,
    )
    if count == 0:
        print(f"WARNING: no compileSdk = flutter.compileSdkVersion line found in {app_gradle_path} — nothing patched.")
    else:
        open(app_gradle_path, "w").write(new_app_gradle)
        assert str(COMPILE_SDK_VERSION) in open(app_gradle_path).read()
        print(f"compileSdk overridden to {COMPILE_SDK_VERSION} in {app_gradle_path}.")

# Real fix for the actual, precise cause found live: the app-level
# compileSdk override above only affects the :app module itself. Each
# third-party plugin (like file_picker) is its own, independent Gradle
# subproject with its own compileSdk setting, untouched by the app's
# own override. A real subprojects block in the root-level
# build.gradle.kts is the standard way to force every Android module
# - including plugin modules - to compile against a consistent SDK
# version, overriding whatever each individual plugin's own build
# file specifies.
ROOT_BUILD_GRADLE_CANDIDATES = ["android/build.gradle.kts", "android/build.gradle"]
root_gradle_path = next((p for p in ROOT_BUILD_GRADLE_CANDIDATES if os.path.exists(p)), None)

SUBPROJECTS_SDK_BLOCK = f"""
subprojects {{
    afterEvaluate {{
        val isAndroidModule = plugins.hasPlugin("com.android.application") || plugins.hasPlugin("com.android.library")
        if (isAndroidModule) {{
            val androidExt = extensions.findByName("android") as? BaseExtension
            androidExt?.compileSdkVersion({COMPILE_SDK_VERSION})
        }}
    }}
}}
"""
IMPORT_LINE = "import com.android.build.gradle.BaseExtension\n"

if root_gradle_path is None:
    print(f"WARNING: no root android/build.gradle(.kts) found at {ROOT_BUILD_GRADLE_CANDIDATES} — nothing patched.")
else:
    root_gradle = open(root_gradle_path).read()
    if "androidExt?.compileSdkVersion" not in root_gradle:
        # Real fix, found live via local testing: a Kotlin import must
        # sit at the very top of the file, never appended after other
        # code - prepending it separately from the appended block.
        # Real fix, found live: appending this block at the end put
        # it after the existing evaluationDependsOn(":app") block,
        # which forces early evaluation - by the time this ran,
        # afterEvaluate on those same projects threw "Cannot run
        # Project.afterEvaluate(Action) when the project is already
        # evaluated." Registering it first, right after the import,
        # ensures it runs before anything else can force evaluation.
        new_root_gradle = IMPORT_LINE + SUBPROJECTS_SDK_BLOCK + root_gradle
        open(root_gradle_path, "w").write(new_root_gradle)
        assert "androidExt?.compileSdkVersion" in open(root_gradle_path).read()
        print(f"Real subprojects compileSdk-forcing block appended to {root_gradle_path}.")
    else:
        print(f"Subprojects compileSdk-forcing block already present in {root_gradle_path} — skipping.")

# The daily summary (flutter_local_notifications) needs core library desugaring in the APP module: the plugin's own documented Android setup, and its build fails with "requires core library desugaring to be
# enabled for :app" without it. Handles both the Kotlin DSL (.kts) and Groovy forms; skipped (with a message) when the file is not where expected, and the Android build check in CI says whether it worked.
if app_gradle_path is None:
    print("WARNING: no app/build.gradle(.kts) found - core library desugaring not patched.")
else:
    g = open(app_gradle_path).read()
    kts = app_gradle_path.endswith(".kts")
    flag = "isCoreLibraryDesugaringEnabled = true" if kts else "coreLibraryDesugaringEnabled true"
    dep = 'coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")' if kts else "coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs:2.1.4'"
    if "oreLibraryDesugaringEnabled" not in g:
        g, n = re.subn(r"(compileOptions\s*\{)", rf"\1\n        {flag}", g, count=1)
        print("core library desugaring flag added." if n else "WARNING: no compileOptions block found - desugaring flag not added.")
    if "desugar_jdk_libs" not in g:
        g = g.rstrip("\n") + "\n\ndependencies {\n    " + dep + "\n}\n"
        print("desugar_jdk_libs dependency added.")
    open(app_gradle_path, "w").write(g)
    assert "oreLibraryDesugaringEnabled" in g and "desugar_jdk_libs" in g, "core library desugaring is not set up after patch"
