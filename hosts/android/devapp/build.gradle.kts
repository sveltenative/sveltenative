plugins {
  id("com.android.application")
}

android {
  namespace = "dev.sveltenative.devapp"
  compileSdk = 37
  ndkVersion = "29.0.14206865"

  defaultConfig {
    applicationId = "dev.sveltenative.devapp"
    minSdk = 28
    targetSdk = 37
    versionCode = 1
    versionName = (project.findProperty("snSourceStamp") as String?) ?: "0.0.0"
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
  implementation(project(":"))
}
