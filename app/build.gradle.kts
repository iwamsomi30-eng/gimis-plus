plugins {
    id("com.android.application")
}

// APK MOJA kwa devices zote (simu + tablet, 64-bit na 32-bit, Android 5.0+).
// Tunatumia GeckoView 143.x (toleo la mwisho linaloshika Android 5-7) na artifact ya "omni"
// ambayo ina ABI zote ndani yake. Ukitaka injini mpya zaidi (Android 8+ tu), weka
// geckoviewVersion kwenye gradle.properties na ubadilishe minSdk hapa chini kuwa 26.
val gv = (project.findProperty("geckoviewVersion") as String?) ?: "[143.0,144.0)"

android {
    namespace = "tz.gpsa.browser"
    compileSdk = 37
    defaultConfig {
        applicationId = "tz.gpsa.browser"
        minSdk = 21
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
        ndk { abiFilters += listOf("arm64-v8a", "armeabi-v7a") }   // simu/tablet za 64-bit na 32-bit
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    packaging { jniLibs { useLegacyPackaging = true } }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("org.mozilla.geckoview:geckoview-omni:$gv")
}
