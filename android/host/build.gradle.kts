plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
}

@Suppress("UNCHECKED_CAST")
val packageJson = groovy.json.JsonSlurper().parse(rootDir.resolve("../package.json")) as Map<String, Any>
val packageVersion = packageJson.getValue("version") as String
@Suppress("UNCHECKED_CAST")
val hermesVersion = (packageJson.getValue("devDependencies") as Map<String, String>).getValue("hermes-compiler")
val sharedLibraries = setOf("**/libc++_shared.so", "**/libfbjni.so", "**/libhermesvm.so")

android {
    namespace = "dev.sveltenative.host"
    compileSdk {
        version = release(37) {
            minorApiLevel = 1
        }
    }

    defaultConfig {
        minSdk = 26
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        consumerProguardFiles()
        buildConfigField("String", "VERSION", "\"$packageVersion\"")
        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
        externalNativeBuild {
            cmake {
                arguments += listOf("-DANDROID_STL=c++_shared", "-DHERMES_VERSION=$hermesVersion")
                cppFlags += listOf("-std=c++20", "-fexceptions", "-frtti")
            }
        }
    }

    buildFeatures {
        buildConfig = true
        compose = true
        prefab = true
    }

    ndkVersion = "29.0.14206865"

    externalNativeBuild {
        cmake {
            path = file("src/main/cpp/CMakeLists.txt")
            version = "4.1.2"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    testOptions {
        unitTests.isIncludeAndroidResources = true
    }
}

kotlin {
    jvmToolchain(21)
}

androidComponents {
    onVariants { variant ->
        variant.packaging.jniLibs.excludes.addAll(sharedLibraries)
        variant.androidTest?.packaging?.jniLibs?.pickFirsts?.addAll(sharedLibraries)
    }
}

dependencies {
    val composeBom = platform(libs.compose.bom)
    implementation(composeBom)
    api(libs.compose.ui)
    api(libs.compose.foundation)
    api(libs.compose.material3)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.hermes.android) { version { strictly(hermesVersion) } }
    implementation(libs.fbjni)
    implementation(libs.nativeloader)

    testImplementation(libs.junit)

    androidTestImplementation(composeBom)
    androidTestImplementation(libs.compose.ui.test.junit4)
    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.test.runner)
    debugImplementation(libs.compose.ui.test.manifest)
}
