plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val gv = (project.findProperty("geckoviewVersion") as String?) ?: "+"

android {
    namespace = "tz.gpsa.browser"
    compileSdk = 34
    defaultConfig {
        applicationId = "tz.gpsa.browser"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"
    }
    flavorDimensions += "abi"
    productFlavors {
        create("arm64") { dimension = "abi"; ndk { abiFilters += "arm64-v8a" } }     // most phones
        create("arm") { dimension = "abi"; ndk { abiFilters += "armeabi-v7a" } }     // older 32-bit phones
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    packaging { jniLibs { useLegacyPackaging = true } }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    add("arm64Implementation", "org.mozilla.geckoview:geckoview-arm64-v8a:$gv")
    add("armImplementation", "org.mozilla.geckoview:geckoview-armeabi-v7a:$gv")
}
