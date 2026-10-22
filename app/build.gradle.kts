plugins {
    id("com.android.application")
}

val gv = (project.findProperty("geckoviewVersion") as String?) ?: "+"
// Mozilla dropped Android 5-7 after GeckoView 143, so the "legacy" build uses the last 143.x engine (installs on Android 5.0+).
val gvLegacy = (project.findProperty("geckoviewLegacyVersion") as String?) ?: "[143.0,144.0)"

android {
    namespace = "tz.gpsa.browser"
    compileSdk = 37
    defaultConfig {
        applicationId = "tz.gpsa.browser"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }
    flavorDimensions += listOf("abi", "era")
    productFlavors {
        create("arm64") { dimension = "abi"; ndk { abiFilters += "arm64-v8a" } }     // 64-bit phones
        create("arm") { dimension = "abi"; ndk { abiFilters += "armeabi-v7a" } }     // 32-bit phones
        create("modern") { dimension = "era" }                                       // Android 8.0 and newer, current engine
        create("legacy") { dimension = "era"; minSdk = 21 }                          // Android 5.0 - 7.1, older engine (143)
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    packaging { jniLibs { useLegacyPackaging = true } }
}

// AGP mpya hutengeneza configurations za mchanganyiko wa flavors kwa kuchelewa,
// kwa hiyo tunazitengeneza mapema ili add(...) hapa chini zisikose.
listOf("arm64Modern", "armModern", "arm64Legacy", "armLegacy").forEach {
    configurations.maybeCreate("${it}Implementation")
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    add("arm64ModernImplementation", "org.mozilla.geckoview:geckoview-arm64-v8a:$gv")
    add("armModernImplementation", "org.mozilla.geckoview:geckoview-armeabi-v7a:$gv")
    add("arm64LegacyImplementation", "org.mozilla.geckoview:geckoview-arm64-v8a:$gvLegacy")
    add("armLegacyImplementation", "org.mozilla.geckoview:geckoview-armeabi-v7a:$gvLegacy")
}
