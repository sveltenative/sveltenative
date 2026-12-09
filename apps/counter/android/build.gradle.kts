import java.util.Properties

plugins {
  id("com.android.application") version "9.5.3"
}

val repoRoot: File = rootDir.resolve("../../..").canonicalFile
val appDir: File = rootDir.parentFile
val hermesVersion: String =
  Properties()
    .apply { repoRoot.resolve("hosts/android/gradle.properties").reader().use(::load) }
    .getProperty("hermesVersion")

android {
  namespace = "dev.sveltenative.counter"
  compileSdk = 37
  ndkVersion = "29.0.14206865"

  defaultConfig {
    applicationId = "dev.sveltenative.counter"
    minSdk = 28
    targetSdk = 37
    versionCode = 1
    versionName = "0.0.0"
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
    ndk {
      abiFilters += "arm64-v8a"
    }
  }

  packaging {
    jniLibs {
      pickFirsts += "**/libc++_shared.so"
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }
}

dependencies {
  implementation("dev.sveltenative:sveltenative")
  androidTestImplementation("androidx.test:core:1.7.0")
  androidTestImplementation("androidx.test:runner:1.7.0")
  androidTestImplementation("androidx.test.ext:junit:1.3.0")
  androidTestImplementation("androidx.test.uiautomator:uiautomator:2.4.1")
}

abstract class HermesBundle : Exec() {
  @get:OutputDirectory abstract val outputDir: DirectoryProperty
}

val bundle =
  tasks.register<HermesBundle>("sveltenativeBundle") {
    inputs.dir(appDir.resolve("src"))
    inputs.file(appDir.resolve("vite.config.ts"))
    inputs.dir(repoRoot.resolve("packages/core/src"))
    workingDir = repoRoot
    executable = "node"
    argumentProviders.add {
      listOf(
        "scripts/build-android-bundle.ts",
        appDir.path,
        outputDir.file("main.hbc").get().asFile.path,
        hermesVersion,
      )
    }
  }

androidComponents {
  onVariants { variant -> variant.sources.assets?.addGeneratedSourceDirectory(bundle, HermesBundle::outputDir) }
}
